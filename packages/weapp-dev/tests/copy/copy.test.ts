import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { resolveCopyEntry } from "@/compiler/copy/copy";

describe("resolveCopyEntry", () => {
  const cwd = resolve("proj");

  it("flatten=false 保留 srcRoot 下的目录结构", () => {
    expect(
      resolveCopyEntry({ from: "src/assets/cdn/images/logo.png", to: "dist", flatten: false }, cwd),
    ).toEqual({
      from: join(cwd, "src/assets/cdn/images/logo.png"),
      to: join(cwd, "dist/assets/cdn/images/logo.png"),
    });
  });

  it("flatten=true 只保留文件名", () => {
    expect(
      resolveCopyEntry(
        { from: "src/assets/cdn/images/logo.png", to: "dist/assets/cdn", flatten: true },
        cwd,
      ),
    ).toEqual({
      from: join(cwd, "src/assets/cdn/images/logo.png"),
      to: join(cwd, "dist/assets/cdn/logo.png"),
    });
  });
});
