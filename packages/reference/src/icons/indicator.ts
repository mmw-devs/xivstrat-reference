import { resolveAssetIconUrls, resolveIconUrl } from '../generated/game-assets/url.ts'
import type { Asset } from '../generated/game-assets/types.ts'
import { iconUrls } from '../generated/icons-indicator.ts'

export { iconUrls }
export type { IconUrlMap } from '../generated/game-assets/url.ts'

export function getIconUrl(iconPath: string): string | undefined {
  return resolveIconUrl(iconPath, iconUrls)
}

export function getAssetIconUrls(asset: Pick<Asset, 'icons'>): readonly string[] | undefined {
  return resolveAssetIconUrls(asset, iconUrls)
}
