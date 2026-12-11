---
"weapp-dev": minor
---

支持独立编译和监听云函数。校验并同步 `weapp.cloudfunctionRoot` 与 `project.config.json`，按每个云函数的 `package.json` 的 `main` 编译对应的 TS 入口，并原位输出 JS。

- 新增 `weapp-dev cloud init <name>`，创建带 `wx-server-sdk` 的 TypeScript 云函数模板。
- 新增 `weapp-dev build cloud`，可单独编译云函数。全量构建也会执行该任务。
- 新增 `weapp.enableCloudCompile`，默认为 `true`。设为 `false` 时，从构建任务列表移除 `cloud` 步骤，并停用开发模式的云函数编译监听。
- 开发模式监听云函数 TS、包配置和编译依赖，删除入口时清理本次生成且内容未被改动的对应 JS。
