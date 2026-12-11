# weapp 配置

`vite.config.ts` 中 `weapp` 字段的全部配置项。所有字段均为可选，下表标注了默认值。

## srcRoot

- **类型：** `string`
- **默认：** `'src'`

应用入口目录，即 `app.json` 所在目录。

当 `srcRoot` 保持默认值 `'src'` 但项目根目录下没有 `src` 文件夹、却存在 `miniprogram` 文件夹时（微信开发者工具默认 TS 模板结构），会**自动切换**为 `'miniprogram'`。

## cloudfunctionRoot

- **类型** `string`
- **默认值** 读取 `project.config.json` 中的 `cloudfunctionRoot`

云函数根目录，必须与生效的 `srcRoot` 同级。目录校验与配置同步规则见[云函数指南](/guide/cloud-functions)。

## enableCloudCompile

- **类型：** `boolean`
- **默认：** `true`

设为 `false` 时，构建任务列表会移除云函数编译步骤，`weapp-dev build cloud` 和开发模式下的云函数增量编译也会停用。

## outDir

- **类型：** `string`
- **默认：** `'dist'`

构建输出目录。构建完成后会校验 `project.config.json` 中的 `miniprogramRoot` / `srcMiniprogramRoot` 是否指向该目录，不匹配时输出警告。

## emptyOutDir

- **类型：** `boolean`
- **默认：** `true`

每次构建前是否清空输出目录。

## logLevel

- **类型：** `'info' | 'warn' | 'error' | 'silent'`
- **默认：** `'info'`

日志级别（沿用 Vite 的 `LogLevel`）。

## platform

- **类型：** `'weapp'`
- **默认：** `'weapp'`

目标平台，决定输出的文件扩展名（`.wxml` / `.wxss` 等）。

::: warning 仅支持微信小程序
目前**仅支持 `weapp`（微信小程序）**，请勿配置其他值。

其他平台在待支持计划中：

- `alipay`（支付宝小程序，`.axml` / `.acss`）
- `tt`（抖音小程序，`.ttml` / `.ttss`）
:::

## format

- **类型：** `'esm' | 'cjs'`
- **默认：** `'esm'`

TS 输出格式。推荐保持默认 `esm` 以获得更好的 tree-shaking，并在微信开发者工具中开启「增强编译」或「ES6 转 ES5」来保证运行兼容。

## copy

- **类型** `CopyOptions | CopyOptionsFn`
- **默认值** `undefined`

配置静态资源复制和路径改写。条目可以是字符串或 `{ source, mode? }`。字符串是本地复制的简写。 `source` 相对于 `srcRoot`，复制到 `outDir` 时保留相对目录层级。 `copy` 也接受返回条目数组的同步或异步函数。

```ts
export default defineConfig({
  weapp: {
    copy: [
      "assets/tabbar",
      "assets/favicon.png",
      { source: "assets/preview", mode: "server" },
      { source: "assets/images", mode: "https://cdn.example.com/my-project" },
    ],
  },
});
```

- `local` 是默认模式，开发和生产均复制资源，支持目录和单文件。
- `server` 在开发时通过 Vite 提供资源，生产构建时按 `local` 复制。
- HTTP(S) 地址将资源引用改写为对应地址，开发和生产均从该地址加载。

路径改写按目录前缀匹配。旧的 `weapp.cdn` 和 tsdown 风格的 `copy` 条目需要迁移到 `source` 和 `mode`。迁移示例见[静态资源与 CDN](/guide/assets-cdn)。

WXML、项目样式、TS 和页面 JSON 由对应的编译流程处理。请将 `copy` 指向静态资源目录，避免重复处理源码。

## weappTwConfig

