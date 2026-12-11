import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { expect, it, vi } from "vitest";

import { createAssetCopyWatcher } from "@/compiler/copy/copyAssets";
import { WeappDevContext } from "@/config/mergedConfig";

it("同步内置和本地资源的增删改，跳过 dev server 和 HTTP 资源", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "asset-copy-watch-"));
  const originalConfig = WeappDevContext.config;
  const cwdMock = vi.spyOn(process, "cwd").mockReturnValue(cwd);

  async function write(file: string, content: string) {
    const target = join(cwd, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }

  try {
    WeappDevContext.config = {
      ...originalConfig,
      cwd,
      srcRoot: "src",
      outDir: "dist",
      copy: [
        "assets/local",
        { source: "assets/server", mode: "server" },
        { source: "assets/http", mode: "https://cdn.example.com" },
      ],
    };
    await write("src/app.json", "{}");
    await write("dist/app.json", "{}");
    await write("src/assets/local/nested/logo.png", "original");
    await write("src/assets/server/logo.png", "server");
    await write("src/assets/http/logo.png", "http");

    const watcher = createAssetCopyWatcher();
    await watcher.ready;

    const added = "assets/local/nested/new.png";
    await write(`src/${added}`, "new");
    expect(await watcher.handle(`src/${added}`, "add")).toBe(true);
    expect(await readFile(join(cwd, "dist", added), "utf8")).toBe("new");

    const changed = "assets/local/nested/logo.png";
    await write(`src/${changed}`, "updated");
    expect(await watcher.handle(`src/${changed}`, "change")).toBe(true);
    expect(await readFile(join(cwd, "dist", changed), "utf8")).toBe("updated");

    for (const file of ["app.json", changed, added]) {
      await rm(join(cwd, "src", file));
      expect(await watcher.handle(`src/${file}`, "unlink")).toBe(true);
      await expect(readFile(join(cwd, "dist", file))).rejects.toMatchObject({ code: "ENOENT" });
    }
    for (const mode of ["server", "http"]) {
      expect(await watcher.handle(`src/assets/${mode}/logo.png`, "change")).toBe(false);
    }
  } finally {
    WeappDevContext.config = originalConfig;
    cwdMock.mockRestore();
    await rm(cwd, { recursive: true, force: true });
  }
});
