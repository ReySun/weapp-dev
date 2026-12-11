// https://github.com/rolldown/tsdown/blob/main/src/features/copy.ts
// MIT License
import path from "node:path";

import { glob, isDynamicPattern } from "tinyglobby";

import type { WeappDevConfig } from "@/config/weappDevConfig";
import type { Awaitable } from "@/types/utils";
import { toArray } from "@/utils/array/toArray";
import { fsCopy } from "@/utils/fs/fs";

import type { WeappDevCopyEntry } from "./pathRewrite";

/** 传给 tsdown copy 的条目（from/to 为 cwd 相对路径） */
export interface TsdownCopyEntry {
  from: string | string[];
  to: string;
  flatten: boolean;
}

export type CopyOptions = Array<string | WeappDevCopyEntry>;
export type CopyOptionsFn = (options: WeappDevConfig) => Awaitable<CopyOptions>;

/**
 * 执行复制：接收 tsdown copy 条目（由 copyAssets 从 copy 配置派生）。
 */
export async function copy(copyEntries: TsdownCopyEntry[]): Promise<void> {
  if (!copyEntries.length) return;
  const resolved = await resolveCopyEntries(copyEntries);
  await Promise.all(resolved.map(({ from, to }) => fsCopy(from, to)));
}

export async function resolveCopyEntries(
  copyEntries: TsdownCopyEntry[],
): Promise<Array<{ from: string; to: string }>> {
  const cwd = process.cwd();
  const resolved = (
    await Promise.all(
      copyEntries.map(async (entry) => {
        let from = toArray(entry.from);

        if (from.some((f) => isDynamicPattern(f))) {
          from = await glob(from, {
            cwd,
            onlyFiles: true,
            expandDirectories: false,
          });
        }

        return from.map((file) => resolveCopyEntry({ ...entry, from: file }, cwd));
      }),
    )
  ).flat();

  return resolved;
}

// https://github.com/vladshcherbin/rollup-plugin-copy/blob/master/src/index.js
// MIT License
//
// flatten=false 时：to 为根输出目录，dest = <to>/<from 相对路径去掉首段>/文件名。
// 例如 from=src/assets/cdn/logo.png、to=dist → dist/assets/cdn/logo.png，
// 即 srcRoot 下的目录结构原样保留到 outDir。
export function resolveCopyEntry(
  entry: TsdownCopyEntry & { from: string },
  cwd: string,
): { from: string; to: string } {
  const { flatten } = entry;
  const from = path.resolve(cwd, entry.from);
  const to = path.resolve(cwd, entry.to);

  const { base, dir } = path.parse(path.relative(cwd, from));
  const destFolder = flatten || (!flatten && !dir) ? to : dir.replace(dir.split(path.sep)[0], to);
  const dest = path.join(destFolder, base);

  return { from, to: dest };
}

