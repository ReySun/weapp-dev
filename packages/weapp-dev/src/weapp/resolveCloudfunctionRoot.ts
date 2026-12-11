import { writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { WeappDevContext } from "@/config/mergedConfig";
import { resolve } from "@/utils/fs/resolve";
import { getProjectConfigJson } from "@/weapp/projectConfigJson";

/**
 * 校验并同步 weapp-dev 与 `project.config.json` 中的云函数目录。
 *
 * - 优先检查 `project.config.json` 已配置的目录。云函数目录必须与生效的
 *   `srcRoot` 同级，否则提示“建议与 srcRoot 同级”，并跳过后续云函数检查和编译。
 * - 两边都有配置时，先解析路径，再去查盘符比较。路径不一致时提示冲突，
 *   并跳过后续云函数检查和编译。
 * - 只有 weapp-dev 配置时，校验通过后补写到 `project.config.json`。
 *   只有 `project.config.json` 配置时，返回该值供调用方写入 weapp-dev 的解析配置。
 *
 * @returns 生效的云函数目录。两边都未配置或校验失败时返回 `undefined`。
 */
export function resolveCloudfunctionRoot(): string | undefined {
  const { srcRoot, cloudfunctionRoot } = WeappDevContext.config;
  const projectConfig = getProjectConfigJson();
  const projectRoot = projectConfig?.cloudfunctionRoot;
  const root = projectRoot || cloudfunctionRoot;
  if (!root) {
    return;
  }

  const normalizeRoot = (value: string) => resolve(value).replace(/^[a-z]:/i, "");
  const sourcePath = normalizeRoot(srcRoot);
  const cloudPath = normalizeRoot(root);
  if (cloudPath === sourcePath || dirname(cloudPath) !== dirname(sourcePath)) {
    const configName = projectRoot ? "project.config.json" : "weapp-dev";
    console.warn(
      `${configName} 中的 cloudfunctionRoot "${root}" 建议与 ${srcRoot} 同级，已跳过云函数处理。`,
    );
    return;
  }

  if (projectRoot && cloudfunctionRoot && normalizeRoot(cloudfunctionRoot) !== cloudPath) {
    console.warn(
      "weapp-dev 与 project.config.json 的 cloudfunctionRoot 配置不一致，已跳过云函数处理。",
    );
    return;
  }

  if (!projectRoot) {
    const updatedProjectConfig = { ...projectConfig, cloudfunctionRoot: root };
    writeFileSync(
      resolve("project.config.json"),
      JSON.stringify(updatedProjectConfig, null, 2) + "\n",
    );
  }

  return cloudfunctionRoot || root;
}
