import type { Asset } from './types.ts'

/** 图标物理相对路径到浏览器可用 URL 的映射表。 */
export type IconUrlMap = Readonly<Record<string, string>>

const ABSOLUTE_SCHEME_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:/u
const ABSOLUTE_URL_BASE_PATTERN = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\//u

/**
 * 把素材记录里的相对路径拼成可访问的图片地址。
 * - 已经写成带协议完整 URL 的素材会原样返回；
 * - baseUrl 是完整 URL（如 `https://example.com/icons`）时用 `new URL` 规范化拼接；
 * - baseUrl 是根相对或相对路径前缀（如 `/icons`、`../../icons`）时按路径前缀拼接。
 */
export function resolveAssetUrl(src: string, baseUrl: string): string {
  if (ABSOLUTE_SCHEME_PATTERN.test(src)) return src
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  if (ABSOLUTE_URL_BASE_PATTERN.test(normalizedBase)) {
    return new URL(src, normalizedBase).href
  }
  return `${normalizedBase}${src.replace(/^\/+/u, '')}`
}

/**
 * 从静态图标映射表中按物理路径查找可用 URL。
 * 找不到或键为空时明确返回 undefined，绝不回退拼装线上图床地址。
 */
export function resolveIconUrl(iconPath: string, iconMap: IconUrlMap): string | undefined {
  if (iconPath === '') return undefined
  if (!Object.prototype.hasOwnProperty.call(iconMap, iconPath)) return undefined
  return iconMap[iconPath]
}

/**
 * 解析一条素材记录全部图标的 URL（支持组合双图标）。
 * 只要任意一张图标不在映射表中，就返回 undefined。
 */
export function resolveAssetIconUrls(
  asset: Pick<Asset, 'icons'>,
  iconMap: IconUrlMap,
): readonly string[] | undefined {
  const urls: string[] = []
  for (const iconPath of asset.icons) {
    const url = resolveIconUrl(iconPath, iconMap)
    if (url === undefined) return undefined
    urls.push(url)
  }
  return Object.freeze(urls)
}
