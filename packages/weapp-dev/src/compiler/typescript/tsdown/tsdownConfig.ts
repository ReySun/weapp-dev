import type { InlineConfig } from "tsdown";

import { getCopyableEntries } from "@/compiler/copy/copyAssets";
import { normalizeCopyEntries } from "@/compiler/copy/pathRewrite";
import { hasDevServer, vitePluginReplaceAssetPaths } from "@/compiler/replace";
import { WeappDevContext } from "@/config/mergedConfig";
import { fsExists } from "@/utils/fs/fs";
import { tsLogger } from "@/utils/logger";

import { copyDistNodeModules, deleteDistNodeModules } from "./hooks";
import {
  vitePluginAutoWeappSplitChunk,
  getBuildStartTime,
  getExternalTsFiles,
  clearExternalTsFiles,
  resetBuildCollectedCache,
} from "./vitePluginAutoWeappSplitChunk";
import { vitePluginDeleteEmptyExport } from "./vitePluginDeleteEmptyExport";
import { vitePluginRewritePnpmImport } from "./vitePluginRewritePnpmImport";

let isFirstWatchSuccess = true;
export async function getTsdownConfig(params?: {
  isProd?: boolean;
  isIncremental?: boolean;
  isWatchBuild?: boolean;
  onFirstWatchSuccess?: (...args: any[]) => any;
}): Promise<InlineConfig> {
  const { config } = WeappDevContext;
  const {
    isProd = false,
    isIncremental = false,
    isWatchBuild = false,
    onFirstWatchSuccess,
  } = params || {};

  const unbundle = config.tsdown?.unbundle ?? false;

  const viteAlias = WeappDevContext.viteConfig.resolve?.alias;
  const tsdownAlias = Array.isArray(viteAlias)
    ? viteAlias.reduce<Record<string, string>>((acc, entry) => {
        if (
          typeof entry === "object" &&
          entry !== null &&
          "find" in entry &&
          "replacement" in entry
        ) {
          if (typeof entry.find === "string") {
            acc[entry.find] = entry.replacement;
          } else {
            tsLogger.warn(
              `tsdown 不支持正则形式的 alias（find: ${entry.find}），已跳过。详情请参考: https://tsdown.dev/reference/api/Interface.InlineConfig#alias`,
            );
          }
        }
        return acc;
      }, {})
    : viteAlias;
  // console.log(tsdownAlias);
  return {
    logLevel: !isProd ? "error" : "error",
    watch: false,
    report: isProd,
    dts: false,
    clean: false,
    root: config.srcRoot,
    outDir: config.outDir,
    format: config.format,
    minify: isProd,
    unbundle,
    hash: false,
    // 增量更新时tsdown不处理复制；非增量时只复制 local entry，server/http entry 仅做路径替换
    // （无 dev server 时 server mode 降级为复制）
    copy: !isIncremental
      ? getCopyableEntries(
          await normalizeCopyEntries(config.copy, config.cwd, config.srcRoot, config.outDir),
          hasDevServer(),
        )
      : undefined,
    alias: tsdownAlias as any,
    env: WeappDevContext.viteConfig.env,
    envFile: WeappDevContext.viteConfig.envFile,
    envPrefix: WeappDevContext.viteConfig.envPrefix || ["TSDOWN_", "VITE_"],
    define: WeappDevContext.viteConfig.define,
    outExtensions() {
      return {
        js: ".js",
        dts: ".d.ts",
      };
    },
    hooks: {
      "build:done": async () => {
        try {
          if (unbundle) {
            await copyDistNodeModules();
            await deleteDistNodeModules();
          }
        } catch (error) {
          if (isIncremental || isWatchBuild) throw error;
        }
      },
    },
    async onSuccess() {
      // src 外部、项目内的 TS 依赖，用于后续注册到 vite watcher，以便外部ts变更时也能change触发重编译
      const server = WeappDevContext.viteDevServer;
      if (server) {
        for (const file of getExternalTsFiles()) {
          if (await fsExists(file)) {
            server.watcher.add(file);
          }
        }
        clearExternalTsFiles();
      }

      const buildStartTime = getBuildStartTime();
      if (buildStartTime) {
        if (!isIncremental && !isWatchBuild && !isFirstWatchSuccess) {
          tsLogger.success(`全量编译完成 (${Date.now() - buildStartTime}ms)`);
        }
        resetBuildCollectedCache();
      }

      if (isFirstWatchSuccess) {
        isFirstWatchSuccess = false;
        onFirstWatchSuccess?.();
      }
    },
    plugins: [
      vitePluginDeleteEmptyExport(),
      vitePluginRewritePnpmImport({ unbundle }),
      vitePluginAutoWeappSplitChunk({ unbundle }),
      vitePluginReplaceAssetPaths(isProd),
    ],
  };
}
