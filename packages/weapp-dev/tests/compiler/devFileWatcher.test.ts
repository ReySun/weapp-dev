import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, normalize } from "node:path";

import { createServer } from "vite";
import { expect, test, vi } from "vitest";

import * as tsCompiler from "@/compiler/typescript/compileTs";
import { vitePluginDevFileWatcher } from "@/compiler/vite/vitePluginDevFileWatcher";
import { resetComponentRegistry } from "@/compiler/wxml/componentRegistry";
import { transformWxmlFile } from "@/compiler/wxml/transformWxml";
import { compileWxss } from "@/compiler/wxss/compileWxss";
import { WeappDevContext } from "@/config/mergedConfig";

vi.mock("@/compiler/typescript/compileTs", () => ({
  compileAllTs: vi.fn().mockResolvedValue(true),
  compileTs: vi.fn(),
}));

vi.mock("@/compiler/wxss/compileWxss", () => ({
  compileWxss: vi.fn().mockResolvedValue(undefined),
  compileAppWxss: vi.fn().mockResolvedValue(undefined),
}));

test("compiles added and changed TS files when Vite is already watching", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "weapp-ts-watch-"));
  const src = join(cwd, "src");
  const app = join(src, "app.ts");
  const added = join(src, "new.ts");
  const originalConfig = WeappDevContext.config;
  const compile = vi.mocked(tsCompiler.compileAllTs);
  let server: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    await mkdir(src);
    await writeFile(app, "export const value = 1;");
    WeappDevContext.config = {
      ...originalConfig,
      cwd,
      srcRoot: "src",
      outDir: "dist",
      enableCloudCompile: false,
    };
    const plugin = vitePluginDevFileWatcher();
    const configure = plugin.configureServer;
    if (typeof configure !== "function") throw new Error("Expected a configureServer hook");

    server = await createServer({
      root: cwd,
      configFile: false,
      server: { hmr: false, ws: false, middlewareMode: true },
      plugins: [
        {
          ...plugin,
          async configureServer(server) {
            // 模拟前置插件等待文件扫描完成后才执行本插件的 hook。
            await once(server.watcher, "ready", { signal: AbortSignal.timeout(3000) });
            await configure.call(this, server);
          },
        },
      ],
    });

    server.watcher.emit("change", app);
    await vi.waitFor(() => expect(compile).toHaveBeenCalledWith(false, []), { timeout: 3000 });
    compile.mockClear();

    server.watcher.emit("add", added);
    await vi.waitFor(() => expect(compile).toHaveBeenCalledWith(false, [added]), { timeout: 3000 });
    compile.mockClear();

    const moved = join(src, "moved.ts");
    const addedOutput = join(cwd, "dist", "new.js");
    const movedOutput = join(cwd, "dist", "moved.js");
    await mkdir(join(cwd, "dist"));
    await writeFile(addedOutput, "compiled");
    server.watcher.emit("unlink", added);
    server.watcher.emit("add", moved);
    await vi.waitFor(async () => {
      expect(compile).toHaveBeenLastCalledWith(false, [moved]);
      await expect(readFile(addedOutput)).rejects.toMatchObject({ code: "ENOENT" });
    });
    compile.mockClear();

    await writeFile(movedOutput, "compiled");
    server.watcher.emit("unlink", moved);
    await vi.waitFor(async () => {
      expect(compile).toHaveBeenLastCalledWith(false, []);
      await expect(readFile(movedOutput)).rejects.toMatchObject({ code: "ENOENT" });
    });
  } finally {
    await server?.close();
    compile.mockClear();
    WeappDevContext.config = originalConfig;
    await rm(cwd, { recursive: true, force: true });
  }
}, 10000);

