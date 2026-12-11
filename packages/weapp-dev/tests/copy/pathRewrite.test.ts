import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  findEntryByCodePath,
  findEntryByFrom,
  isExternal,
  normalizeCopyEntries,
  replacementUrl,
} from "@/compiler/copy/pathRewrite";

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "pathrewrite-"));
  mkdirSync(join(cwd, "src/assets/cdn"), { recursive: true });
  mkdirSync(join(cwd, "src/assets/tabbar"), { recursive: true });
  writeFileSync(join(cwd, "src/assets/cdn/banner.png"), "png");
  writeFileSync(join(cwd, "src/assets/tabbar/home.png"), "png");
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe("normalizeCopyEntries", () => {
  it("字符串简写展开为文件列表，默认 local、find 为空", async () => {
    const entries = await normalizeCopyEntries(["assets/tabbar"], cwd, "src", "dist");
    expect(entries).toHaveLength(1);
    expect(entries[0].from).toEqual(["src/assets/tabbar/home.png"]);
    expect(entries[0].to).toBe("dist");
    expect(entries[0].flatten).toBe(false);
    expect(entries[0].replacement).toEqual({ kind: "local" });
    expect(entries[0].find).toBeUndefined();
  });

  it("glob source 直接报错（find 前缀会失效）", async () => {
    await expect(
      normalizeCopyEntries(
        [{ source: "assets/cdn/**/*", mode: "https://cdn.example.com/p" }],
        cwd,
        "src",
        "dist",
      ),
    ).rejects.toThrow(/glob/);
  });

  it("mode 为 server / 带尾斜杠的 http 时归一化，find 派生自 source", async () => {
    const entries = await normalizeCopyEntries(
      [
        { source: "assets/cdn", mode: "server" },
        { source: "assets/tabbar", mode: "https://cdn.example.com/p/" },
      ],
      cwd,
      "src",
      "dist",
    );
    expect(entries[0].replacement).toEqual({ kind: "server" });
    expect(entries[0].find).toBe("/assets/cdn/");
    expect(entries[1].replacement).toEqual({ kind: "http", url: "https://cdn.example.com/p" });
    expect(entries[1].find).toBe("/assets/tabbar/");
  });

  it("source 带 srcRoot 前缀时剥除并 warn", async () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: string) => warnings.push(String(msg));
    try {
      const entries = await normalizeCopyEntries(["src/assets/tabbar"], cwd, "src", "dist");
      expect(entries[0].from).toEqual(["src/assets/tabbar/home.png"]);
      expect(entries[0].to).toBe("dist");
      expect(warnings.some((w) => w.includes("srcRoot"))).toBe(true);
    } finally {
      console.warn = origWarn;
    }
  });

  it("source 带前导斜杠 / 尾部斜杠时归一化", async () => {
    const entries = await normalizeCopyEntries(["/assets/tabbar/"], cwd, "src", "dist");
    expect(entries[0].from).toEqual(["src/assets/tabbar/home.png"]);
    expect(entries[0].to).toBe("dist");
  });

  it("非法 mode 字符串抛错", async () => {
    await expect(
      normalizeCopyEntries([{ source: "assets/cdn", mode: "ftp://x" }], cwd, "src", "dist"),
    ).rejects.toThrow(/mode/);
  });

  it("source 为空时抛错", async () => {
    await expect(normalizeCopyEntries(["/"], cwd, "src", "dist")).rejects.toThrow(/source/);
  });

  it("单文件 source 保持原相对路径", async () => {
    mkdirSync(join(cwd, "src/styles"), { recursive: true });
    writeFileSync(join(cwd, "src/styles/theme.css"), "css");
    const entries = await normalizeCopyEntries(["styles/theme.css"], cwd, "src", "dist");
    expect(entries[0].from).toEqual(["src/styles/theme.css"]);
    expect(entries[0].to).toBe("dist");
  });

  it("source 未匹配到文件时 warn", async () => {
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg: string) => warnings.push(String(msg));
    try {
      const entries = await normalizeCopyEntries(["assets/nope"], cwd, "src", "dist");
      expect(entries[0].from).toEqual([]);
      expect(warnings.some((w) => w.includes("未匹配到文件"))).toBe(true);
    } finally {
      console.warn = origWarn;
    }
  });
});

