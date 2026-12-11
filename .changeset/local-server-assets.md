---
"weapp-dev": minor
---

将静态资源复制和外置统一到 `weapp.copy`。条目现在使用相对于 `srcRoot` 的 `source`，可选 `mode` 支持本地复制、Vite 开发服务器和 HTTP(S) 地址。旧的 `weapp.cdn` 和旧版复制条目需要迁移。例如，`{ from: "src/assets", to: "dist/assets" }` 改为 `"assets"`，旧 CDN 目录则使用 `{ source: "assets", mode: "https://cdn.example.com" }`。

- 修复开发监听漏处理文件事件的问题，并同步本地静态资源的新增、修改和删除。
- 修复 WXML 移回原路径后因缓存跳过编译的问题。
- 更新 Vite 和 tsdown 依赖，补充小程序与云函数的文件监听及 WXML 组件自动注册回归测试。
