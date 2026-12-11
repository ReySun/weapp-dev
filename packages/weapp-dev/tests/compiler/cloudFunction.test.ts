import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createServer } from "vite";
import { expect, test, vi } from "vitest";

import { compileCloudFunctions } from "@/compiler/cloud/compileCloudFunctions";
import { vitePluginDevFileWatcher } from "@/compiler/vite/vitePluginDevFileWatcher";
import { WeappDevContext } from "@/config/mergedConfig";

test("writes each cloud function to its main path and keeps the input files", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "weapp-cloud-"));
  const previousConfig = WeappDevContext.config;
  WeappDevContext.config = { ...previousConfig, cwd, cloudfunctionRoot: "cloud" };
  try {
    const entries = [
      { dir: "login", main: "lib/handler.js", type: "commonjs", value: "login" },
      { dir: "profile", main: "handler.js", type: "module", value: "profile" },
    ];
    for (const { dir, main, type, value } of entries) {
      const functionDir = join(cwd, "cloud", dir);
      mkdirSync(join(functionDir, dir === "login" ? "lib" : "."), { recursive: true });
      writeFileSync(join(functionDir, "package.json"), JSON.stringify({ main, type }));
      writeFileSync(
        join(functionDir, main.replace(/\.js$/, ".ts")),
        `export const value = "${value}";`,
      );
    }

    expect(await compileCloudFunctions()).toBe(true);

    for (const { dir, main, type, value } of entries) {
      const functionDir = join(cwd, "cloud", dir);
      expect(readFileSync(join(functionDir, main), "utf8")).toContain(`"${value}"`);
      expect(readFileSync(join(functionDir, main.replace(/\.js$/, ".ts")), "utf8")).toContain(
        value,
      );
      expect(JSON.parse(readFileSync(join(functionDir, "package.json"), "utf8"))).toEqual({
        main,
        type,
      });
    }
  } finally {
    WeappDevContext.config = previousConfig;
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("rebuilds added, changed and deleted cloud entries through the Vite watcher", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "weapp-cloud-watch-"));
  const functionDir = join(cwd, "cloud", "login");
  const input = join(functionDir, "index.ts");
  const output = join(functionDir, "index.js");
  const packageFile = join(functionDir, "package.json");
  const sharedFile = join(cwd, "shared.ts");
  const previousConfig = WeappDevContext.config;
  WeappDevContext.config = { ...previousConfig, cwd, cloudfunctionRoot: "cloud" };
  let server: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    mkdirSync(functionDir, { recursive: true });
    writeFileSync(packageFile, '{"main":"index.js"}');
    writeFileSync(sharedFile, 'export const value = "first";');
    server = await createServer({
      root: join(cwd, "cloud"),
      configFile: false,
      plugins: [vitePluginDevFileWatcher()],
      server: { hmr: false, middlewareMode: true },
    });
    await vi.waitFor(() =>
      expect(server?.watcher.getWatched()[functionDir]).toContain("package.json"),
    );

    writeFileSync(input, 'export { value } from "../../shared";');
    await vi.waitFor(() => expect(readFileSync(output, "utf8")).toContain('"first"'), {
      timeout: 5000,
    });
    await vi.waitFor(() => expect(server?.watcher.getWatched()[cwd]).toContain("shared.ts"));
    writeFileSync(sharedFile, 'export const value = "shared change";');
    await vi.waitFor(() => expect(readFileSync(output, "utf8")).toContain('"shared change"'), {
      timeout: 5000,
    });
    writeFileSync(packageFile, '{"main":"index.js","type":"module"}');
    await vi.waitFor(() => expect(readFileSync(output, "utf8")).toMatch(/export\s*\{/), {
      timeout: 5000,
    });
    writeFileSync(input, 'export const value = "second";');
    await vi.waitFor(() => expect(readFileSync(output, "utf8")).toContain('"second"'), {
      timeout: 5000,
    });
    unlinkSync(input);
    await vi.waitFor(() => expect(existsSync(output)).toBe(false), { timeout: 5000 });
  } finally {
    await server?.close();
    WeappDevContext.config = previousConfig;
    rmSync(cwd, { recursive: true, force: true });
  }
}, 20000);
