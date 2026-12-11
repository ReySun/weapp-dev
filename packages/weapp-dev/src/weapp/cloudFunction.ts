import { readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import { globSync } from "tinyglobby";

import { WeappDevContext } from "@/config/mergedConfig";

interface CloudFunctionEntry {
  packageDir: string;
  inputFile: string;
  outputFile: string;
  format: "esm" | "cjs";
}

export function getCloudFunctionEntries(): CloudFunctionEntry[] {
  const { cwd, cloudfunctionRoot } = WeappDevContext.config;
  if (!cloudfunctionRoot) return [];

  const root = resolve(cwd, cloudfunctionRoot);
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) return [];

  const packageFiles = globSync("*/package.json", {
    cwd: root,
    absolute: true,
    ignore: ["node_modules/**"],
    followSymbolicLinks: false,
  }).sort();
  const entries: CloudFunctionEntry[] = [];

  for (const packageFile of packageFiles) {
    const { main, type } = JSON.parse(readFileSync(packageFile, "utf8"));
    if (typeof main !== "string" || !main.endsWith(".js")) continue;

    const packageDir = dirname(packageFile);
    const outputFile = resolve(packageDir, main);
    const outputPath = relative(packageDir, outputFile);
    if (isAbsolute(main) || isAbsolute(outputPath) || outputPath.startsWith(`..${sep}`)) {
      throw new Error(`${packageFile} 的 main 必须指向云函数目录内的文件：${main}`);
    }

    const inputFile = outputFile.replace(/\.js$/, ".ts");
    if (!statSync(inputFile, { throwIfNoEntry: false })?.isFile()) continue;

    entries.push({
      packageDir,
      inputFile,
      outputFile,
      format: type === "module" ? "esm" : "cjs",
    });
  }

  return entries;
}
