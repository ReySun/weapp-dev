import { rm, writeFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

import type { NormalizedCopyEntry } from "@/compiler/copy/pathRewrite";
import { isCopyable, normalizeCopyEntries } from "@/compiler/copy/pathRewrite";
import { WeappDevContext } from "@/config/mergedConfig";
import { fsCopy } from "@/utils/fs/fs";

import { copy, resolveCopyEntries, type TsdownCopyEntry } from "./copy";

/**
 * 把当前环境需要复制的 entry 还原为 tsdown copy 条目。
 * http mode 始终跳过；"server" mode 在无 dev server（build）时降级为复制。
 */
export function getCopyableEntries(
  entries: NormalizedCopyEntry[],
  devServerReady: boolean,
): TsdownCopyEntry[] {
  return entries
    .filter((entry) => isCopyable(entry, devServerReady))
    .map((entry) => ({
      from: entry.from,
      to: entry.to,
      flatten: entry.flatten,
    }));
}

export async function getMatchedCopyEntry(filepath: string, devServerReady: boolean) {
  const { config } = WeappDevContext;
  const entries = await normalizeCopyEntries(
    config.copy,
    config.cwd,
    config.srcRoot,
    config.outDir,
  );
  const copyable = getCopyableEntries(entries, devServerReady);

  const resolvedCopyEntryList = await resolveCopyEntries(copyable);
  const innerCopyEntryList = await resolveCopyEntries(getInnerCopyEntry());

  const matchedCopy = [...resolvedCopyEntryList, ...innerCopyEntryList].find(
    (item) => item.from === resolve(config.cwd, filepath),
  );
  return matchedCopy ? { ...matchedCopy, to: config.outDir } : null;
}

/**
 * 获取内部 copy entry（js/wxs/json/wxss 的自动复制，与用户 copy 正交）
 */
export function getInnerCopyEntry(): TsdownCopyEntry[] {
  const { srcRoot, outDir } = WeappDevContext.config;

  return [
    {
      from: [`${srcRoot}/**/*.{wxs,js,wxss}`, `${srcRoot}/*.json`],
      to: `${outDir}`,
      flatten: false,
    },
  ];
}

export async function copyAssets() {
  return copy(getInnerCopyEntry());
}

export function createAssetCopyWatcher() {
  const { cwd, copy: copyConfig, srcRoot, outDir } = WeappDevContext.config;
  const innerEntries = getInnerCopyEntry();
  const targetsBySource = new Map<string, Set<string>>();
  const sourceByTarget = new Map<string, string>();
  const pathKey = (file: string) => (sep === "\\" ? file.toLowerCase() : file);

  async function resolveWatchEntries() {
    const entries = await normalizeCopyEntries(copyConfig, cwd, srcRoot, outDir);
    // configureServer 执行时 Vite 还没有监听端口，但 watcher 始终用于 dev。
    return resolveCopyEntries([...innerEntries, ...getCopyableEntries(entries, true)]);
  }

  function recordCopy(sourceKey: string, target: string) {
    const targets = targetsBySource.get(sourceKey) ?? new Set<string>();
    targets.add(target);
    targetsBySource.set(sourceKey, targets);
    sourceByTarget.set(pathKey(target), sourceKey);
  }

  // 缓存启动时的目标路径，方便在源文件被删除后清理。
  const ready = resolveWatchEntries().then((entries) => {
    for (const { from, to } of entries) recordCopy(pathKey(from), to);
  });
  let pending = ready;

  return {
    ready,
    handle(file: string, event: "add" | "change" | "unlink"): Promise<boolean> {
      const source = resolve(cwd, file);
      const key = pathKey(source);
      const result = pending.then(async () => {
        if (event === "unlink") {
          const targets = targetsBySource.get(key);
          if (!targets) return false;
          for (const target of targets) {
            const targetKey = pathKey(target);
            if (sourceByTarget.get(targetKey) === key) {
              await rm(target, { force: true });
              sourceByTarget.delete(targetKey);
            }
          }
          targetsBySource.delete(key);
          return true;
        }

        const targets = new Set(
          (await resolveWatchEntries())
            .filter(({ from }) => pathKey(from) === key)
            .map(({ to }) => to),
        );
        for (const target of targets) {
          await fsCopy(source, target);
          recordCopy(key, target);
        }
        return targets.size > 0;
      });
      pending = result.then(
        () => {},
        () => {},
      );
      return result;
    },
  };
}

export interface CdnManifestItem {
  /** 相对 cwd 的本地文件路径 */
  local: string;
  /** CDN 上的对象 key（find 前缀 + 相对层级） */
  key: string;
  /** 完整访问 URL */
  url: string;
}

/**
 * 把外置（http mode）entry 的文件写入 <outDir>/../cdn-manifest.json。
 * 仅供 prod build 调用；server/无 http entry 时不产出。
 */
export async function writeCdnManifest(
  entries: NormalizedCopyEntry[],
  cwd: string,
  outDir: string,
): Promise<void> {
  const items: CdnManifestItem[] = [];

  for (const entry of entries) {
    if (entry.replacement.kind !== "http") continue;
    const base = entry.replacement.url;

    for (const file of entry.from) {
      // file 为 cwd 相对路径，形如 src/assets/cdn/x.png；去掉首段（srcRoot）后得到代码路径
      const local = relative(cwd, resolve(cwd, file)).split(sep).join("/");
      const key = local.split("/").slice(1).join("/");
      items.push({
        local,
        key,
        url: `${base}/${key}`,
      });
    }
  }

  if (!items.length) return;

  const manifestPath = resolve(cwd, outDir, "..", "cdn-manifest.json");
  await writeFile(manifestPath, JSON.stringify(items, null, 2));
}
