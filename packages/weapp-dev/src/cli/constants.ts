export enum BuildTaskTypeEnum {
  npm = "npm",
  wxss = "wxss",
  wxml = "wxml",
  copy = "copy",
  ts = "ts",
  cloud = "cloud",
}

export interface BuildOptions {
  empty?: boolean;
}
