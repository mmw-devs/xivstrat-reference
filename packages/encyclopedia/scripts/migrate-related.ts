import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import {
  AUTHORED_ENTRIES_ROOT,
  readAuthoredEntryFiles,
  writeAuthoredEntryFile,
} from '../src/entries.ts'
import type { EntryDraft, Paragraph, RefNode } from '../src/types.ts'

const RELATED_HEADER_PATTERN = /^相关(?:概念|词条)[：:]\s*$/u
const SEPARATOR_PATTERN = /^[\s、，,;；]+$/u

/**
 * 判断一个段落是否为旧版手写的“相关概念：……”或“相关词条：……”独立段落：
 * - 首节点为 text 且匹配 `/^相关(?:概念|词条)[：:]\s*$/u`
 * - 后续节点仅为 ref 或纯分隔符文本（`[\s、，,;；]+`）
 * - 至少包含 1 个 ref 节点
 */
export function isRelatedConceptsParagraph(paragraph: Paragraph): boolean {
  if (!Array.isArray(paragraph) || paragraph.length < 2) return false
  const first = paragraph[0]
  if (!first || first.type !== 'text' || !RELATED_HEADER_PATTERN.test(first.text)) {
    return false
  }
  let refCount = 0
  for (let i = 1; i < paragraph.length; i++) {
    const node = paragraph[i]
    if (!node) return false
    if (node.type === 'ref') {
      if (typeof node.target !== 'string' || node.target.trim() === '') return false
      refCount += 1
      continue
    }
    if (node.type === 'text' && SEPARATOR_PATTERN.test(node.text)) {
      continue
    }
    return false
  }
  return refCount > 0
}

export interface DraftMigrationResult {
  readonly draft: EntryDraft
  readonly changed: boolean
  readonly removedParagraphs: number
  readonly addedRelated: readonly string[]
}

/**
 * 从单个 EntryDraft 中提取符合规则的“相关概念：……”段落，合并写入 `related` 并从 `body` 移除。
 * 正文句子里自然混排的行内 ref 会原样保留。
 */
export function migrateDraftRelated(draft: EntryDraft): DraftMigrationResult {
  if (!Array.isArray(draft.body) || draft.body.length === 0) {
    return { draft, changed: false, removedParagraphs: 0, addedRelated: [] }
  }

  const keptBody: Paragraph[] = []
  const extracted: string[] = []
  let removedParagraphs = 0

  for (const paragraph of draft.body) {
    if (isRelatedConceptsParagraph(paragraph)) {
      removedParagraphs += 1
      for (let i = 1; i < paragraph.length; i++) {
        const node = paragraph[i]
        if (node?.type === 'ref') {
          extracted.push((node as RefNode).target.trim())
        }
      }
    } else {
      keptBody.push(paragraph)
    }
  }

  if (removedParagraphs === 0) {
    return { draft, changed: false, removedParagraphs: 0, addedRelated: [] }
  }

  const existing = Array.isArray(draft.related) ? draft.related.map((id) => id.trim()).filter(Boolean) : []
  const merged = [...existing]
  const seen = new Set(existing)
  const addedRelated: string[] = []
  for (const target of extracted) {
    if (!target || seen.has(target)) continue
    seen.add(target)
    merged.push(target)
    addedRelated.push(target)
  }

  const nextDraft: EntryDraft = {
    ...draft,
    ...(keptBody.length > 0 ? { body: keptBody } : { body: [] }),
    ...(merged.length > 0 ? { related: merged } : {}),
  }
  if (keptBody.length === 0) {
    delete (nextDraft as { body?: readonly Paragraph[] }).body
  }

  return {
    draft: nextDraft,
    changed: true,
    removedParagraphs,
    addedRelated,
  }
}

export interface DirectoryMigrationItem {
  readonly id: string
  readonly relativePath: string
  readonly removedParagraphs: number
  readonly addedRelated: readonly string[]
  readonly related: readonly string[]
}

export interface DirectoryMigrationResult {
  readonly root: string
  readonly scanned: number
  readonly migrated: readonly DirectoryMigrationItem[]
  readonly dryRun: boolean
}

export function migrateEntriesDirectory(
  root: string = AUTHORED_ENTRIES_ROOT,
  options: { dryRun?: boolean } = {},
): DirectoryMigrationResult {
  const dryRun = Boolean(options.dryRun)
  const files = readAuthoredEntryFiles(root)
  const migrated: DirectoryMigrationItem[] = []

  for (const item of files) {
    const result = migrateDraftRelated(item.draft)
    if (!result.changed) continue
    if (!dryRun) {
      writeAuthoredEntryFile(root, item.relativePath, result.draft)
    }
    migrated.push({
      id: item.draft.id,
      relativePath: item.relativePath,
      removedParagraphs: result.removedParagraphs,
      addedRelated: result.addedRelated,
      related: result.draft.related ?? [],
    })
  }

  return { root, scanned: files.length, migrated, dryRun }
}

function parseArgs(argv: readonly string[]): { root: string; dryRun: boolean } {
  let root = AUTHORED_ENTRIES_ROOT
  let dryRun = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--root') {
      const value = argv[++i]
      if (!value) throw new Error('--root 需要指定目录路径')
      root = path.resolve(value)
    } else if (arg === '--help' || arg === '-h') {
      console.log('用法：node --import tsx packages/encyclopedia/scripts/migrate-related.ts [--root <dir>] [--dry-run]')
      process.exit(0)
    } else {
      throw new Error(`未知参数：${arg}`)
    }
  }
  return { root, dryRun }
}

const isCli =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isCli) {
  const { root, dryRun } = parseArgs(process.argv.slice(2))
  const result = migrateEntriesDirectory(root, { dryRun })
  const mode = dryRun ? '（仅预览，未写入）' : ''
  console.log(`扫描 ${result.scanned} 个词条文件，迁移 ${result.migrated.length} 条${mode}`)
  for (const item of result.migrated) {
    console.log(
      `  - ${item.id} (${item.relativePath})：移除 ${item.removedParagraphs} 段 → related: [${item.related.join(', ')}]`,
    )
  }
}
