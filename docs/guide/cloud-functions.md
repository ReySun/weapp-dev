# 云函数

## 配置目录

云函数目录必须与生效的 `srcRoot` 同级。以下示例假设 `srcRoot` 为 `src`，两个目录都在项目根目录下。这能避免小程序构建误扫描或复制云函数文件。

```text
src/
cloudfunction/
project.config.json
vite.config.ts
```

在 `project.config.json` 或 `vite.config.ts` 的 `weapp` 中设置 `cloudfunctionRoot`，例如 `"cloudfunction/"`。

- 只在 `project.config.json` 中设置时，weapp-dev 使用该值。
- 只在 `weapp` 中设置时，校验通过后会补写到 `project.config.json`。
- 两处都设置时，会先解析路径并忽略盘符，再比较路径是否一致。

目录不同级或两处路径不一致时，weapp-dev 会输出提示并跳过云函数处理。

## 创建云函数

运行 `weapp-dev cloud init <name>`，例如：

```bash
weapp-dev cloud init login
```

命令在云函数根目录下生成 `login/index.ts`、`login/package.json` 和 `login/config.json`。模板使用 `wx-server-sdk`，入口配置为 `"main": "index.js"`。函数目录已存在时会报错，原有文件会保留。

如果另一个终端已运行 `weapp-dev dev`，新增文件会触发监听编译。单独运行初始化命令时，创建完成后可以运行 `weapp-dev build cloud` 生成 JS。

## 编译与监听

`weapp-dev build` 会运行独立的云函数编译步骤，也可以用 `weapp-dev build cloud` 单独编译。编译器只读取云函数根目录直属子目录中的 `package.json`。例如 `main` 为 `lib/index.js` 时，将 `lib/index.ts` 作为该函数的独立入口，然后把产物写回 `lib/index.js`。缺少对应 TS 入口的函数会跳过。

`weapp-dev dev` 会监听云函数目录下 TS 文件的新增、修改和删除，也会监听直属函数包的 `package.json` 和编译时发现的依赖。删除入口 TS 时，只清理本次进程生成且内容未被改动的对应 JS。

## 关闭云函数编译

`weapp.enableCloudCompile` 默认为 `true`。需要关闭时，在 `vite.config.ts` 中设置：

```ts
import { defineConfig } from "weapp-dev/config";

export default defineConfig({
  weapp: {
    enableCloudCompile: false,
  },
});
```

设为 `false` 后，任务列表会直接移除 `cloud` 编译步骤。显式运行 `weapp-dev build cloud` 也不会执行编译，开发模式也会停用云函数编译监听。只要云函数目录配置有效，仍可用 `weapp-dev cloud init <name>` 创建函数。
