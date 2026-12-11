import { closeSync, mkdirSync, openSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { CAC } from "cac";

import { initWeappDevContext } from "@/config/mergedConfig";
import { resolve } from "@/utils/fs/resolve";

const entry = `// 云函数入口文件
import cloud from "wx-server-sdk";

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV as unknown as string }); // 使用当前云环境

// 云函数入口函数
export const main = async (event: unknown, _context: unknown) => {
  const wxContext = cloud.getWXContext();

  return {
    event,
    openid: wxContext.OPENID,
    appid: wxContext.APPID,
    unionid: wxContext.UNIONID,
  };
};
`;

export function registerCloudCommand(cli: CAC) {
  cli
    .command("cloud <action> <name>", "initialize a cloud function with cloud init <name>")
    .action(async (action: string, name: string) => {
      if (action !== "init") {
        throw new Error("用法：weapp-dev cloud init <name>");
      }
      await initCloudFunction(name);
    });
}

async function initCloudFunction(name: string) {
  if (
    name.length > 214 ||
    !/^[a-z0-9-][a-z0-9._-]*$/i.test(name) ||
    name.endsWith(".") ||
    /^(?:node_modules|favicon\.ico)$/i.test(name) ||
    /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)
  ) {
    throw new Error(`无效的云函数名称：${name}`);
  }

  const { config } = await initWeappDevContext();
  if (!config.cloudfunctionRoot) {
    console.warn(
      "已跳过云函数初始化：cloudfunctionRoot 未配置或校验失败。" +
        '请在 project.config.json 中设置 "cloudfunctionRoot": "cloudfunction/"，' +
        '或在 vite.config.ts 的 weapp 中设置 cloudfunctionRoot: "cloudfunction/"。' +
        "云函数目录应与 srcRoot 同级。如果两处都配置，路径必须一致。",
    );
    return;
  }

  const root = resolve(config.cloudfunctionRoot);
  const directory = join(root, name);
  const packageJson = {
    name,
    version: "1.0.0",
    description: "",
    main: "index.js",
    scripts: { test: 'echo "Error: no test specified" && exit 1' },
    author: "",
    license: "ISC",
    dependencies: { "wx-server-sdk": "~2.4.0" },
  };
  const configJson = { permissions: { openapi: ["wxacode.get"] } };

  mkdirSync(root, { recursive: true });
  try {
    mkdirSync(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`云函数目录已存在：${directory}`);
    }
    throw error;
  }

  const createdFiles: string[] = [];
  try {
    for (const [filename, contents] of [
      ["index.ts", entry],
      ["package.json", JSON.stringify(packageJson, null, 2) + "\n"],
      ["config.json", JSON.stringify(configJson, null, 2) + "\n"],
    ]) {
      const file = join(directory, filename);
      const fd = openSync(file, "wx");
      createdFiles.push(file);
      try {
        writeFileSync(fd, contents);
      } finally {
        closeSync(fd);
      }
    }
  } catch (error) {
    for (const file of createdFiles) unlinkSync(file);
    rmdirSync(directory);
    throw error;
  }

  console.log(`已创建云函数：${directory}`);
}
