import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  isRelatedConceptsParagraph,
  migrateDraftRelated,
  migrateEntriesDirectory,
} from '../scripts/migrate-related.ts'
import type { EntryDraft } from '../src/types.ts'

test('isRelatedConceptsParagraph 精确匹配独立“相关概念：”与“相关词条：”段落', () => {
  assert.equal(
    isRelatedConceptsParagraph([
      { type: 'text', text: '相关概念：' },
      { type: 'ref', target: 'concept:a' },
    ]),
    true,
  )
  assert.equal(
    isRelatedConceptsParagraph([
      { type: 'text', text: '相关词条：' },
      { type: 'ref', target: 'concept:a' },
    ]),
    true,
  )
  assert.equal(
    isRelatedConceptsParagraph([
      { type: 'text', text: '相关概念: ' },
      { type: 'ref', target: 'concept:a' },
      { type: 'text', text: '、' },
      { type: 'ref', target: 'concept:b' },
      { type: 'text', text: '， ' },
      { type: 'ref', target: 'concept:c' },
    ]),
    true,
  )
  // 缺少 ref
  assert.equal(
    isRelatedConceptsParagraph([{ type: 'text', text: '相关概念：' }]),
    false,
  )
  // 正文句子中混排 ref 不应被识别
  assert.equal(
    isRelatedConceptsParagraph([
      { type: 'text', text: '这个效果会降低' },
      { type: 'ref', target: 'concept:damage-taken' },
      { type: 'text', text: '。' },
    ]),
    false,
  )
  // 开头匹配但后面夹带非分隔符文字不应被识别
  assert.equal(
    isRelatedConceptsParagraph([
      { type: 'text', text: '相关概念：' },
      { type: 'ref', target: 'concept:a' },
      { type: 'text', text: '以及更多说明' },
    ]),
    false,
  )
})

test('migrateDraftRelated 合并去重 related 并保留正文行内 ref', () => {
  const draft: EntryDraft = {
    id: 'concept:demo',
    title: '示例',
    related: ['concept:existing', 'concept:a'],
    body: [
      [
        { type: 'text', text: '配合' },
        { type: 'ref', target: 'concept:inline' },
        { type: 'text', text: '使用。' },
      ],
      [
        { type: 'text', text: '相关概念：' },
        { type: 'ref', target: 'concept:a' },
        { type: 'text', text: '、' },
        { type: 'ref', target: 'concept:b' },
        { type: 'text', text: '；' },
        { type: 'ref', target: 'concept:b' },
      ],
    ],
  }
  const result = migrateDraftRelated(draft)
  assert.equal(result.changed, true)
  assert.equal(result.removedParagraphs, 1)
  assert.deepEqual(result.addedRelated, ['concept:b'])
  assert.deepEqual(result.draft.related, ['concept:existing', 'concept:a', 'concept:b'])
  assert.deepEqual(result.draft.body, [
    [
      { type: 'text', text: '配合' },
      { type: 'ref', target: 'concept:inline' },
      { type: 'text', text: '使用。' },
    ],
  ])
})

test('migrateDraftRelated 对没有旧段落的词条不做修改', () => {
  const draft: EntryDraft = {
    id: 'concept:clean',
    title: '干净词条',
    body: [[{ type: 'text', text: '仅说明。' }]],
  }
  const result = migrateDraftRelated(draft)
  assert.equal(result.changed, false)
  assert.equal(result.removedParagraphs, 0)
  assert.deepEqual(result.draft, draft)
})

test('migrateEntriesDirectory 支持 --dry-run 与实际写入', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'encyclopedia-migrate-'))
  try {
    const file = path.join(dir, 'entries/concept/sample.json')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const initial: EntryDraft = {
      id: 'concept:sample',
      title: '样例',
      body: [
        [{ type: 'text', text: '正文说明。' }],
        [
          { type: 'text', text: '相关概念：' },
          { type: 'ref', target: 'concept:other' },
        ],
      ],
    }
    fs.writeFileSync(file, `${JSON.stringify(initial, null, 2)}\n`, 'utf8')

    const dry = migrateEntriesDirectory(dir, { dryRun: true })
    assert.equal(dry.migrated.length, 1)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), initial)

    const applied = migrateEntriesDirectory(dir, { dryRun: false })
    assert.equal(applied.migrated.length, 1)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {
      id: 'concept:sample',
      title: '样例',
      body: [[{ type: 'text', text: '正文说明。' }]],
      related: ['concept:other'],
    })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