test("compiles a WXML file when it is moved away and back unchanged", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "weapp-wxml-move-"));
  const src = join(cwd, "src");
  const original = join(src, "original.wxml");
  const moved = join(src, "nested", "moved.wxml");
  const originalOutput = join(cwd, "dist", "original.wxml");
  const movedOutput = join(cwd, "dist", "nested", "moved.wxml");
  const content = "<view>moved</view>";
  const originalConfig = WeappDevContext.config;
  let server: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    await mkdir(join(src, "nested"), { recursive: true });
    await writeFile(original, content);
    WeappDevContext.config = {
      ...originalConfig,
      cwd,
      srcRoot: "src",
      outDir: "dist",
      weappTwConfig: { ...originalConfig.weappTwConfig, enable: false },
      enableCloudCompile: false,
    };
    await transformWxmlFile({ wxmlList: original });
    expect(await readFile(originalOutput, "utf8")).toBe(content);

    server = await createServer({
      root: cwd,
      configFile: false,
      server: { hmr: false, ws: false, middlewareMode: true },
      plugins: [vitePluginDevFileWatcher()],
    });
    await vi.waitFor(() => expect(server?.watcher.getWatched()[src]).toContain("original.wxml"));
    await rename(original, moved);
    await vi.waitFor(
      async () => {
        expect(await readFile(movedOutput, "utf8")).toBe(content);
        await expect(readFile(originalOutput)).rejects.toMatchObject({ code: "ENOENT" });
      },
      { timeout: 3000 },
    );

    await rename(moved, original);
    await vi.waitFor(
      async () => {
        expect(await readFile(originalOutput, "utf8")).toBe(content);
        await expect(readFile(movedOutput)).rejects.toMatchObject({ code: "ENOENT" });
      },
      { timeout: 3000 },
    );

    const updated = "<view>updated</view>";
    await writeFile(original, updated);
    await vi.waitFor(async () => expect(await readFile(originalOutput, "utf8")).toBe(updated));
    await rm(original);
    await vi.waitFor(async () =>
      expect(readFile(originalOutput)).rejects.toMatchObject({ code: "ENOENT" }),
    );
  } finally {
    await server?.close();
    WeappDevContext.config = originalConfig;
    await rm(cwd, { recursive: true, force: true });
  }
}, 10000);

test.each(["less", "scss"])(
  "routes changed and moved %s files to the style compiler and cleans deleted output",
  async (ext) => {
    const cwd = await mkdtemp(join(tmpdir(), "weapp-style-watch-"));
    const source = join(cwd, "src", `original.${ext}`);
    const moved = join(cwd, "src", `moved.${ext}`);
    const originalOutput = join(cwd, "dist", "original.wxss");
    const movedOutput = join(cwd, "dist", "moved.wxss");
    const originalConfig = WeappDevContext.config;
    const compile = vi.mocked(compileWxss);
    let server: Awaited<ReturnType<typeof createServer>> | undefined;

    try {
      await mkdir(join(cwd, "src"));
      await mkdir(join(cwd, "dist"));
      await writeFile(source, ".page { color: red; }");
      await writeFile(originalOutput, ".page { color: red; }");
      WeappDevContext.config = {
        ...originalConfig,
        cwd,
        srcRoot: "src",
        outDir: "dist",
        enableCloudCompile: false,
      };
      server = await createServer({
        root: cwd,
        configFile: false,
        server: { hmr: false, ws: false, middlewareMode: true },
        plugins: [vitePluginDevFileWatcher()],
      });
      await vi.waitFor(() =>
        expect(server?.watcher.getWatched()[join(cwd, "src")]).toContain(`original.${ext}`),
      );

      await writeFile(source, ".page { color: blue; }");
      await vi.waitFor(() =>
        expect(compile.mock.calls.map(([file]) => normalize(file))).toContain(source),
      );
      compile.mockClear();

      await rename(source, moved);
      await vi.waitFor(async () => {
        expect(compile.mock.calls.map(([file]) => normalize(file))).toContain(moved);
        await expect(readFile(originalOutput)).rejects.toMatchObject({ code: "ENOENT" });
      });

      await writeFile(movedOutput, ".page { color: blue; }");
      await rm(moved);
      await vi.waitFor(async () =>
        expect(readFile(movedOutput)).rejects.toMatchObject({ code: "ENOENT" }),
      );
    } finally {
      await server?.close();
      compile.mockClear();
      WeappDevContext.config = originalConfig;
      await rm(cwd, { recursive: true, force: true });
    }
  },
  10000,
);

