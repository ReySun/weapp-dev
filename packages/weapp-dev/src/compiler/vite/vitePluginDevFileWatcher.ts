import { rm } from "node:fs/promises";
import path, { resolve } from "node:path";

import { debounce } from "lodash-es";
import type { Plugin } from "vite";

import { WeappDevContext } from "@/config/mergedConfig";
import { isPathInsideSrcRoot, resolveDistPath } from "@/utils/fs/resolveDistPath";
import {
  copyLogger,
  formatLogPath,
  jsonLogger,
  tsLogger,
  watchLogger,
  wxmlLogger,
  wxssLogger,
} from "@/utils/logger";
import { getWeappFileFinalExtensions } from "@/weapp/platform";
import { getAllWxmlExts } from "@/weapp/wxml";
import { WeappCssProcessorList } from "@/weapp/wxss";

import { createAssetCopyWatcher } from "../copy/copyAssets";
import { compileTs, compileAllTs } from "../typescript/compileTs";
import { transformWxmlFile } from "../wxml/transformWxml";
import { compileWxss } from "../wxss/compileWxss";

export function vitePluginDevFileWatcher(): Plugin {
  return {
    name: "weapp-dev-vite:dev-file-watcher",

    apply: "serve",

    enforce: "post",

    async configureServer(server) {
      const assetCopyWatcher = createAssetCopyWatcher();
      // 不监听dist下的文件变化
      server.watcher.unwatch(`${path.resolve(process.cwd(), WeappDevContext.config.outDir)}/**`);
      server.watcher.unwatch(`${path.resolve(process.cwd(), "vite.config.ts")}`);

      server.watcher.once("ready", () => {
        watchLogger.info("文件监听已就绪");

        server.watcher.on("add", (path) => {
          if (!isPathInsideSrcRoot(path)) {
            return;
          }
          getDebounceHandler(path, "add", assetCopyWatcher)();
        });
        server.watcher.on("change", (path) => {
          // src 外部、项目内的 TS 依赖，后续会注册到 vite watcher
          // src外的非ts文件变化直接跳过
          if (!path.endsWith(".ts") && !isPathInsideSrcRoot(path)) {
            return;
          }
          getDebounceHandler(path, "change", assetCopyWatcher)();
        });
        server.watcher.on("unlink", (path) => {
          if (!isPathInsideSrcRoot(path)) {
            return;
          }
          getDebounceHandler(path, "unlink", assetCopyWatcher)();
        });
      });
      await assetCopyWatcher.ready;
    },
  };
}

const fileEventLabels = { add: "Added", change: "Modified", unlink: "Deleted" };
type FileEvent = keyof typeof fileEventLabels;

// 防抖函数映射，以文件路径+事件作为键
const fileEventDebounceMs = 200;
const debounceHandlers = new Map<string, ReturnType<typeof debounce>>();

// 文件改名会连续触发 add 和 unlink，合并全量编译，并等待上一轮编译结束。
const addedTsEntries = new Set<string>();
const pendingTsChanges = new Set<string>();
let pendingTsBuild = Promise.resolve();
const rebuildTs = debounce(() => {
  const changes = [...pendingTsChanges];
  pendingTsChanges.clear();
  pendingTsBuild = pendingTsBuild.then(async () => {
    const start = Date.now();
    try {
      const built = await compileAllTs(false, [...addedTsEntries]);
      const duration = Date.now() - start;
      for (const change of changes) {
        if (built) {
          tsLogger.success(`${change} · ${duration}ms`);
        } else {
          tsLogger.info(`无 TS 入口 · ${change} · ${duration}ms`);
        }
      }
    } catch (error) {
      tsLogger.error(`重编译失败 · ${changes.join("、")} · ${Date.now() - start}ms`, error);
    }
  });
}, fileEventDebounceMs);

function describeChange(file: string, event: FileEvent) {
  return `${fileEventLabels[event]} ${formatLogPath(file, WeappDevContext.config.cwd)}`;
}

function scheduleTsBuild(file: string, event: FileEvent) {
  pendingTsChanges.add(describeChange(file, event));
  rebuildTs();
}

