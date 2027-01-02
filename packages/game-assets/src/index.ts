import { createCatalog } from './core.ts'
import { rawRecordsByKind } from './records.ts'

// Node 维护/自检入口读源码；浏览器与发布包由 packages/reference 构建生成。
export * from './core.ts'
export { rawRecordsByKind } from './records.ts'

const catalog = createCatalog(rawRecordsByKind)

export const allAssets = catalog.allAssets
export const getAsset = catalog.getAsset
export const getAssetByGameId = catalog.getAssetByGameId
export const getAssetByIdentifier = catalog.getAssetByIdentifier
export const getRole = catalog.getRole
export const getJob = catalog.getJob
export const getBuff = catalog.getBuff
export const getAction = catalog.getAction
export const getEntity = catalog.getEntity
export const getIndicator = catalog.getIndicator
export const listAssets = catalog.listAssets
export const listAllAssets = catalog.listAllAssets
