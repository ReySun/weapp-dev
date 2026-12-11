import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { WeappPageComponentJson } from "@weapp-dev/miniprogram-json-schema";
import { globSync } from "tinyglobby";

import { getDevServerUrlOrUndefined, replaceAssetPaths } from "@/compiler/replace";
import { compileAppWxss } from "@/compiler/wxss/compileWxss";
import { isIncludeAllClassList } from "@/compiler/wxss/globalClassCache";
import { WeappDevContext } from "@/config/mergedConfig";
import type { WeappTwContext } from "@/types/weapp-tw";
import { ensureFile } from "@/utils/fs/ensureFile";
import { fsStat } from "@/utils/fs/fs";
import { resolveDistPath } from "@/utils/fs/resolveDistPath";
import { formatLogPath, wxmlLogger } from "@/utils/logger";
import { replaceFileExt } from "@/utils/string/replaceFileExt";
import { getWeappFileFinalExtensions } from "@/weapp/platform";
import { getAllWxmlGlobPattern } from "@/weapp/wxml";

import { copySrcFileToDist } from "../copy/copySrcFileToDist";
import { isWxmlFileChanged, wxmlFileChangedInfo, setWxmlCache } from "./cache";
import { getComponentRegistry } from "./componentRegistry";
import { normalizeCopyEntries } from "../copy/pathRewrite";

/**
 * 转换所有 WXML 文件
 * @param isProd 是否为生产构建
 */
export async function transformAllWxmlFiles(isProd: boolean = false) {
  const wxml = globSync(await getAllWxmlGlobPattern(), {
    absolute: true,
  });

  if (!wxml.length) {
    return;
  }

  await transformWxmlFile({ wxmlList: wxml, isProd });
}

// 这个ctx只负责转换wxml的class
let wxmlCtx: WeappTwContext | null = null;

export interface TransformWxmlFileOptions {
  wxmlList: string | string[];
  isIncremental?: boolean;
  /**
   * json变更，则从wxml获取未注册的组件自动为其注册
   */
  isJsonChanged?: boolean;
  isProd?: boolean;
}

/**
 * 转换 WXML 文件
 */
export async function transformWxmlFile(options: TransformWxmlFileOptions) {
  const {
    wxmlList: _wxmlList,
    isIncremental = false,
    isJsonChanged = false,
    isProd = false,
  } = options;

  const wxmlExt = (await getWeappFileFinalExtensions()).wxml;
  const singleFile = typeof _wxmlList === "string";
  const wxmlList = singleFile
    ? [!isJsonChanged ? _wxmlList : replaceFileExt(_wxmlList, wxmlExt)]
    : _wxmlList;

  const { weappTwConfig } = WeappDevContext.config;

  if (!wxmlList || !wxmlList.length) {
    return false;
  }

  // 替换资源路径（copy[].mode 非 local 的条目）
  const copyEntries = await normalizeCopyEntries(
    WeappDevContext.config.copy,
    WeappDevContext.config.cwd,
    WeappDevContext.config.srcRoot,
    WeappDevContext.config.outDir,
  );

  if (weappTwConfig.enable && !wxmlCtx) {
    const { createContext } = await import("weapp-tailwindcss/core");
    wxmlCtx = createContext({
      ...weappTwConfig,
      // 不需要cssEntries。加上cssEntries会导致wxml转换巨慢，影响开发体验。
      // 这个ctx只负责转换wxml
      cssEntries: [],
    });
  }

  let updated = false;
  for (const wxmlFile of wxmlList) {
    try {
      let content: string;
      try {
        content = readFileSync(wxmlFile, "utf-8");
      } catch (error) {
        if (isJsonChanged && singleFile && (error as NodeJS.ErrnoException).code === "ENOENT") {
          await copySrcFileToDist(_wxmlList);
          updated = true;
          continue;
        }
        throw error;
      }

      const distPath = resolveDistPath(wxmlFile);
      // 文件移走后再移回时，内容缓存可能还在，但产物已经被清理。
      if (!isJsonChanged && !isWxmlFileChanged(wxmlFile, content) && existsSync(distPath)) {
        continue;
      }

      const { isClassChanged, classes, detectedComponents } = wxmlFileChangedInfo(
        wxmlFile,
        content,
      );

      // 更新json文件
      await copyOrReplaceJson({ wxmlFile, detectedComponents, isJsonChanged });

      // json变更的时候，wxml不需要更新
      if (isJsonChanged) {
        updated = true;
        continue;
      }

      // 新增的 class 不在 app.wxss 中时，触发应用样式编译。
      if (isIncremental && isClassChanged && !isIncludeAllClassList([...classes])) {
        void compileAppWxss(wxmlFile);
      }

      // 转义 WXML tw class
      let transformed = content;
      if (weappTwConfig.enable && wxmlCtx) {
        transformed = await wxmlCtx!.transformWxml(content, {
          inlineWxs: weappTwConfig.inlineWxs,
          disabledDefaultTemplateHandler: weappTwConfig.disabledDefaultTemplateHandler,
        });
      }

      // 替换资源路径（copy[].mode 非 local 的条目）
      if (copyEntries.length) {
        transformed = replaceAssetPaths({
          content: transformed,
          fileType: "wxml",
          entries: copyEntries,
          serverUrl: getDevServerUrlOrUndefined(),
        });
      }

      // 创建目录
      const distDir = dirname(distPath);
      if (!existsSync(distDir)) {
        mkdirSync(distDir, { recursive: true });
      }

      // 写入文件
      writeFileSync(distPath, transformed);

      // 写入成功之后再设置缓存
      setWxmlCache(wxmlFile, content);

      updated = true;
    } catch (error) {
      if (isIncremental) throw error;
      wxmlLogger.error(`编译失败 ${formatLogPath(wxmlFile, WeappDevContext.config.cwd)}`, error);
    }
  }
  return updated;
}

/**
 * 更新json文件
 *
 * 1. 如果wxml有可识别的三方组件，但是json未引入，则自动引入
 * 2. 否则，复制该json文件
 */
async function copyOrReplaceJson({
  wxmlFile,
  detectedComponents,
  isJsonChanged,
}: {
  wxmlFile: string;
  detectedComponents: string[];
  isJsonChanged: boolean;
}) {
  // const wxmlExt = (await getWeappFileFinalExtensions()).wxml;
  // 更新同名 wxml 的 dist json文件
  const srcJsonPath = replaceFileExt(wxmlFile, "json");

  const jsonStats = await fsStat(srcJsonPath);

  if (jsonStats) {
    const jsonContent = readFileSync(srcJsonPath, "utf-8");
    let json: WeappPageComponentJson = {};
    try {
      json = JSON.parse(jsonContent);
    } catch (e) {
      if (isJsonChanged) throw e;
      console.log(e);
    }
    if (!json.usingComponents) {
      json.usingComponents = {};
    }

    const registry = getComponentRegistry();
    let hasNewComponents = false;

    detectedComponents.forEach((tag) => {
      // 已注册的组件跳过（用户手动注册优先）
      if (json.usingComponents![tag]) {
        return;
      }

      // 通过 registry 解析组件路径
      const path = registry.resolve(tag);
      if (path) {
        json.usingComponents![tag] = path;
        hasNewComponents = true;
      }
    });

    if (hasNewComponents) {
      ensureFile(resolveDistPath(srcJsonPath), JSON.stringify(json, null, 2), { overwrite: true });
    } else {
      await copySrcFileToDist(srcJsonPath);
    }
  }
}