describe("findEntryByCodePath", () => {
  it("find 为带尾斜杠的目录前缀，只匹配前缀下的路径", async () => {
    const entries = await normalizeCopyEntries(
      [{ source: "assets/cdn", mode: "server" }],
      cwd,
      "src",
      "dist",
    );
    expect(findEntryByCodePath(entries, "/assets/cdn/banner.png")).toBe(entries[0]);
    // 裸前缀（无尾斜杠内容）与紧邻同名前缀都不命中
    expect(findEntryByCodePath(entries, "/assets/cdn")).toBeUndefined();
    expect(findEntryByCodePath(entries, "/assets/cdnfoo/x.png")).toBeUndefined();
    expect(findEntryByCodePath(entries, "/other/x.png")).toBeUndefined();
  });

  it("local entry 不参与代码路径匹配", async () => {
    const entries = await normalizeCopyEntries(["assets/tabbar"], cwd, "src", "dist");
    expect(findEntryByCodePath(entries, "/assets/tabbar/home.png")).toBeUndefined();
  });

  it("数组顺序优先：先匹配先生效", async () => {
    mkdirSync(join(cwd, "src/assets/shared"), { recursive: true });
    writeFileSync(join(cwd, "src/assets/shared/x.png"), "png");
    const entries = await normalizeCopyEntries(
      [
        { source: "assets", mode: "server" },
        { source: "assets/cdn", mode: "https://cdn.example.com" },
      ],
      cwd,
      "src",
      "dist",
    );
    expect(findEntryByCodePath(entries, "/assets/cdn/b.png")?.replacement).toEqual({
      kind: "server",
    });
  });
});

describe("findEntryByFrom", () => {
  it("按绝对路径 / cwd 相对路径命中 from 文件", async () => {
    const entries = await normalizeCopyEntries(
      ["assets/tabbar", { source: "assets/cdn", mode: "server" }],
      cwd,
      "src",
      "dist",
    );
    expect(
      findEntryByFrom(entries, join(cwd, "src/assets/tabbar/home.png"), cwd)?.replacement,
    ).toEqual({ kind: "local" });
    expect(findEntryByFrom(entries, "src/assets/cdn/banner.png", cwd)?.replacement).toEqual({
      kind: "server",
    });
    expect(findEntryByFrom(entries, join(cwd, "src/app.ts"), cwd)).toBeUndefined();
  });
});

describe("replacementUrl", () => {
  it("http mode 为配置前缀 + 完整代码路径（层级与 src 一致）", async () => {
    const entries = await normalizeCopyEntries(
      [{ source: "assets/cdn", mode: "https://cdn.example.com/p" }],
      cwd,
      "src",
      "dist",
    );
    expect(replacementUrl(entries[0], "/assets/cdn/banner.png", undefined)).toBe(
      "https://cdn.example.com/p/assets/cdn/banner.png",
    );
  });

  it("server mode 保留 find 前缀；无 serverUrl 时返回 undefined", async () => {
    const [serverEntry] = await normalizeCopyEntries(
      [{ source: "assets/cdn", mode: "server" }],
      cwd,
      "src",
      "dist",
    );
    expect(replacementUrl(serverEntry, "/assets/cdn/x.png", undefined)).toBeUndefined();
    expect(replacementUrl(serverEntry, "/assets/cdn/x.png", "http://192.168.1.2:3000")).toBe(
      "http://192.168.1.2:3000/assets/cdn/x.png",
    );
    expect(isExternal(serverEntry)).toBe(true);
  });

  it("local entry 返回 undefined", async () => {
    const [localEntry] = await normalizeCopyEntries(["assets/tabbar"], cwd, "src", "dist");
    expect(replacementUrl(localEntry, "/anything.png", "http://x")).toBeUndefined();
    expect(isExternal(localEntry)).toBe(false);
  });
});