// 获取或创建防抖处理函数
function getDebounceHandler(
  path: string,
  event: FileEvent,
  assetCopyWatcher: ReturnType<typeof createAssetCopyWatcher>,
) {
  const key = `${path}:${event}`;
  if (!debounceHandlers.has(key)) {
    debounceHandlers.set(
      key,
      debounce(
        async () => {
          try {
            await handleFileEvent(path, event, assetCopyWatcher);
          } catch (error) {
            watchLogger.error(`处理失败 · ${describeChange(path, event)}`, error);
          } finally {
            // 处理完成后清理防抖函数，避免内存泄漏
            debounceHandlers.delete(key);
          }
        },
        fileEventDebounceMs,
        { leading: false, trailing: true },
      ),
    );
  }
  return debounceHandlers.get(key)!;
}

// 处理文件事件的核心函数
async function handleFileEvent(
  path: string,
  event: FileEvent,
  assetCopyWatcher: ReturnType<typeof createAssetCopyWatcher>,
): Promise<void> {
  const fileExt = path.split(".").pop();
  const absolutePath = resolve(WeappDevContext.config.cwd, path);
  const isTs = fileExt === "ts" && !path.endsWith(".d.ts");
  const isJson = fileExt === "json";
  const isWxml = getAllWxmlExts().some((ext) => ext === fileExt);
  const isStyle = WeappCssProcessorList.some((ext) => ext === fileExt);
  const change = describeChange(path, event);
  const start = Date.now();
  const message = () => `${change} · ${Date.now() - start}ms`;

  const copyAction = event === "unlink" ? "清理" : "复制";
  const assetLogger = isJson ? jsonLogger : copyLogger;
  let handledCopy: boolean;
  try {
    handledCopy = await assetCopyWatcher.handle(absolutePath, event);
  } catch (error) {
    assetLogger.error(`${copyAction}失败 · ${message()}`, error);
    return;
  }

  async function run(
    logger: Pick<typeof watchLogger, "success" | "error">,
    action: string,
    task: () => Promise<boolean | void>,
  ) {
    try {
      if ((await task()) !== false) {
        logger.success(message());
      }
    } catch (error) {
      logger.error(`${action}失败 · ${message()}`, error);
    }
  }

  switch (event) {
    case "change":
    case "add":
      if (handledCopy) {
        assetLogger.success(message());
        return;
      }

      // wxml系列
      if (isWxml) {
        return run(wxmlLogger, "编译", () =>
          transformWxmlFile({ wxmlList: absolutePath, isIncremental: true }),
        );
      }
      // wxss系列
      if (isStyle) {
        return run(wxssLogger, "编译", () => compileWxss(absolutePath));
      }
      // ts文件
      if (isTs) {
        const unbundle = WeappDevContext.config.tsdown?.unbundle ?? false;
        // TODO 优化tsdown，只编译变更的文件
        if (unbundle) {
          return run(tsLogger, "编译", () => compileTs(path));
        }
        if (event === "add") addedTsEntries.add(absolutePath);
        scheduleTsBuild(absolutePath, event);
        return;
      }
      // json文件
      if (isJson) {
        return run(jsonLogger, "同步", () =>
          transformWxmlFile({
            wxmlList: absolutePath,
            isIncremental: true,
            isJsonChanged: true,
          }),
        );
      }
      break;

    case "unlink":
      if (!isTs) {
        if (handledCopy) {
          assetLogger.success(message());
          return;
        }
        const templateOrCopyLogger = isWxml ? wxmlLogger : assetLogger;
        return run(isStyle ? wxssLogger : templateOrCopyLogger, "清理", () =>
          cleanDistFileOrDirFromSrc(path),
        );
      }

      if (!handledCopy) {
        try {
          await cleanDistFileOrDirFromSrc(path);
        } catch (error) {
          tsLogger.error(`清理失败 · ${message()}`, error);
          return;
        }
      }

      addedTsEntries.delete(absolutePath);
      scheduleTsBuild(absolutePath, event);
      return;
  }
}

// 清理dist目录中的对应文件
async function cleanDistFileOrDirFromSrc(srcPath: string) {
  const finalWxssExt = (await getWeappFileFinalExtensions()).wxss;
  const distPath = resolveDistPath(srcPath)
    .replace(/\.ts$/, ".js")
    .replace(new RegExp(`\\.(${WeappCssProcessorList.join("|")})$`), `.${finalWxssExt}`);

  await rm(distPath, { force: true, recursive: true });
}
