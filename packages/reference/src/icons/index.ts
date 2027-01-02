import { resolveAssetIconUrls, resolveIconUrl } from '../generated/game-assets/url.ts'
import type { IconUrlMap } from '../generated/game-assets/url.ts'
import type { Asset } from '../generated/game-assets/types.ts'
import { iconUrls as roleIconUrls } from '../generated/icons-role.ts'
import { iconUrls as jobIconUrls } from '../generated/icons-job.ts'
import { iconUrls as buffIconUrls } from '../generated/icons-buff.ts'
import { iconUrls as actionIconUrls } from '../generated/icons-action.ts'
import { iconUrls as entityIconUrls } from '../generated/icons-entity.ts'
import { iconUrls as indicatorIconUrls } from '../generated/icons-indicator.ts'

export const iconUrls: IconUrlMap = Object.freeze({
  ...roleIconUrls,
  ...jobIconUrls,
  ...buffIconUrls,
  ...actionIconUrls,
  ...entityIconUrls,
  ...indicatorIconUrls,
})

export type { IconUrlMap } from '../generated/game-assets/url.ts'

export function getIconUrl(iconPath: string): string | undefined {
  return resolveIconUrl(iconPath, iconUrls)
}

export function getAssetIconUrls(asset: Pick<Asset, 'icons'>): readonly string[] | undefined {
  return resolveAssetIconUrls(asset, iconUrls)
}
