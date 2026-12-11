import { readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";

import type { Plugin } from "vite";

import {
  normalizeCopyEntries,
  type NormalizedCopyEntry,
} from "@/compiler/copy/pathRewrite";
import { WeappDevContext } from "@/config/mergedConfig";
import { WeappCssProcessorList } from "@/weapp/wxss";

import { getDevServerUrlOrUndefined } from "./getAssetPrefix";
import { replaceAssetPaths } from "./replaceAssetPaths";

const mimeTypes: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
};

function getMimeType(path: string): string {
  const ext = path.slice(path.lastIndexOf("."));
  return mimeTypes[ext] || "application/octet-stream";
}

/**
 * Vite 插件：替换 WXSS/JS 中的资源路径，dev 模式下为 "server" mode entry serve 本地资源
 */
export function vitePluginReplaceAssetPaths(isProd: boolean): Plugin {
  const entriesCache: { current?: NormalizedCopyEntry[] } = {};
  const { copy: copyConfig, cwd, srcRoot, outDir } = WeappDevContext.config;

  return {
    name: "weapp-dev:replace-asset-paths",

    async buildStart() {
      entriesCache.current = await normalizeCopyEntries(
        copyConfig,
        cwd || process.cwd(),
        srcRoot,
        outDir,
      );
    },

    transform(code, id) {
      const entries = entriesCache.current || [];
      if (!entries.length) return null;
      if (id.includes("node_modules")) return null;

      const isStyle = WeappCssProcessorList.some((ext) => id.endsWith(ext));
      if (isStyle) {
        const newCode = replaceAssetPaths({
          content: code,
          fileType: "wxss",
          entries,
          serverUrl: getDevServerUrlOrUndefined(),
        });
        return newCode === code ? null : { code: newCode, map: null };
      }

      return null;
    },

    renderChunk(code) {
      const entries = entriesCache.current || [];
      if (!entries.length) return null;

      const newCode = replaceAssetPaths({
        content: code,
        fileType: "js",
        entries,
        serverUrl: getDevServerUrlOrUndefined(),
      });
      return newCode === code ? null : { code: newCode, map: null };
    },

    generateBundle(_options, bundle) {
      const entries = entriesCache.current || [];
      if (!entries.length) return;

      for (const chunk of Object.values(bundle)) {
        if (chunk.type === "asset") {
          const fileName = chunk.fileName || "";
          if (fileName.endsWith(".wxss")) {
            const source = chunk.source.toString();
            const newSource = replaceAssetPaths({
              content: source,
              fileType: "wxss",
              entries,
              serverUrl: getDevServerUrlOrUndefined(),
            });
            if (newSource !== source) {
              chunk.source = newSource;
            }
          }
        }
      }
    },

    async configureServer(server) {
      if (isProd) return;

      const entries = await normalizeCopyEntries(
        copyConfig,
        cwd || process.cwd(),
        srcRoot,
        outDir,
      );
      const serverEntries = entries.filter(
        (e) => e.replacement.kind === "server" && typeof e.find === "string",
      );

      for (const entry of serverEntries) {
        const mountPath = entry.find as string;
        // 以 from 文件的公共父目录作为 serve 根
        const roots = new Set(entry.from.map((f) => dirname(resolve(f))));
        const serveRoot =
          roots.size === 1
            ? [...roots][0]
            : resolve(cwd || process.cwd(), srcRoot, mountPath.replace(/^\/+/, ""));

        server.middlewares.use(mountPath, (req, res, next) => {
          const relPath = (req.url || "").slice(1);
          const file = resolve(serveRoot, relPath);
          if (!file.startsWith(serveRoot + sep) && file !== serveRoot) {
            next();
            return;
          }
          try {
            const data = readFileSync(file);
            res.setHeader("Content-Type", getMimeType(file));
            res.end(data);
            return;
          } catch {
            next();
          }
        });
      }
    },
  };
}