- **类型：** `WeappDevTwConfig`（[weapp-tailwindcss](https://www.npmjs.com/package/weapp-tailwindcss) 配置 + `enable` 字段）
- **默认：**

```ts
{
  customAttributes: {
    "*": [/[a-z]+Class|[^-\s]+-class|className/],
  },
  logLevel: "silent",
}
```

weapp-tailwindcss 的完整配置，详见 [官方文档](https://tw.icebreaker.top/docs/api/options/important)。

Tailwind 的启用条件是自动检测的（满足任一）：

1. 项目根目录存在 `tailwind.config.{js,ts,mjs,cjs}`；
2. `package.json` 的 `dependencies` / `devDependencies` 中包含 `tailwindcss`。

未检测到 Tailwind 时此配置不生效，WXML 类名转义与 WXSS Tailwind 生成均会跳过。也可显式设置 `weappTwConfig.enable: false` 强制关闭。

常用字段示例：

```ts
export default defineConfig({
  weapp: {
    weappTwConfig: {
      rem2rpx: true, // rem 自动转 rpx
      customAttributes: {
        "*": [/[a-z]+Class|[^-\s]+-class|className/],
      },
      cssEntries: [
        // @import "weapp-tailwindcss" 所在入口样式的绝对路径
        "/absolute/path/to/src/app.less",
      ],
    },
  },
});
```

完整接入步骤见 [Tailwind CSS 指南](/guide/tailwindcss)。

## npm

- **类型：** `WeappDevNpmConfig`

npm 依赖构建配置，详见 [npm 依赖指南](/guide/npm)。

```ts
interface WeappDevNpmConfig {
  /**
   * 是否启用 npm 构建
   * @default true
   */
  enable?: boolean;
  /**
   * 是否缓存 npm 构建结果
   * @default true
   */
  cache?: boolean;
  /**
   * 主包依赖
   * @deprecated 无需配置，package.json 的 dependencies 会自动加入主包
   */
  mainPackage?: { dependencies: string[] };
  /**
   * 子包依赖：这些依赖只打进对应子包，并从主包移除
   * @example { sub1: { dependencies: ['mp-html'] } }
   */
  subPackages?: Record<string, { dependencies: string[] }>;
}
```

配置示例：

```ts
export default defineConfig({
  weapp: {
    npm: {
      enable: true, // 是否启用 npm 构建，默认 true
      cache: true, // 是否缓存构建结果，默认 true
      subPackages: {
        // 子包依赖分配：这些依赖只打进对应子包，并从主包移除
        sub1: { dependencies: ["mp-html"] },
        sub2: { dependencies: ["dayjs"] },
      },
    },
  },
});
```

| 字段          | 类型                                         | 默认   | 说明                                                                      |
| ------------- | -------------------------------------------- | ------ | ------------------------------------------------------------------------- |
| `enable`      | `boolean`                                    | `true` | 是否启用 npm 构建。关闭后即使有 dependencies 也跳过                       |
| `cache`       | `boolean`                                    | `true` | 是否缓存 `miniprogram-ci` 的构建结果，`package.json` 未变更时直接恢复缓存 |
| `subPackages` | `Record<string, { dependencies: string[] }>` | -      | 子包名 → 该子包专属依赖列表                                               |

::: info
只要根目录 `package.json` 的 `dependencies` 非空，npm 构建就会执行；没有依赖时任务自动跳过。`npm.mainPackage` 字段已废弃，无需配置。
:::

## components

- **类型：** `'auto' | WeappDevComponentsConfigItem[]`
- **默认：** `'auto'`

组件自动注册配置，详见 [组件自动注册指南](/guide/components)。

```ts
interface WeappDevComponentResolver {
  /**
   * 组件标签前缀（如 'van-'）。省略时为本地目录扫描模式
   */
  match?: string;
  /**
   * npm 包名或本地目录路径
   */
  from: string;
  /**
   * 路径模板，{name} 会被替换为去掉前缀的组件名
   * @default '{name}/index'
   */
  template?: string;
  /**
   * 个别组件路径覆盖
   */
  overrides?: Record<string, string>;
  /**
   * 是否禁用
   * @default true
   */
  enable?: boolean;
}
```

默认配置（`'auto'`）等效于：

```ts
import { LocalComponentsResolver, VantResolver, TDesignResolver } from "weapp-dev/config";

components: [
  LocalComponentsResolver(), // 扫描 src/components
  VantResolver(), // 识别 <van-*>
  TDesignResolver(), // 识别 <t-*>
];
```

配置示例：

```ts
import { defineConfig, VantResolver, LocalComponentsResolver } from "weapp-dev/config";

export default defineConfig({
  weapp: {
    components: [
      // 扫描多个本地组件目录（相对 srcRoot）
      LocalComponentsResolver(["components", "biz-components"]),

      // 手动复制 vant-weapp 源码改造（相对 srcRoot）
      VantResolver({ from: "vant-weapp" }),

      // 添加 NutUI
      {
        match: "nut-",
        from: "@nutui/nutui-miniprogram",
        template: "{name}/index",
      },
    ],
  },
});
```

完整使用场景见 [组件自动注册指南](/guide/components#自定义组件库-resolver)。

## tsdown <Badge type="warning" text="experimental" />

- **类型：** `{ unbundle?: boolean }`

::: danger 不推荐
`unbundle` 已废弃。实测项目较大时，unbundle 产生的大量 JS 文件会导致微信开发者工具出现异常，请勿开启。
:::
