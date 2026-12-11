import type { ViteDevServer } from "vite";

import { WeappDevContext } from "@/config/mergedConfig";

/**
 * 从 Vite 开发服务器获取可用的访问 URL
 * 优先返回局域网地址（方便手机预览），fallback 到本地地址
 */
export function getDevServerUrl(server: ViteDevServer): string | undefined {
  return server.resolvedUrls?.network?.[0] ?? server.resolvedUrls?.local?.[0];
}

/**
 * 获取真实运行中的 dev server 地址（无 server 时返回 undefined）。
 * "server" mode 的路径替换只在有真实 server 时进行；
 * undefined 时该 entry 应降级为 local（复制进 dist、不改写路径）。
 */
export function getDevServerUrlOrUndefined(): string | undefined {
  const server = WeappDevContext.viteDevServer;
  if (!server) return undefined;
  const url = getDevServerUrl(server);
  return url ? url.replace(/\/+$/, "") : undefined;
}

/**
 * 是否有真实运行中的 dev server。
 */
export function hasDevServer(): boolean {
  return Boolean(getDevServerUrlOrUndefined());
}
