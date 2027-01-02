import { createEntryIndex } from './generated/encyclopedia/browser.ts'
import { encyclopediaData } from './generated/encyclopedia-data.ts'
import type { Entry } from './generated/encyclopedia/types.ts'

export * from './generated/encyclopedia/browser.ts'
export { encyclopediaData } from './generated/encyclopedia-data.ts'

export const entries: readonly Entry[] = encyclopediaData.entries
export const entryIndex: ReadonlyMap<string, Entry> = createEntryIndex(entries)

export function getEntry(idOrAssetRef: string): Entry | undefined {
  return entryIndex.get(idOrAssetRef)
}
