import { isAbsolute, relative, resolve, sep } from "node:path";

import { WeappDevContext } from "@/config/mergedConfig";

/**
 * 将源文件映射到输出目录，保留它在 srcRoot 下的目录结构。
 * 相对路径以项目 cwd 为起点，绝对路径可直接传入。
 *
 * @example
 * 当 cwd 为 C:/example/weapp、srcRoot 为 src、outDir 为 dist 时，
 * src/pages/index/index.wxml 和 C:/example/weapp/src/pages/index/index.wxml
 * 都映射到 C:/example/weapp/dist/pages/index/index.wxml。
 * 实际返回值使用当前系统的路径分隔符。
 */
export function resolveDistPath(srcPath: string) {
  const distPath = tryResolveDistPath(srcPath);
  if (!distPath) {
    throw new Error(`Source file is outside srcRoot: ${srcPath}`);
  }
  return distPath;
}

export function tryResolveDistPath(srcPath: string) {
  const { cwd, outDir } = WeappDevContext.config;
  const relativePath = getSrcRelativePath(srcPath);
  if (relativePath === undefined) return;
  return resolve(cwd, outDir, relativePath);
}

export function isPathInsideSrcRoot(filePath: string) {
  return getSrcRelativePath(filePath) !== undefined;
}

function getSrcRelativePath(srcPath: string) {
  const { cwd, srcRoot } = WeappDevContext.config;
  // 从源目录出发，例如得到 pages/index/index.wxml。
  const relativePath = relative(resolve(cwd, srcRoot), resolve(cwd, srcPath));
  // 空路径指向源目录本身，父级路径或跨盘符的绝对路径指向源目录之外。
  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    return;
  }
  return relativePath;
}
