import { createKindCatalog } from '../generated/game-assets/core.ts'
import { rawRecords } from '../generated/catalog-buff.ts'

const catalog = createKindCatalog('buff', rawRecords)

export const kind = catalog.kind
export { rawRecords }
export const allAssets = catalog.allAssets
export const assets = catalog.assets
export const listAssets = catalog.listAssets
export const getAsset = catalog.getAsset
export const getAssetByGameId = catalog.getAssetByGameId
export const getBuff = catalog.getAsset
