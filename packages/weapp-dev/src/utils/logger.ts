import { relative, resolve } from "node:path";

import { createConsola } from "consola";

const consola = createConsola({ formatOptions: { columns: 0, date: false } });

export function formatLogPath(file: string, cwd = process.cwd()) {
  return (relative(cwd, resolve(cwd, file)) || ".").replaceAll("\\", "/");
}

type LogScope = string;

function createLogger(scope?: LogScope) {
  const prefix = scope ? `[${scope}] ` : "";

  return {
    info(msg: string) {
      consola.info(`${prefix}${msg}`);
    },

    success(msg: string) {
      consola.success(`${prefix}${msg}`);
    },

    error(msg: string, err?: unknown) {
      if (err === undefined) {
        consola.error(`${prefix}${msg}`);
      } else {
        consola.error(`${prefix}${msg}\n`, err);
      }
    },

    warn(msg: string) {
      consola.warn(`${prefix}${msg}`);
    },
  };
}

export const wxssLogger = createLogger("WXSS");
export const wxmlLogger = createLogger("WXML");
export const jsonLogger = createLogger("JSON");
export const tsLogger = createLogger("TS");
export const cloudLogger = createLogger("CLOUD");
export const copyLogger = createLogger("COPY");
export const watchLogger = createLogger();
export const npmLogger = createLogger("NPM");
