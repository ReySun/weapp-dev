# 静态资源与 CDN

在 `vite.config.ts` 中配置 [`weapp.copy`](/config/weapp#copy)，可以将资源复制进小程序包、交给 Vite 开发服务器提供，或将资源引用改写为 CDN 地址。

```ts
import { defineConfig } from "weapp-dev/config";

export default defineConfig({
  weapp: {
    copy: [
      "assets/tabbar",
      { source: "assets/preview", mode: "server" },
      { source: "assets/images", mode: "https://cdn.example.com/my-project" },
    ],
  },
});
```

`source` 相对于 `srcRoot`。上面的 `assets/tabbar` 对应 `src/assets/tabbar`，复制后保留目录结构。需要放在小程序包内的资源，例如 tabbar 图标，请使用 `local` 模式。

| `mode`          | `weapp-dev dev`                                            | `weapp-dev build`      |
| --------------- | ---------------------------------------------------------- | ---------------------- |
| `local`（默认） | 复制到 `outDir`，监听匹配文件的新增、修改和删除            | 复制到 `outDir`        |
| `server`        | 通过 Vite 开发服务器提供资源，并将引用改写为开发服务器地址 | 按 `local` 处理        |
| HTTP(S) 地址    | 将引用改写为配置的地址                                     | 将引用改写为配置的地址 |

## 路径改写与上传

使用 `server` 或 HTTP(S) 地址时，请以目录作为 `source`，并在代码中使用从小程序根目录起算的资源路径。改写覆盖 WXML 的 `src` 和内联样式、WXSS 的 `url()`，以及 JS 产物中的字符串字面量。相对路径保持原样。

例如，`src/assets/images/logo.png` 在 WXML 中写成 `/assets/images/logo.png`，上面的配置会将它改写为 `https://cdn.example.com/my-project/assets/images/logo.png`。部署到 CDN 时，按这一地址上传原文件，保留 `assets/images/` 目录层级。HTTP(S) 模式的资源由 CDN 提供，构建会跳过这些文件的复制。

目录重叠时，引用会使用第一个匹配的条目。建议按用途拆分目录，方便确认各资源的输出位置。

## 真机预览

`server` 模式优先使用 Vite 的局域网地址。启动后可查看终端中的「静态资源地址」。真机预览时，手机需要能访问该地址。如果设备无法访问开发机，可以改用 HTTP(S) 地址，在开发和生产中使用同一个可访问的资源前缀。

## 从旧配置迁移

- 将旧的 `cdn.dirs` 拆成多个 `copy` 条目。每个条目的 `source` 填原目录，`mode` 填原 `cdn.url`，即可在开发和生产中使用该 CDN。
- 如果开发时需要由 Vite 提供资源，并且生产时希望把资源打进小程序包，使用 `mode: "server"`。若生产仍需走 CDN，请在生产配置中为同一条目提供 HTTP(S) 地址。
- 将旧的 `copy: [{ from: "src/assets", to: "dist/assets" }]` 改为 `copy: ["assets"]`。旧写法中的 glob、自定义目标目录、扁平化和重命名需要调整为新的源目录结构。
