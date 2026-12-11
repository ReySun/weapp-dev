# 构建流程

`weapp-dev` 默认按固定顺序执行 **6 个阶段**，以 Listr 任务列表的形式展示进度与耗时：

```
1. NPM 构建 → 2. WXSS 编译 → 3. WXML 转译 → 4. 资源复制 → 5. TS 编译 → 6. 云函数编译
```

## 各阶段说明

### 1. NPM 构建

使用 `miniprogram-ci` 将 `package.json` 的 `dependencies` 构建为 `dist/miniprogram_npm/`。支持构建缓存与子包依赖分配。详见 [npm 依赖](/guide/npm)。

无条件执行时自动跳过（无 dependencies 或 `npm.enable: false`）。

### 2. WXSS 编译

通过 Vite + `weapp-tailwindcss/vite` 编译 `srcRoot` 下所有样式文件（`.css` / `.less` / `.scss` 等），以 `preserveModules` 保持目录结构输出 `.wxss`。同时从全局样式产物中提取已生成的类名建立缓存，供 WXML 增量阶段使用。详见 [样式（WXSS）](/guide/styling)。

### 3. WXML 转译

- weapp-tailwindcss 转义 Tailwind 类名；
- 检测可解析的组件标签并在输出 JSON 中自动注册；
- 改写匹配 `weapp.copy` 外置模式的资源路径。

详见 [WXML 与组件](/guide/wxml)。

### 4. 资源复制

复制 `srcRoot` 根级 JSON，以及源码目录下的 JS、WXS 和 WXSS。JSON 的具体规则见[JSON 文件处理](/guide/json-handling)。

### 5. TS 编译

使用 tsdown 编译 TypeScript：自动识别入口、按分包结构拆分代码、清理空导出、改写 pnpm 路径。详见 [TypeScript 与分包](/guide/typescript)。

非增量 TS 构建同时处理 [`weapp.copy`](/config/weapp#copy) 中需要复制的静态资源。单独执行 `weapp-dev build copy` 只运行内置资源复制，项目没有 TS 入口时也会跳过这部分自定义资源的构建复制。

### 6. 云函数编译 {#cloud-functions}

独立编译云函数。将 `weapp.enableCloudCompile` 设为 `false` 时，任务列表会移除此阶段。入口规则和单独构建命令见[云函数指南](/guide/cloud-functions)。

## 开发与生产的差异

|          | `weapp-dev dev`                                     | `weapp-dev build`                               |
| -------- | --------------------------------------------------- | ----------------------------------------------- |
| WXSS     | Vite Dev Server 逐文件编译                          | Vite 全量构建 + 压缩                            |
| TS       | watch 增量编译                                      | 全量构建 + 压缩 + bundle 报告                   |
| 静态资源 | `server` 使用 Vite 地址，HTTP(S) 模式使用配置的地址 | `server` 按本地复制，HTTP(S) 模式使用配置的地址 |
| 文件监听 | 启动后持续监听                                      | 无                                              |

## 开发模式的增量更新

开发模式下，Vite watcher 按文件类型分发任务。

| 变更                           | 处理                                 |
| ------------------------------ | ------------------------------------ |
| `.wxml` 新增或修改             | 转译该文件。内容未变且产物存在时跳过 |
| `.less` / `.scss` 等新增或修改 | 重新编译该样式文件                   |
| `.ts` 新增、修改或删除         | 触发 TS 重编译。删除时清理对应产物   |
| 页面 `.json` 新增或修改        | 重扫同名 WXML，更新输出中的组件注册  |
| 本地复制资源新增或修改         | 增量复制到 `outDir`                  |
| 源文件删除                     | 清理对应产物                         |

移动文件时，旧路径按删除处理，新路径按新增处理。小程序文件事件按文件和事件类型做 200ms 防抖。云函数的监听和产物清理规则见[云函数指南](/guide/cloud-functions)。

## 构建前检查

- 根目录缺少 `project.config.json` 时交互式确认是否继续；
- 构建完成后校验 `project.config.json` 的 `miniprogramRoot` 与 `outDir` 是否匹配，不匹配时输出警告提示修改。
