import path from "node:path";
import { fileURLToPath } from "node:url";

import { normalizePath } from "vite";
import { defineConfig } from "weapp-dev/config";

export default defineConfig({
  plugins: [],
  weapp: {
    // copy: [{ from: "src/**/*.{png,jpg,jpeg,json}", to: "dist" }],
    npm: {
      enable: false,
    },
    /**
     * 静态资源路径重写配置
     *
     * 将代码中对 /assets/... 的引用改写为 CDN 或本地 dev server 地址，
     * 减少主包体积。改写结果 = mode 前缀 + 完整代码路径（层级与 src 一致）。
     *
     * - mode: "local"（默认）会原样复制到 dist/assets
     * - mode: "server" 会改写为 dev server 地址并跳过复制（build 时自动降级为复制）
     * - mode: "https://..." 会改写为 CDN 地址并跳过复制，
     *   生产构建时额外输出 cdn-manifest.json 供上传
     *
     * 手机真机预览时，若使用 "server" 需与电脑处于同一局域网，
     * 否则建议开发和生产都走线上 CDN。
     */
    copy: [
      {
        source: "assets",
        mode: "server",
      },
    ],
    weappTwConfig: {
      logLevel: "silent",
      rem2rpx: true,
      customAttributes: {
        "*": [/[a-z]+Class|[^-\s]+-class|className/],
      },
      cssEntries: [
        path.resolve(import.meta.dirname, "./src/app.less"),
      ],
    },
  },
  css: {
    preprocessorOptions: {
      less: {},
    },
  },
  server: {
    port: 3001,
    open: false,
  },
  resolve: {
    alias: {
      "@": normalizePath(fileURLToPath(new URL("./src", import.meta.url))),
    },
  },
});
