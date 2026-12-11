import { readFileSync } from "node:fs";

import { WeappDevContext } from "@/config/mergedConfig";
import { formatLogPath, wxssLogger } from "@/utils/logger";
import { getAppWxssDistPath, getAppWxssSrcPath } from "@/weapp/wxss";
import { getAllWxssSrcPaths } from "@/weapp/wxss";
import { taskManager } from "@/worker/taskManager";
import { WorkerTaskEnum } from "@/worker/types";

import { viteWxssBuild } from "../vite/viteBuild";
import { ensureGetViteDevServer } from "../vite/viteDevServer";
import { extractClassesFromWxss } from "./extractClassesFromWxss";
import { setClassCache } from "./globalClassCache";

/**
 * 编译 WXSS 文件
 * @param input WXSS 文件路径
 */
export async function compileWxss(input: string) {
  const viteDevServer = await ensureGetViteDevServer();
  if (!viteDevServer) {
    throw new Error("viteDevServer is not initialized");
  }
  await viteDevServer.transformRequest(input);
}

/**
 * 快捷编译 app.wxss，wxml文件更新时可能需要更新它。
 */
export async function compileAppWxss(triggerFile: string) {
  const start = Date.now();
  const { cwd } = WeappDevContext.config;
  const trigger = formatLogPath(triggerFile, cwd);
  let file = "应用样式";
  try {
    const input = await getAppWxssSrcPath();
    if (!input) return;

    file = formatLogPath(input, cwd);
    await compileWxss(input);
    wxssLogger.success(`${file}（由 ${trigger} 触发） · ${Date.now() - start}ms`);
  } catch (error) {
    wxssLogger.error(`编译失败 · ${file}（由 ${trigger} 触发） · ${Date.now() - start}ms`, error);
  }
}

/**
 * 编译所有 WXSS 文件
 */
export async function compileAllWxss(isProd: boolean = false) {
  const styles = await getAllWxssSrcPaths();

  if (!isProd) {
    if (styles.length === 0) {
      // 不用await，主要目的是保持dev background持续运行
      ensureGetViteDevServer();
    }
    // const limit = pLimit(2000); // 👈 推荐 4~8
    await Promise.all(styles.map((input) => compileWxss(input)));
  } else {
    await viteWxssBuild();
  }

  try {
    const appWxss = await getAppWxssDistPath();
    const appWxssContent = readFileSync(appWxss, "utf-8");

    const twClasses = extractClassesFromWxss(appWxssContent);
    setClassCache(twClasses);
  } catch {
    //
  }
}

export async function compileAllWxssOnSubProcess(showLog = false) {
  const start = Date.now();

  try {
    await taskManager.runTask({
      id: "compileAllxss",
      type: WorkerTaskEnum.buildAllWxss,
    });

    if (showLog) {
      const duration = Date.now() - start;
      wxssLogger.success(`编译 WXSS 完成 (${duration}ms)`);
    }
  } catch (error) {
    if (showLog) {
      const duration = Date.now() - start;
      if (error === "exit") {
        wxssLogger.info(`取消编译 WXSS (${duration}ms)`);
        return;
      }
      wxssLogger.error(`编译 WXSS 失败 (${duration}ms)`);
    }
  }
}
