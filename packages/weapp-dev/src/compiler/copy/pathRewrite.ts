import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { glob } from "tinyglobby";

import type { WeappDevConfig } from "@/config/weappDevConfig";
import { toArray } from "@/utils/array/toArray";

/**
 * copy 条目的资源处置方式：
 * - "local"：不改写代码路径，正常复制进 dist（默认）
 * - "server"：改写为 vite dev server 地址 + 代码路径（仅 dev 有意义，跳过复制）
 * - http(s) 前缀：改写为 前缀 + 代码路径（跳过复制）
 */
export type CopyEntryMode = "local" | "server" | string;

export interface WeappDevCopyEntry {
  /**
   * srcRoot 下的目录路径（含嵌套目录），如 "assets/cdn"（不含 srcRoot 前缀、
   * 不含前导斜杠、不支持 glob）。输出位置固定为 outDir 下相同相对路径，
   * 目录层级始终保持。
   */
  source: string;
  mode?: CopyEntryMode;
}

export type ResolvedReplacement =
  | { kind: "local" }
  | { kind: "server" }
  | { kind: "http"; url: string };

export interface NormalizedCopyEntry {
  /** from 文件/目录的 cwd 相对路径列表（glob 已展开为文件） */
  from: string[];
  /** 输出根目录（cwd 相对，固定为 outDir；层级由 copy 按 from 相对路径还原） */
  to: string;
  flatten: boolean;
  replacement: ResolvedReplacement;
  /**
   * 代码路径前缀，固定为 "/" + source + "/"（带尾斜杠的目录形式），
   * 只匹配该前缀下的路径，如 source 为 "images" 时匹配 "/images/..."。
   * local entry 为 undefined。
   */
  find?: string;
}

const HTTP_LIKE_RE = /^https?:\/\//i;

function resolveReplacement(mode: CopyEntryMode | undefined): ResolvedReplacement {
  if (mode === undefined || mode === "local") {
    return { kind: "local" };
  }
  if (mode === "server") {
    return { kind: "server" };
  }
  if (HTTP_LIKE_RE.test(mode)) {
    return { kind: "http", url: mode.replace(/\/+$/, "") };
  }
  throw new Error(
    `[weapp-dev] copy.mode 仅支持 "local" | "server" | http(s) 链接，收到: ${mode}`,
  );
}

/**
 * 展开字符串简写、归一化 source、执行 glob、归一化 mode。
 *
 * source 一律按 srcRoot 相对处理（兼容带 srcRoot 前缀 / 前导斜杠的旧写法，
 * 剥除后 warn 提示）。非 "local" mode 的 entry 跳过复制，仅做路径替换。
 */
export async function normalizeCopyEntries(
  copy: WeappDevConfig["copy"],
  cwd: string,
  srcRoot: string,
  outDir: string = "dist",
): Promise<NormalizedCopyEntry[]> {
  const list = toArray(typeof copy === "function" ? await copy({ cwd } as WeappDevConfig) : copy);
  if (!list.length) return [];

  const normalized = await Promise.all(
    list.map(async (raw) => {
      const entry: WeappDevCopyEntry = typeof raw === "string" ? { source: raw } : raw;
      const replacement = resolveReplacement(entry.mode);

      // 归一化为 srcRoot 相对路径：剥前导斜杠、剥 srcRoot 前缀
      let source = entry.source.replace(/^\/+/, "").replace(/\/+$/, "");
      if (source === srcRoot || source.startsWith(`${srcRoot}/`)) {
        const stripped = source.slice(srcRoot.length).replace(/^\/+/, "");
        console.warn(
          `[weapp-dev] copy.source "${entry.source}" 应为 srcRoot 相对路径，已自动按 "${stripped}" 处理`,
        );
        source = stripped;
      }
      if (!source) {
        throw new Error(`[weapp-dev] copy.source 不能为空: ${entry.source}`);
      }

      const fromPattern = `${srcRoot}/${source}`;

      // source 只支持目录（含嵌套目录），glob 会导致 find 前缀失效，直接拒绝
      if (source.includes("*")) {
        throw new Error(
          `[weapp-dev] copy.source 只支持 srcRoot 下的目录路径（如 "assets/cdn"），不支持 glob: ${entry.source}`,
        );
      }

      let files: string[];
      if (!existsSync(resolve(cwd, fromPattern))) {
        files = [];
      } else {
        // 静态路径：目录展开为其下全部文件，文件原样保留
        files = await glob([fromPattern, `${fromPattern}/**/*`], {
          cwd,
          onlyFiles: true,
          expandDirectories: false,
        });
      }

      if (!files.length) {
        console.warn(`[weapp-dev] copy entry 未匹配到文件: ${fromPattern}`);
      }

      return {
        from: files,
        to: outDir,
        // flatten=false：目录结构原样保留（dest = outDir/<from 去掉 srcRoot 首段>/文件名）
        flatten: false,
        replacement,
        find: replacement.kind === "local" ? undefined : `/${source}/`,
      } satisfies NormalizedCopyEntry;
    }),
  );

  // find 前缀互相包含时 warn（数组顺序优先，可能遮蔽）
  const stringFinds = normalized
    .map((e) => e.find)
    .filter((f): f is string => typeof f === "string");
  for (let i = 0; i < stringFinds.length; i++) {
    for (let j = i + 1; j < stringFinds.length; j++) {
      const [a, b] = [stringFinds[i], stringFinds[j]];
      if (a.startsWith(b + "/") || b.startsWith(a + "/")) {
        console.warn(
          `[weapp-dev] copy 条目存在前缀包含关系: "${a}" 与 "${b}"，数组靠前者优先生效`,
        );
      }
    }
  }

  return normalized;
}

