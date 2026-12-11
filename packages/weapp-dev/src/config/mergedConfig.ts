import { merge } from "lodash-es";
import type { UserConfig as ViteUserConfig, ViteDevServer } from "vite";

import type { ResolvedWeappDevConfig, WeappDevConfig } from "@/config/weappDevConfig";
import { DefaultWeappDevConfig } from "@/config/weappDevConfig";
import type { WeappTwContext } from "@/types/weapp-tw";
import { isDirectory } from "@/utils/fs/isDirectory";
import { resolve } from "@/utils/fs/resolve";
import { resolveCloudfunctionRoot } from "@/weapp/resolveCloudfunctionRoot";
import { isTailwindcssEnabled } from "@/weapp/tw";

interface IWeappDevCtx {
  viteConfig: ViteUserConfig;
  viteDevServer?: ViteDevServer;
  config: ResolvedWeappDevConfig;
  weappTwCtx?: WeappTwContext;
}

export const WeappDevContext: IWeappDevCtx = {
  viteConfig: {},
  viteDevServer: undefined,
  config: DefaultWeappDevConfig,
  weappTwCtx: undefined,
} as Readonly<IWeappDevCtx>;

export const initWeappDevContext = async () => {
  const { loadConfigFromFile } = await import("vite");
  // 加载 vite 配置
  const viteConfigFile = await loadConfigFromFile({
    command: "build",
    mode: "",
  });
  // vite 配置
  WeappDevContext.viteConfig = viteConfigFile?.config || {};

  // 合并 WeappDev 配置
  const userWeappConfig = (viteConfigFile?.config.weapp || {}) as Record<string, any>;

  // 旧 cdn 字段已移除，fail fast 并给出迁移示例
  if ("cdn" in userWeappConfig && userWeappConfig.cdn !== undefined) {
    throw new Error(
      `[weapp-dev] weapp.cdn 配置已移除，请迁移到 weapp.copy：\n\n` +
        `  // 旧配置\n` +
        `  cdn: { dirs: ["assets"], url: "https://cdn.example.com" }\n\n` +
        `  // 新配置\n` +
        `  copy: [{ source: "assets", mode: "https://cdn.example.com" }]\n`,
    );
  }

  WeappDevContext.config = merge({}, DefaultWeappDevConfig, userWeappConfig as WeappDevConfig);

  // copy 旧字段（from/pathRewrite/rename/verbose）不再支持，fail fast 提示迁移
  const copyList = Array.isArray(userWeappConfig.copy) ? userWeappConfig.copy : [];
  for (const entry of copyList) {
    if (typeof entry === "object" && entry !== null) {
      if ("from" in entry || "pathRewrite" in entry) {
        throw new Error(
          `[weapp-dev] copy 配置已简化：from/to/flatten/pathRewrite 已移除，请迁移为 source + mode：\n\n` +
            `  // 旧配置\n` +
            `  { from: "src/assets/cdn", to: "dist/assets/cdn",\n` +
            `    pathRewrite: { find: "/assets/cdn", replacement: "server" } }\n\n` +
            `  // 新配置\n` +
            `  { source: "assets/cdn", mode: "server" }\n`,
        );
      }
      if ("rename" in entry || "verbose" in entry) {
        console.warn(`[weapp-dev] copy 配置不再支持 rename / verbose，相关配置将被忽略`);
      }
    }
  }

  // 处理src: 如果用户配置的srcRoot是默认值"src"，但项目根目录下没有"src"文件夹而有"miniprogram"文件夹，则自动切换srcRoot为"miniprogram"
  if (WeappDevContext.config.srcRoot === "src" && !isDirectory(resolve("src"))) {
    if (!isDirectory(resolve("miniprogram"))) {
      console.warn("未检测到 src 或 miniprogram 文件夹，请检查项目目录结构 srcRoot 配置是否正确");
    } else {
      WeappDevContext.config.srcRoot = "miniprogram";
    }
  }

  WeappDevContext.config.cloudfunctionRoot = resolveCloudfunctionRoot();

  // 初始化 weapp tailwindcss 上下文
  if (isTailwindcssEnabled()) {
    const { createContext } = await import("weapp-tailwindcss/core");
    WeappDevContext.weappTwCtx = createContext(WeappDevContext.config.weappTwConfig);
    WeappDevContext.config.weappTwConfig.enable = true;
  } else {
    WeappDevContext.config.weappTwConfig.enable = false;
  }

  return WeappDevContext;
};
