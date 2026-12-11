import type { NormalizedCopyEntry } from "@/compiler/copy/pathRewrite";
import { findEntryByCodePath, replacementUrl } from "@/compiler/copy/pathRewrite";

export type AssetReplaceFileType = "wxml" | "wxss" | "js";

export interface ReplaceAssetPathsOptions {
  content: string;
  fileType: AssetReplaceFileType;
  entries: NormalizedCopyEntry[];
  /** replacement 为 "server" 时使用的 dev server 地址（无则该 entry 不替换） */
  serverUrl?: string;
}

/**
 * 将内容中命中 entries[].pathRewrite.find 的路径替换为对应 replacement 前缀。
 * 命中 local entry（或无 find）的路径不动。
 */
export function replaceAssetPaths(options: ReplaceAssetPathsOptions): string {
  const { content, fileType, entries, serverUrl } = options;

  const rewrite = (path: string): string => {
    const entry = findEntryByCodePath(entries, path);
    if (!entry) return path;
    return replacementUrl(entry, path, serverUrl) ?? path;
  };

  let result = content;

  if (fileType === "wxml") {
    // src="/..." 或 src='/...'
    result = result.replace(/(\ssrc=["'])(\/[^"']+)(["'])/g, (match, pre, path, post) => {
      return pre + rewrite(path) + post;
    });

    // style="...url(/...)..."
    result = result.replace(/(\sstyle=["'][^"']*url\()([^)]+)(\))/g, (match, pre, path, post) => {
      const trimmed = path.replace(/["']/g, "");
      if (!trimmed.startsWith("/")) return match;
      return pre + rewrite(trimmed) + post;
    });
  } else if (fileType === "wxss") {
    // url(/...) 或 url("/...") 或 url('/...')
    result = result.replace(/(url\(["']?)(\/[^"')]+)(["']?\))/g, (match, pre, path, post) => {
      return pre + rewrite(path) + post;
    });
  } else {
    // JS: 字符串字面量中的绝对路径
    result = result.replace(/([`'"])(\/[^`'"]+)\1/g, (match, quote, path) => {
      return quote + rewrite(path) + quote;
    });
  }

  return result;
}