/** 代码路径命中某 entry 的 find 前缀（find 为带尾斜杠的目录前缀） */
export function findEntryByCodePath(
  entries: NormalizedCopyEntry[],
  codePath: string,
): NormalizedCopyEntry | undefined {
  return entries.find((entry) => {
    const { find } = entry;
    if (find === undefined) return false;
    return codePath.startsWith(find);
  });
}

/** 路径命中某 entry 的 from 文件（兼容 cwd 相对与绝对路径两种传入） */
export function findEntryByFrom(
  entries: NormalizedCopyEntry[],
  filepath: string,
  cwd: string = process.cwd(),
): NormalizedCopyEntry | undefined {
  const normalized = resolve(cwd, filepath);
  return entries.find((entry) => entry.from.some((f) => resolve(cwd, f) === normalized));
}

/** 去掉代码路径中的 find 前缀（find 带尾斜杠，返回值为相对剩余路径） */
export function stripFindPrefix(find: string, codePath: string): string {
  return codePath.startsWith(find) ? codePath.slice(find.length) : codePath;
}

/**
 * 计算某代码路径在命中 entry 下的替换结果，统一为 地址前缀 + 完整代码路径：
 * - server：dev server 地址 + 代码路径（无可用地址时返回 undefined，不替换）
 * - http：配置的 CDN 前缀 + 代码路径（层级与 src 保持一致）
 */
export function replacementUrl(
  entry: NormalizedCopyEntry,
  codePath: string,
  serverUrl: string | undefined,
): string | undefined {
  if (entry.find === undefined) return undefined;
  const { replacement } = entry;

  if (replacement.kind === "server") {
    if (!serverUrl) return undefined;
    return `${serverUrl.replace(/\/+$/, "")}${codePath}`;
  }

  if (replacement.kind === "http") {
    return `${replacement.url}${codePath}`;
  }

  return undefined;
}

/** 该 entry 的资源是否外置（当前环境跳过复制、仅改写路径） */
export function isExternal(entry: NormalizedCopyEntry): boolean {
  return entry.replacement.kind !== "local";
}

/**
 * 当前环境下 entry 的有效处置方式。
 * "server" mode 在无 dev server（build 场景）时降级为 local：
 * 复制进 dist、不改写路径，否则会写出无服务响应的地址。
 */
export function effectiveReplacement(
  entry: NormalizedCopyEntry,
  devServerReady: boolean,
): ResolvedReplacement {
  if (entry.replacement.kind === "server" && !devServerReady) {
    return { kind: "local" };
  }
  return entry.replacement;
}

/** 当前环境下该 entry 是否需要复制进 dist */
export function isCopyable(entry: NormalizedCopyEntry, devServerReady: boolean): boolean {
  return effectiveReplacement(entry, devServerReady).kind === "local";
}
