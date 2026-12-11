import { rm } from "node:fs/promises";
import { resolve, sep } from "node:path";

import { WeappDevContext } from "@/config/mergedConfig";
import { fsCopy } from "@/utils/fs/fs";

import { copy, resolveCopyEntries } from "./copy";

async function resolveAssetCopyEntries() {
  const { config } = WeappDevContext;
  const [inner, custom] = await Promise.all([
    resolveCopyEntries({ ...config, copy: getInnerCopyEntry() }),
    resolveCopyEntries(config),
  ]);
  return [...inner, ...custom].map(({ from, to }) => ({ from, to: resolve(config.cwd, to) }));
}

export function createAssetCopyWatcher() {
  const targetsBySource = new Map<string, Set<string>>();
  const sourceByTarget = new Map<string, string>();
  const pathKey = (file: string) => (sep === "\\" ? file.toLowerCase() : file);

  function recordCopy(source: string, target: string) {
    const key = pathKey(source);
    const targets = targetsBySource.get(key) ?? new Set<string>();
    targets.add(target);
    targetsBySource.set(key, targets);
    sourceByTarget.set(pathKey(target), key);
  }

  // 保留启动时的 glob 匹配结果，源文件删除后就无法重新匹配。
  const ready = resolveAssetCopyEntries().then((entries) => {
    for (const { from, to } of entries) recordCopy(from, to);
  });
  let pending = ready;

  return {
    ready,
    handle(source: string, event: string): Promise<boolean> {
      // 同一目标可能被移动前后的两个源文件共享，按顺序更新复制记录。
      const result = pending.then(async () => {
        const key = pathKey(source);
        if (event === "unlink") {
          const targets = targetsBySource.get(key);
          if (!targets) return false;
          for (const target of targets) {
            const targetKey = pathKey(target);
            if (sourceByTarget.get(targetKey) === key) {
              await rm(target, { force: true, recursive: true });
              sourceByTarget.delete(targetKey);
            }
          }
          targetsBySource.delete(key);
          return true;
        }

        const entries = (await resolveAssetCopyEntries()).filter(
          ({ from }) => pathKey(from) === key,
        );
        for (const target of new Set(entries.map(({ to }) => to))) {
          await fsCopy(source, target);
          recordCopy(source, target);
        }
        return entries.length > 0;
      });
      pending = result.then(
        () => {},
        () => {},
      );
      return result;
    },
  };
}

/**
 * 获取内部 copy entry
 * @returns
 */
export function getInnerCopyEntry() {
  const { srcRoot, outDir, cdn } = WeappDevContext.config;

  const entries = [
    {
      from: [`${srcRoot}/**/*.{wxs,js,wxss}`, `${srcRoot}/*.json`],
      to: `${outDir}`,
      flatten: false,
    },
  ];

  // 当 CDN 未生效时，自动复制 cdn.dirs 下的资源到 dist
  // 规则：只要 dev.enabled 或 url 任一启用，路径会被替换为远程地址，无需本地文件
  if (cdn?.dirs) {
    const shouldCopy = !(cdn.dev?.enabled || cdn.url);
    if (shouldCopy) {
      for (const dir of cdn.dirs) {
        const normalizedDir = dir.replace(/^\/+/, "");
        entries.push({
          from: [`${srcRoot}/${normalizedDir}/**/*`],
          to: outDir,
          flatten: false,
        });
      }
    }
  }

  return entries;
}

export async function copyAssets() {
  return copy({
    ...WeappDevContext.config,
    copy: getInnerCopyEntry(),
  });
}
