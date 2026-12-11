# WXML 转译

WXML 转译会处理 Tailwind 类名转义、静态资源引用改写和组件自动注册。

## Tailwind 类名转义

WXML 中的 Tailwind 类名会自动转义为小程序兼容的格式：

```html
<!-- 源码 -->
<view class="h-[50px] w-[100px] bg-[#123456]"></view>

<!-- 转译后 -->
<view class="w-_100px_ h-_50px_ bg-_h_123456_"></view>
```

详见 [Tailwind CSS 指南](/guide/tailwindcss)。

## 组件自动注册

在 WXML 中直接使用组件，无需手动在页面 JSON 中维护 `usingComponents`：

```html
<van-button type="primary">按钮</van-button> <my-card title="标题" />
```

存在同名页面 JSON 时，构建会将可解析且尚未注册的组件写入输出 JSON 的 `usingComponents`。手动注册优先，源 JSON 保持原样。

详见 [组件自动注册指南](/guide/components)。

## 开发模式的行为

- **新增或修改 `.wxml`** — 转译该文件。只有内容与缓存一致且输出文件仍存在时才跳过。
- **移动或删除 `.wxml`** — 清理旧路径的产物。移动到新路径或移回原路径时，会重新生成对应产物。
- **修改页面 `.json`** — 重新扫描同名 WXML 中的组件使用情况，必要时重写 dist 中的 JSON（例如你手动删除了某个组件注册，只要 WXML 里还在用，就会重新补回）。
- **新增 Tailwind 类** — 见 [Tailwind CSS 增量更新](/guide/tailwindcss#开发模式的增量更新)。

## CDN 路径替换

配置了 [`copy.mode`](/guide/assets-cdn) 的外置资源后，匹配的 WXML 资源绝对路径会被改写，例如以下两种写法。

```html
<!-- src 属性 -->
<image src="/assets/logo.png" />

<!-- 内联 style -->
<view style="background-image: url(/static/bg.png)" />
```

以下示例为 HTTP(S) 模式的改写结果。

```html
<image src="https://cdn.example.com/assets/logo.png" />
<view style="background-image: url(https://cdn.example.com/static/bg.png)" />
```

相对路径（如 `./logo.png`、`../assets/a.png`）不受影响。
