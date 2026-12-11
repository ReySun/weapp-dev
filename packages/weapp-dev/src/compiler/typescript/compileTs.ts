import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { WeappDevContext } from "@/config/mergedConfig";
import { tsLogger } from "@/utils/logger";
import { getEntryTsFiles } from "@/weapp/ts";
import { taskManager } from "@/worker/taskManager";
import { WorkerTaskEnum } from "@/worker/types";

import { getTsdownConfig } from "./tsdown/tsdownConfig";

/**
 * 编译单个TS 文件
 * @deprecated 请使用 `compileAllTs` 编译，并使用watch模式
 * @param input
 */
export async function compileTs(input: string) {
  const { build } = await import("tsdown");
  await build({
    entry: [input],
    ...(await getTsdownConfig({ isIncremental: true })),
  });
}

let activeTsBuild: Promise<void> | undefined;

/**
 * 编译所有 TS 文件
 */
export async function compileAllTs(
  isProd = false,
  addedEntries?: string[],
): Promise<boolean | undefined> {
  if (activeTsBuild) {
    if (addedEntries === undefined) return;
    // 文件变更可能发生在启动编译期间，需要在启动编译结束后再构建一次。
    await activeTsBuild.catch(() => {});
    return compileAllTs(isProd, addedEntries);
  }

  const entryTsFiles = getEntryTsFiles();
  if (addedEntries?.length) {
    const { cwd } = WeappDevContext.config;
    const existingEntries = new Set(entryTsFiles.map((file) => resolve(cwd, file)));
    for (const file of addedEntries) {
      if (!existingEntries.has(file) && existsSync(file)) {
        entryTsFiles.push(file);
      }
    }
  }

  if (!entryTsFiles || entryTsFiles.length === 0) {
    return false;
  }

  activeTsBuild = (async () => {
    const { build } = await import("tsdown");
    await build({
      entry: entryTsFiles,
      ...(await getTsdownConfig({
        isProd,
        isWatchBuild: addedEntries !== undefined,
      })),
    });
  })();

  try {
    await activeTsBuild;
    return true;
  } catch (error) {
    if (addedEntries !== undefined) throw error;
  } finally {
    activeTsBuild = undefined;
  }
}

/**
 * 子进程中编译所有 TS 文件
 * @deprecated 暂未启用，消耗大
 * @param showLog 是否显示编译日志
 * @param showLog 是否显示编译日志
 * @returns
 */
export async function compileAllTsOnSubProcess(showLog = false) {
  const start = Date.now();

  try {
    await taskManager.runTask({
      id: "compileAllTs",
      type: WorkerTaskEnum.buildAllTs,
    });

    if (showLog) {
      const duration = Date.now() - start;
      tsLogger.success(`编译 TS 完成 (${duration}ms)`);
    }
  } catch (error) {
    if (showLog) {
      const duration = Date.now() - start;
      if (error === "exit") {
        tsLogger.info(`取消编译 TS (${duration}ms)`);
        return;
      }
      tsLogger.error(`编译 TS 失败 (${duration}ms)`);
    }
  }
}
