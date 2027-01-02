import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { IconBundleManifest } from '../contract.ts'

export type { IconBundleFile, IconBundleManifest } from '../contract.ts'

/** 包内物理图标根目录（`dist/icons/files`），供 Node 构建脚本拷贝或离线工具直接读取。 */
export const iconsDir = fileURLToPath(new URL('./files', import.meta.url))

/** 包内图标校验清单路径（`dist/icons/manifest.json`）。 */
export const iconManifestPath = fileURLToPath(new URL('./manifest.json', import.meta.url))

/** 读取并解析图标清单（含文件数、总字节与逐文件 SHA-256）。 */
export function readIconManifest(): IconBundleManifest {
  return JSON.parse(fs.readFileSync(iconManifestPath, 'utf8')) as IconBundleManifest
}

/**
 * 解析单个相对图标路径对应的包内本地文件路径。
 * 路径为空、越界（如 `../`）或文件不存在时明确返回 undefined。
 */
export function resolveIconFilePath(iconPath: string): string | undefined {
  if (!iconPath || iconPath.includes('\0')) return undefined
  const root = path.resolve(iconsDir)
  const resolved = path.resolve(root, iconPath)
  if (!resolved.startsWith(`${root}${path.sep}`)) return undefined
  try {
    return fs.statSync(resolved).isFile() ? resolved : undefined
  } catch {
    return undefined
  }
}

/** 读取指定相对图标路径的二进制内容；缺失或越界时返回 undefined。 */
export function readIcon(iconPath: string): Buffer | undefined {
  const filePath = resolveIconFilePath(iconPath)
  return filePath ? fs.readFileSync(filePath) : undefined
}
