import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getCopyableEntries, writeCdnManifest } from "@/compiler/copy/copyAssets";
import { normalizeCopyEntries } from "@/compiler/copy/pathRewrite";

let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "manifest-"));
  mkdirSync(join(cwd, "src/assets/cdn/icons"), { recursive: true });
  mkdirSync(join(cwd, "src/assets/tabbar"), { recursive: true });
  writeFileSync(join(cwd, "src/assets/cdn/banner.png"), "png");
  writeFileSync(join(cwd, "src/assets/cdn/icons/home.png"), "png");
  writeFileSync(join(cwd, "src/assets/tabbar/home.png"), "png");
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe("getCopyableEntries", () => {
  it("剔除外置 entry，保留 local entry", async () => {
    const entries = await normalizeCopyEntries(
      ["assets/tabbar", { source: "assets/cdn", mode: "https://cdn.example.com/p" }],
      cwd,
      "src",
      "dist",
    );
    const copyable = getCopyableEntries(entries, false);
    expect(copyable).toHaveLength(1);
    expect(JSON.stringify(copyable)).toContain("tabbar");
    expect(JSON.stringify(copyable)).not.toContain("cdn");
  });

  it("无 dev server 时 server mode 降级为复制；有 server 时跳过", async () => {
    const entries = await normalizeCopyEntries(
      ["assets/tabbar", { source: "assets/cdn", mode: "server" }],
      cwd,
      "src",
      "dist",
    );
    const buildCopyable = getCopyableEntries(entries, false);
    expect(buildCopyable).toHaveLength(2);

    const devCopyable = getCopyableEntries(entries, true);
    expect(devCopyable).toHaveLength(1);
    expect(JSON.stringify(devCopyable)).not.toContain("cdn");
  });
});

describe("writeCdnManifest", () => {
  it("外置 entry 的文件写入 manifest，key 保持 find 前缀 + 相对层级", async () => {
    const entries = await normalizeCopyEntries(
      ["assets/tabbar", { source: "assets/cdn", mode: "https://cdn.example.com/p" }],
      cwd,
      "src",
      "dist",
    );
    await writeCdnManifest(entries, cwd, "dist");

    const manifest = JSON.parse(readFileSync(join(cwd, "cdn-manifest.json"), "utf-8"));
    expect(manifest).toHaveLength(2);
    expect(manifest).toContainEqual({
      local: "src/assets/cdn/banner.png",
      key: "assets/cdn/banner.png",
      url: "https://cdn.example.com/p/assets/cdn/banner.png",
    });
    expect(manifest).toContainEqual({
      local: "src/assets/cdn/icons/home.png",
      key: "assets/cdn/icons/home.png",
      url: "https://cdn.example.com/p/assets/cdn/icons/home.png",
    });
  });

  it("server mode 不产出（dev 语义）", async () => {
    const entries = await normalizeCopyEntries(
      [{ source: "assets/cdn", mode: "server" }],
      cwd,
      "src",
      "dist",
    );
    await writeCdnManifest(entries, cwd, "dist");
    // server 是 dev 语义，prod manifest 中不应出现
    expect(existsSync(join(cwd, "cdn-manifest.json"))).toBe(false);
  });

  it("无外置 entry 时不产出文件", async () => {
    const entries = await normalizeCopyEntries(["assets/tabbar"], cwd, "src", "dist");
    await writeCdnManifest(entries, cwd, "dist");
    expect(existsSync(join(cwd, "cdn-manifest.json"))).toBe(false);
  });
});
