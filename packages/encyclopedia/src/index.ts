import { assetEntryId } from './helpers.ts'
import type { Entry } from './types.ts'

export { compileEntries, validateEntries } from './compile.ts'
export { assetEntryId, paragraph, ref, text } from './helpers.ts'
export { authoredEntries } from './entries.ts'
export { resolveBody, resolveParagraph, resolveRefNode } from './resolve.ts'
export type { ResolvedInlineNode } from './resolve.ts'
export type {
  AssetRef,
  CompileInput,
  CompileResult,
  CompiledEncyclopediaData,
  Entry,
  EntryDraft,
  EntryIssue,
  EntryIssueCode,
  EntryIssueSeverity,
  EntryOrigin,
  InlineNode,
  Paragraph,
  RefNode,
  TextNode,
} from './types.ts'

/**
 * 把词条列表按标识及所有关联素材 ID 建成查询表。
 * 主 id 优先；同一条词条关联的多个素材（`entry.assets`）会映射到同一条词条。
 */
export function createEntryIndex(entries: readonly Entry[]): ReadonlyMap<string, Entry> {
  const index = new Map<string, Entry>()
  for (const entry of entries) index.set(entry.id, entry)
  for (const entry of entries) {
    for (const ref of entry.assets) {
      const key = assetEntryId(ref.kind, ref.key)
      if (!index.has(key)) index.set(key, entry)
    }
  }
  return index
}
