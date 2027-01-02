import { createCatalog } from '../generated/game-assets/core.ts'
import type { AssetKind, AssetRecord } from '../generated/game-assets/types.ts'
import { rawRecords as roleRecords } from '../generated/catalog-role.ts'
import { rawRecords as jobRecords } from '../generated/catalog-job.ts'
import { rawRecords as buffRecords } from '../generated/catalog-buff.ts'
import { rawRecords as actionRecords } from '../generated/catalog-action.ts'
import { rawRecords as entityRecords } from '../generated/catalog-entity.ts'
import { rawRecords as indicatorRecords } from '../generated/catalog-indicator.ts'

export const rawRecordsByKind: Readonly<Record<AssetKind, readonly AssetRecord[]>> = Object.freeze({
  role: roleRecords,
  job: jobRecords,
  buff: buffRecords,
  action: actionRecords,
  entity: entityRecords,
  indicator: indicatorRecords,
})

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