test("refreshes component registrations on WXML and JSON changes and syncs moved JSON", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "weapp-component-watch-"));
  const src = join(cwd, "src");
  const page = join(src, "pages", "index");
  const json = `${page}.json`;
  const wxml = `${page}.wxml`;
  const moved = join(src, "pages", "moved.json");
  const jsonOutput = join(cwd, "dist", "pages", "index.json");
  const movedOutput = join(cwd, "dist", "pages", "moved.json");
  const component = join(src, "components", "my-card");
  const originalConfig = WeappDevContext.config;
  let server: Awaited<ReturnType<typeof createServer>> | undefined;

  try {
    await mkdir(join(src, "pages"), { recursive: true });
    await mkdir(component, { recursive: true });
    await writeFile(join(component, "index.ts"), "Component({});");
    await writeFile(join(component, "index.json"), '{"component":true}');
    const originalJson = { navigationBarTitleText: "Original", usingComponents: {} };
    await writeFile(json, JSON.stringify(originalJson));
    await writeFile(wxml, "<view />");
    WeappDevContext.config = {
      ...originalConfig,
      cwd,
      srcRoot: src,
      outDir: "dist",
      components: "auto",
      enableCloudCompile: false,
      weappTwConfig: { ...originalConfig.weappTwConfig, enable: false },
    };
    resetComponentRegistry();
    await transformWxmlFile({ wxmlList: wxml });

    server = await createServer({
      root: cwd,
      configFile: false,
      server: { hmr: false, ws: false, middlewareMode: true },
      plugins: [vitePluginDevFileWatcher()],
    });
    await vi.waitFor(() =>
      expect(server?.watcher.getWatched()[join(src, "pages")]).toContain("index.json"),
    );

    const readJson = async (file: string): Promise<unknown> =>
      JSON.parse(await readFile(file, "utf8"));
    const registered = {
      "my-card": "/components/my-card/index",
      "van-button": "@vant/weapp/button/index",
    };
    await writeFile(wxml, "<view><my-card /><van-button /><unknown-widget /></view>");
    await vi.waitFor(async () => {
      expect(await readJson(jsonOutput)).toEqual({ ...originalJson, usingComponents: registered });
    });
    expect(await readJson(json)).toEqual(originalJson);

    const customJson = {
      navigationBarTitleText: "Updated",
      usingComponents: { "my-card": "/custom/card", "manual-tag": "/custom/manual" },
    };
    await writeFile(json, JSON.stringify(customJson));
    await vi.waitFor(async () => {
      expect(await readJson(jsonOutput)).toEqual({
        ...customJson,
        usingComponents: { ...registered, ...customJson.usingComponents },
      });
    });
    expect(await readJson(json)).toEqual(customJson);

    await writeFile(wxml, "<view><my-card /></view>");
    await vi.waitFor(async () => expect(await readJson(jsonOutput)).toEqual(customJson));

    await rename(json, moved);
    await vi.waitFor(async () => {
      expect(await readJson(movedOutput)).toEqual(customJson);
      await expect(readFile(jsonOutput)).rejects.toMatchObject({ code: "ENOENT" });
    });

    await rm(moved);
    await vi.waitFor(async () =>
      expect(readFile(movedOutput)).rejects.toMatchObject({ code: "ENOENT" }),
    );
  } finally {
    await server?.close();
    resetComponentRegistry();
    WeappDevContext.config = originalConfig;
    await rm(cwd, { recursive: true, force: true });
  }
}, 10000);
