import { describe, expect, it } from "vitest";

import type { NormalizedCopyEntry } from "@/compiler/copy/pathRewrite";
import { replaceAssetPaths } from "@/compiler/replace/replaceAssetPaths";

const httpEntry: NormalizedCopyEntry = {
  from: ["/abs/src/assets/cdn/banner.png"],
  to: "/abs/dist/assets/cdn",
  flatten: true,
  replacement: { kind: "http", url: "https://cdn.example.com/p" },
  find: "/assets/cdn/",
};

const localEntry: NormalizedCopyEntry = {
  from: ["/abs/src/assets/tabbar/home.png"],
  to: "/abs/dist/assets/tabbar",
  flatten: true,
  replacement: { kind: "local" },
  find: undefined,
};

const serverEntry: NormalizedCopyEntry = {
  from: ["/abs/src/assets/cdn/banner.png"],
  to: "/abs/dist/assets/cdn",
  flatten: true,
  replacement: { kind: "server" },
  find: "/assets/cdn/",
};

const entries = [httpEntry, localEntry];

describe("replaceAssetPaths", () => {
  it("wxml: src 属性命中 http entry 时替换，local entry 不动", () => {
    const content = `<image src="/assets/cdn/banner.png" /><image src="/assets/tabbar/home.png" />`;
    expect(replaceAssetPaths({ content, fileType: "wxml", entries })).toBe(
      `<image src="https://cdn.example.com/p/assets/cdn/banner.png" /><image src="/assets/tabbar/home.png" />`,
    );
  });

  it("wxml: style 内联 url() 替换", () => {
    const content = `<view style="background: url(/assets/cdn/banner.png)"></view>`;
    expect(replaceAssetPaths({ content, fileType: "wxml", entries })).toBe(
      `<view style="background: url(https://cdn.example.com/p/assets/cdn/banner.png)"></view>`,
    );
  });

  it("wxss: url() 三种引号形式替换", () => {
    const content = `a{background:url(/assets/cdn/a.png)}b{background:url('/assets/cdn/b.png')}c{background:url("/assets/cdn/c.png")}`;
    const out = replaceAssetPaths({ content, fileType: "wxss", entries });
    expect(out).toContain("url(https://cdn.example.com/p/assets/cdn/a.png)");
    expect(out).toContain("url('https://cdn.example.com/p/assets/cdn/b.png')");
    expect(out).toContain('url("https://cdn.example.com/p/assets/cdn/c.png")');
  });

  it("js: 字符串字面量中的绝对路径替换，相对路径不动", () => {
    const content = `const a = "/assets/cdn/banner.png"; const b = "./assets/cdn/x.png";`;
    expect(replaceAssetPaths({ content, fileType: "js", entries })).toBe(
      `const a = "https://cdn.example.com/p/assets/cdn/banner.png"; const b = "./assets/cdn/x.png";`,
    );
  });

  it("server entry 用 serverUrl 替换；无 serverUrl 时不动", () => {
    const content = `<image src="/assets/cdn/banner.png" />`;
    expect(
      replaceAssetPaths({
        content,
        fileType: "wxml",
        entries: [serverEntry],
        serverUrl: "http://192.168.1.2:3000",
      }),
    ).toBe(`<image src="http://192.168.1.2:3000/assets/cdn/banner.png" />`);
    expect(replaceAssetPaths({ content, fileType: "wxml", entries: [serverEntry] })).toBe(content);
  });

  it("嵌套路径保持目录层级", () => {
    const content = `<image src="/assets/cdn/icons/deep/home.png" />`;
    expect(replaceAssetPaths({ content, fileType: "wxml", entries })).toBe(
      `<image src="https://cdn.example.com/p/assets/cdn/icons/deep/home.png" />`,
    );
  });
});
