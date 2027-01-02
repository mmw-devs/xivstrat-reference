import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { auditCatalog, rawRecordsByKind } from '../src/audit.ts'
import type { AssetKind, AssetRecord } from '../src/types.ts'

function record(overrides: Partial<AssetRecord> = {}): AssetRecord {
  return {
    key: 'same',
    name: '甲',
    icons: ['role/same.webp'],
    status: 'active',
    iconStatus: 'ok',
    source: { type: 'manual', ref: '测试' },
    ...overrides,
  }
}

test('目录自检：结构没有错误，已知缺口被列为提醒', () => {
  const issues = auditCatalog()
  const errors = issues.filter((issue) => issue.severity === 'error')
  assert.deepEqual(errors, [])

  const keys = issues.map((issue) => `${issue.kind}:${issue.key}:${issue.code}`)
  assert.ok(keys.includes('role:boss:empty-name'))
  assert.ok(keys.includes('role:enemy-level1:empty-name'))
  assert.ok(keys.includes('entity:061712:empty-name'))
  assert.ok(keys.includes('entity:061707:empty-name'))
  assert.ok(keys.includes('buff:214152:placeholder-icon'))
})

test('目录自检能发现重复键和空字段', () => {
  const records: Record<AssetKind, readonly AssetRecord[]> = {
    role: [
      record(),
      record({ name: '', icons: [] }),
      record({ key: 'other', name: '乙', icons: [''] }),
    ],
    job: [],
    buff: [],
    action: [],
    entity: [],
    indicator: [],
  }

  const issues = auditCatalog(records)
  const codes = issues.map((issue) => issue.code)
  assert.ok(codes.includes('duplicate-key'))
  assert.ok(codes.includes('missing-name'))
  assert.ok(codes.includes('missing-icons'))
  assert.ok(codes.includes('empty-icon'))
})

test('目录自检能发现新模型里的结构问题', () => {
  const records: Record<AssetKind, readonly AssetRecord[]> = {
    role: [
      record({ key: 'Bad_Key' }),
      record({ key: 'game', gameId: 123 as never }),
      record({ key: 'icon', icons: ['role/other.webp'] }),
      record({ key: 'source', source: { type: 'manual', ref: '' } }),
      record({ key: 'retired', status: 'retired' }),
      record({ key: 'replacement', replacedBy: 'job:missing' }),
    ],
    job: [],
    buff: [],
    action: [],
    entity: [],
    indicator: [],
  }

  const codes = auditCatalog(records).map((issue) => issue.code)
  assert.ok(codes.includes('invalid-key'))
  assert.ok(codes.includes('invalid-game-id'))
  assert.ok(codes.includes('nonstandard-icon'))
  assert.ok(codes.includes('invalid-source'))
  assert.ok(codes.includes('invalid-replacement'))
  assert.ok(codes.includes('unknown-replacement'))
})

test('各类原始记录都非空，且键在类别内唯一', () => {
  for (const kind of ['role', 'job', 'buff', 'action', 'entity', 'indicator'] as const) {
    const records = rawRecordsByKind[kind]
    assert.ok(records.length > 0, kind)
    const keys = records.map((item) => item.key)
    assert.equal(new Set(keys).size, keys.length, kind)
  }
  const total = Object.values(rawRecordsByKind).reduce((sum, records) => sum + records.length, 0)
  assert.ok(total >= 200)
})

test('目录自检接受带内容哈希的版本化图标路径，拒绝格式不对的哈希', () => {
  const records: Record<AssetKind, readonly AssetRecord[]> = {
    role: [
      record({ key: 'changed', icons: ['role/changed@0123abcd.webp'] }),
      record({ key: 'badhash', icons: ['role/badhash@not-a-hash.webp'] }),
      record({ key: 'wrongkey', icons: ['role/other@0123abcd.webp'] }),
    ],
    job: [],
    buff: [],
    action: [],
    entity: [],
    indicator: [],
  }
  const issues = auditCatalog(records)
  const nonstandard = issues.filter((issue) => issue.code === 'nonstandard-icon').map((issue) => issue.key)
  assert.ok(!nonstandard.includes('changed'))
  assert.ok(nonstandard.includes('badhash'))
  assert.ok(nonstandard.includes('wrongkey'))
})

test('目录自检允许跨记录共享已有规范或版本化图标路径，仍拒绝指向不存在条目的路径', () => {
  const records: Record<AssetKind, readonly AssetRecord[]> = {
    role: [
      record({ key: 'tank', icons: ['role/tank@0123abcd.webp'] }),
      record({ key: 'healer', icons: ['role/healer.webp'] }),
      record({ key: 'tank-healer', icons: ['role/tank@0123abcd.webp', 'role/healer.webp'] }),
    ],
    job: [
      record({ key: 'tank', icons: ['role/tank@0123abcd.webp'] }),
      record({ key: 'orphan-share', icons: ['role/nonexistent@0123abcd.webp'] }),
    ],
    buff: [],
    action: [],
    entity: [],
    indicator: [],
  }
  const issues = auditCatalog(records)
  const nonstandard = issues.filter((issue) => issue.code === 'nonstandard-icon').map((issue) => `${issue.kind}:${issue.key}`)
  assert.deepEqual(nonstandard, ['job:orphan-share'])
})

test('目录自检在启用文件校验时会报告缺失的本地图标并忽略外链与路径穿越', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'xivstrat-audit-icons-'))
  try {
    const existing = path.join(tmpDir, 'role', 'present.webp')
    fs.mkdirSync(path.dirname(existing), { recursive: true })
    fs.writeFileSync(existing, 'ok')

    const records: Record<AssetKind, readonly AssetRecord[]> = {
      role: [
        record({ key: 'present', icons: ['role/present.webp'] }),
        record({ key: 'missing', icons: ['role/missing.webp'] }),
        record({ key: 'remote', icons: ['https://example.com/icon.png'] }),
        record({ key: 'traversal', icons: ['../outside.webp'] }),
      ],
      job: [],
      buff: [],
      action: [],
      entity: [],
      indicator: [],
    }

    const issues = auditCatalog(records, { checkIconFiles: true, iconsDir: tmpDir })
    const missingFiles = issues.filter((issue) => issue.code === 'missing-icon-file').map((issue) => issue.key)
    assert.ok(!missingFiles.includes('present'))
    assert.ok(!missingFiles.includes('remote'))
    assert.ok(missingFiles.includes('missing'))
    assert.ok(missingFiles.includes('traversal'))
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
