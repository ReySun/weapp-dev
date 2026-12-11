import fs from "node:fs";
import { dirname } from "node:path";

/** 默认只在文件缺失时写入内容，生成产物可通过 overwrite 更新已有文件。 */
export function ensureFile(filePath: string, content = "", { overwrite = false } = {}) {
  // 递归创建缺失的父目录。目录已存在时直接成功，路径中有普通文件时会抛错。
  fs.mkdirSync(dirname(filePath), { recursive: true });

  try {
    // w 会创建文件或截断并覆盖已有文件。wx 仅在目标不存在时创建，
    // 将存在性检查和创建交给同一次打开操作，避免并发写入时误覆盖。
    fs.writeFileSync(filePath, content, { encoding: "utf-8", flag: overwrite ? "w" : "wx" });
  } catch (error) {
    // 已有普通文件表示目标已就绪。目录占用目标路径等情况仍向调用方报错。
    if (
      !overwrite &&
      (error as NodeJS.ErrnoException).code === "EEXIST" &&
      fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()
    ) {
      return;
    }
    throw error;
  }
}
