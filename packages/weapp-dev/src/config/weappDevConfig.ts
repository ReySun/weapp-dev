import type { LogLevel } from "vite";
import type { createContext } from "weapp-tailwindcss/core";

import type { CopyOptions, CopyOptionsFn } from "@/compiler/copy/copy";
import type { WeappPlatform } from "@/weapp/platform";

import type { WeappDevComponentsConfig } from "./componentResolver";
import type { WeappDevCopyEntry } from "@/compiler/copy/pathRewrite";


type WeappTwConfig = Parameters<typeof createContext>[0];
export type WeappDevTwConfig = WeappTwConfig & {
  enable?: boolean;
};

/**
 * WeappDev 开发配置
 */
export interface WeappDevConfig {
  /**
   * 应用入口目录（`app.json` 所在目录）。
   * ts 模板在 `miniprogram` 目录；
   * @default 'src'
   */
  srcRoot?: string;

  /**
   * 云函数目录。省略时使用 `project.config.json` 中的 `cloudfunctionRoot`。
   * 无论从哪里配置，云函数目录都必须与 `srcRoot` 同级，否则会跳过云函数处理。
   * 这样小程序源码和云函数各有独立目录，避免小程序构建扫描或复制云函数文件。
   *
   * 云函数编译约定：扫描直属子目录中的 `package.json`，将 `main` 末尾的
   * `.js` 换成 `.ts` 作为独立编译入口，编译结果写到入口同级的原 `main` 路径。
   * 例如，`main` 为 `index.js` 时，将 `index.ts` 编译为 `index.js`，没有`index.ts`则跳过。
   *
   * 编译的ts打包为一个js文件
   * 这里这么处理主要是考虑可以可以使用src目录下的其他代码、类型定义等
   */
  cloudfunctionRoot?: string;

  /**
   * 是否开启云函数编译。
   * @default true
   */
  enableCloudCompile?: boolean;

  /**
   * 输出目录
   * @default 'dist'
   */
  outDir?: string;

  /**
   * 是否清输出目录
   * @default true
   */
  emptyOutDir?: boolean;

  /**
   * 日志级别
   * @default 'info'
   */
  logLevel?: LogLevel;

  /**
   * The working directory of the config file.
   * - Defaults to `process.cwd()` for root config.
   * - Defaults to the package directory for workspace config.
   */
  cwd?: string;

  /**
   * 平台
   * @default 'weapp'
   *
   * "alipay" | "tt" 暂未测试过，暂时别用。
   */
  platform?: WeappPlatform;

  /**
   * 输出格式
   *
   * 推荐使用esm，打包之后选择微信开发者工具的“es6转es5”
   *
   * @default 'esm'
   *
   */
  format?: "esm" | "cjs";

  /**
   * 静态资源复制配置。
   *
   * source 为 srcRoot 下的目录路径（含嵌套目录，不支持 glob），输出位置固定为
   * outDir 下相同相对路径、保持目录层级。mode 决定资源处置方式：
   * - "local"（默认）：复制进 dist，代码路径不改写
   * - "server"：代码中的 `/{source}/...` 路径改写为 vite dev server 地址，跳过复制
   * - http(s) 前缀：改写为 前缀 + 完整代码路径（层级与 src 一致），跳过复制
   *
   * js/wxs/json/wxss 内部已处理，无需在此配置。
   *
   * @example
   * ```ts
   * const isProd = process.env.NODE_ENV === "production";
   * copy: [
   *   'assets/tabbar',                       // 纯复制
   *   { source: 'assets/cdn', mode: isProd ? 'https://cdn.example.com/my-project' : 'server' },
   * ]
   * ```
   */
  copy?: Array<string | WeappDevCopyEntry> | CopyOptionsFn;

  /**
   * weapp-tailwindcss配置。如果你使用tw的话，可以自定义它
   *
   * https://www.npmjs.com/package/weapp-tailwindcss
   *
   * https://tw.icebreaker.top/docs/api/options/important
   */
  weappTwConfig?: WeappDevTwConfig;

  npm?: WeappDevNpmConfig;

  /**
   * 组件自动注册配置
   *
   * - 'auto'：默认值，自动扫描 src/components + 内置 Vant/TDesign
   * - 数组：自定义 resolver 列表
   *
   * @default 'auto'
   *
   * @example
   * ```ts
   * import { VantResolver, TDesignResolver } from 'weapp-dev/config';
   *
   * components: [
   *   VantResolver({ from: 'src/vant-weapp' }),  // 手动复制 vant 源码改造
   *   TDesignResolver(),
   *   { match: 'nut-', from: '@nutui/nutui-miniprogram', template: '{name}/index' },
   * ]
   * ```
   */
  components?: WeappDevComponentsConfig;

  /**
   * @experimental
   */
  tsdown?: {
    /**
     * @deprecated
     * 打包ts文件是否unbundle，直接沿用tsdown的unbundle配置
     *
     * 实测，项目比较大会导致微信开发者工具异常bug（猜猜是unbundle时js文件过多引起）
     */
    unbundle?: boolean;
  };
}

interface WeappDevNpmDependencies {
  dependencies: string[];
}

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
   *
   * 一般不需要设置这个，package.json 中 dependencies的依赖会自动被添加到主包的依赖中。
   *
   * 设置了也没用，只要package.json 中 dependencies 有依赖便会打包。
   *
   * @deprecated
   */
  mainPackage?: WeappDevNpmDependencies;
  /**
   * 子包依赖
   *
   * 依赖仅在子包中使用时，可以这么设置。注意，设置子包的依赖后，主包中将不会存在该依赖。
   *
   * @example
   * ```ts
   * {
   *   sub1: {
   *     dependencies: ['mp-html'],
   *   },
   *   sub2: {
   *     dependencies: ['dayjs'],
   *   },
   * }
   * ```
   */
  subPackages?: Record<string, WeappDevNpmDependencies>;
}

/**
 * 解析后的 WeappDev 配置（所有带默认值的字段变为必填）
 */
export interface ResolvedWeappDevConfig extends WeappDevConfig {
  srcRoot: string;
  enableCloudCompile: boolean;
  outDir: string;
  emptyOutDir: boolean;
  logLevel: LogLevel;
  cwd: string;
  platform: WeappPlatform;
  format: "esm" | "cjs";
  weappTwConfig: NonNullable<WeappDevConfig["weappTwConfig"]>;
  npm: NonNullable<WeappDevConfig["npm"]>;
  components: NonNullable<WeappDevConfig["components"]>;
}

export const DefaultWeappDevConfig: ResolvedWeappDevConfig = {
  srcRoot: "src",
  enableCloudCompile: true,
  outDir: "dist",
  logLevel: "info",
  platform: "weapp",
  format: "esm",
  cwd: process.cwd(),
  emptyOutDir: true,
  weappTwConfig: {
    customAttributes: {
      "*": [/[a-z]+Class|[^-\s]+-class|className/],
    },
    logLevel: "silent",
  },
  npm: {
    enable: true,
    cache: true,
  },
  components: "auto",
};
