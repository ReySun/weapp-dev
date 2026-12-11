import { readFile, stat, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, normalize } from "node:path";

import { getCloudFunctionEntries } from "@/weapp/cloudFunction";

const generatedOutputs = new Map<string, { file: string; content: Buffer }>();
let pendingBuild: Promise<unknown> = Promise.resolve();
let cloudDependencies = new Set<string>();
const dependencyListeners = new Set<(files: ReadonlySet<string>) => void>();

export function onCloudDependenciesChanged(listener: (files: ReadonlySet<string>) => void) {
  listener(cloudDependencies);
  dependencyListeners.add(listener);
  return () => dependencyListeners.delete(listener);
}

export function compileCloudFunctions(deletedFiles: readonly string[] = []): Promise<boolean> {
  const build = pendingBuild.then(() => buildCloudFunctions(deletedFiles));
  pendingBuild = build.catch(() => {});
  return build;
}

async function buildCloudFunctions(deletedFiles: readonly string[]): Promise<boolean> {
  for (const input of deletedFiles) {
    const output = generatedOutputs.get(input);
    if (!output || (await fileExists(input))) continue;

    // 只清理本进程生成且内容未被替换的入口产物。
    try {
      if ((await readFile(output.file)).equals(output.content)) await unlink(output.file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    generatedOutputs.delete(input);
  }

  const entries = getCloudFunctionEntries();
  const dependencies = new Set<string>();
  const outputs = new Set(entries.map(({ outputFile }) => outputFile));

  for (const { packageDir, inputFile, outputFile, format } of entries) {
    const { build } = await import("tsdown");
    await build({
      cwd: packageDir,
      config: false,
      entry: [inputFile],
      outDir: dirname(outputFile),
      format,
      platform: "node",
      clean: false,
      dts: false,
      logLevel: "error",
      report: false,
      plugins: [
        {
          name: "weapp-dev-cloud-dependencies",
          moduleParsed({ id }) {
            if (!isAbsolute(id)) return;
            const file = normalize(id);
            if (!outputs.has(file)) dependencies.add(file);
          },
        },
      ],
      outputOptions: {
        entryFileNames: () => basename(outputFile),
        codeSplitting: false,
      },
    });
    generatedOutputs.set(inputFile, { file: outputFile, content: await readFile(outputFile) });
  }
  cloudDependencies = dependencies;
  for (const listener of dependencyListeners) listener(dependencies);
  return entries.length > 0;
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}
