import assert from 'node:assert/strict'
import test from 'node:test'
import type { Asset } from '@mmw-devs/xivstrat-game-assets'
import type { EntryDraft } from '../src/index.ts'
import {
  compileEntries,
  createEntryIndex,
  paragraph,
  ref,
  text,
} from '../src/index.ts'

function makeAsset(input: {
  kind: Asset['kind']
  key: string
  gameId?: string
  name: string
  description?: string
}): Asset {
  return {
    kind: input.kind,
    key: input.key,
    ...(input.gameId === undefined ? {} : { gameId: input.gameId }),
    name: input.name,
    icons: ['icon.png'],
    icon: 'icon.png',
    status: 'active',
    iconStatus: 'ok',
    source: { type: 'legacy', ref: 'test' },
    ...(input.description === undefined ? {} : { description: input.description }),
  }
}

const assets: Asset[] = [
  makeAsset({
    kind: 'buff',
    key: '215520',
    gameId: '215520',
    name: '伤害降低',
    description: '攻击所造成的伤害降低',
  }),
  makeAsset({ kind: 'job', key: 'pld', gameId: 'PLD', name: '骑士' }),
  makeAsset({ kind: 'role', key: 'boss', name: '' }),
  makeAsset({ kind: 'entity', key: '061712', gameId: '061712', name: '' }),
]

test('素材目录自动生成基础词条，跳过名称或说明为空的素材', () => {
  const { entries, issues } = compileEntries({ assets })
  assert.deepEqual(issues, [])
  assert.equal(entries.length, 1)

  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.deepEqual(buff, {
    id: 'buff:215520',
    title: '伤害降低',
    aliases: [],
    assets: [{ kind: 'buff', key: '215520' }],
    body: [[{ type: 'text', text: '攻击所造成的伤害降低' }]],
    origin: 'catalog',
  })

  assert.equal(entries.some((entry) => entry.id === 'job:pld'), false)
  assert.equal(entries.some((entry) => entry.id === 'role:boss'), false)
  assert.equal(entries.some((entry) => entry.id === 'entity:061712'), false)
})

test('手工词条可以补充已有词条、关联素材并引用其他词条', () => {
  const drafts: EntryDraft[] = [
    {
      id: 'buff:215520',
      aliases: ['伤害下降', '伤害下降'],
      body: [
        paragraph(text('这个效果会降低'), ref('concept:damage-formula', '伤害计算'), text('的结果。')),
      ],
    },
    {
      id: 'concept:damage-formula',
      title: '伤害计算',
      body: [paragraph(text('伤害由攻击力与倍率共同决定。'))],
    },
    {
      id: 'entity:061712',
      title: '测试敌人',
      body: [paragraph(text('测试用说明。'))],
    },
  ]

  const { entries, issues } = compileEntries({ assets, drafts })
  assert.deepEqual(issues, [])
  assert.equal(entries.length, 3)

  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.equal(buff?.title, '伤害降低')
  assert.equal(buff?.origin, 'authored')
  assert.deepEqual(buff?.aliases, ['伤害下降'])
  assert.deepEqual(buff?.body, [
    [
      { type: 'text', text: '这个效果会降低' },
      { type: 'ref', target: 'concept:damage-formula', label: '伤害计算' },
      { type: 'text', text: '的结果。' },
    ],
  ])

  const entity = entries.find((entry) => entry.id === 'entity:061712')
  assert.deepEqual(entity?.assets, [{ kind: 'entity', key: '061712' }])
  assert.equal(entity?.origin, 'authored')

  const index = createEntryIndex(entries)
  assert.equal(index.get('concept:damage-formula')?.title, '伤害计算')
  assert.equal(index.get('buff:215520')?.id, 'buff:215520')
})

test('只补充别名或标题时保留基础正文', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [{ id: 'buff:215520', title: '伤害降低（测试）', aliases: ['减伤'] }],
  })
  assert.deepEqual(issues, [])
  const buff = entries.find((entry) => entry.id === 'buff:215520')
  assert.equal(buff?.title, '伤害降低（测试）')
  assert.deepEqual(buff?.body, [[{ type: 'text', text: '攻击所造成的伤害降低' }]])
  assert.equal(buff?.origin, 'authored')
})

test('重复的手工词条标识只保留第一条并报告错误', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: 'concept:x', title: '先', body: [paragraph(text('甲'))] },
      { id: 'concept:x', title: '后', body: [paragraph(text('乙'))] },
    ],
  })
  assert.equal(entries.filter((entry) => entry.id === 'concept:x').length, 1)
  assert.equal(entries.find((entry) => entry.id === 'concept:x')?.title, '先')
  assert.ok(
    issues.some((issue) => issue.code === 'duplicate-id' && issue.entryId === 'concept:x'),
  )
})

test('缺少标题、未知素材或素材与标识不一致的草稿会被拒绝', () => {
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: 'concept:no-title', body: [paragraph(text('没有标题'))] },
      {
        id: 'concept:unknown-asset',
        title: '未知素材',
        assets: [{ kind: 'buff', key: '999' }],
        body: [paragraph(text('说明'))],
      },
      {
        id: 'buff:215520',
        title: '错配素材',
        assets: [{ kind: 'job', key: 'pld' }],
        body: [paragraph(text('说明'))],
      },
    ],
  })

  assert.ok(
    issues.some((issue) => issue.code === 'missing-title' && issue.entryId === 'concept:no-title'),
  )
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === 'unknown-asset' &&
        issue.entryId === 'concept:unknown-asset' &&
        issue.target === 'buff:999',
    ),
  )
  assert.ok(
    issues.some((issue) => issue.code === 'asset-mismatch' && issue.entryId === 'buff:215520'),
  )
  assert.equal(entries.some((entry) => entry.id === 'concept:no-title'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:unknown-asset'), false)
  // 错配的草稿被拒绝后，素材目录生成的基础词条仍然保留
  assert.equal(entries.find((entry) => entry.id === 'buff:215520')?.title, '伤害降低')
  assert.equal(entries.find((entry) => entry.id === 'buff:215520')?.origin, 'catalog')
})

test('空的标识、正文节点结构错误会被报告', () => {
  const badBody = '不是数组' as unknown as EntryDraft['body']
  const unknownNode = [
    [{ type: 'unknown', value: 'x' }],
  ] as unknown as EntryDraft['body']
  const { entries, issues } = compileEntries({
    assets,
    drafts: [
      { id: '', title: '空标识', body: [paragraph(text('说明'))] },
      { id: 'concept:empty-text', title: '空文本', body: [[{ type: 'text', text: '' }]] },
      { id: 'concept:empty-ref', title: '空引用', body: [[{ type: 'ref', target: '' }]] },
      { id: 'concept:bad-node', title: '未知节点', body: unknownNode },
      { id: 'concept:bad-body', title: '坏正文', body: badBody },
    ],
  })

  const codes = issues.map((issue) => issue.code)
  assert.ok(codes.includes('empty-id'))
  assert.ok(codes.includes('empty-text'))
  assert.ok(codes.includes('invalid-ref'))
  assert.ok(codes.includes('invalid-node'))
  assert.equal(entries.some((entry) => entry.id === 'concept:empty-text'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:empty-ref'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:bad-node'), false)
  assert.equal(entries.some((entry) => entry.id === 'concept:bad-body'), false)
})

test('引用不存在的词条会报告未解析引用，但词条本体仍保留', () => {
  const { entries, issues } = compileEntries({
    assets: [],
    drafts: [
      {
        id: 'concept:x',
        title: 'X',
        body: [paragraph(ref('concept:missing'))],
      },
    ],
  })
  assert.equal(entries.length, 1)
  assert.ok(
    issues.some(
      (issue) =>
        issue.code === 'unresolved-ref' &&
        issue.entryId === 'concept:x' &&
        issue.target === 'concept:missing',
    ),
  )
})

test('没有说明的各类素材都不自动生成空占位词条，但有说明或手工补充时仍可正常生成并关联素材', () => {
  const mixedAssets: Asset[] = [
    makeAsset({ kind: 'job', key: 'dnc', gameId: 'DNC', name: '舞者' }),
    makeAsset({ kind: 'role', key: 'all', name: '全员' }),
    makeAsset({ kind: 'entity', key: 'm6s-boss', name: 'M6S首领' }),
    makeAsset({ kind: 'action', key: '31399', gameId: '31399', name: '极限技' }),
    makeAsset({ kind: 'indicator', key: 'empty-mark', name: '分摊' }),
    makeAsset({ kind: 'indicator', key: 'described-mark', name: '特殊标记', description: '带说明的标记' }),
    makeAsset({ kind: 'indicator', key: 'overridden-mark', name: '可覆盖标记' }),
    makeAsset({ kind: 'job', key: 'tank', name: 'T' }),
  ]

  const { entries, issues } = compileEntries({
    assets: mixedAssets,
    drafts: [
      { id: 'concept:shared-damage', title: '分摊', body: [paragraph(text('多人集合分摊。'))] },
      { id: 'indicator:overridden-mark', body: [paragraph(text('手工补充说明。'))] },
      { id: 'job:tank', aliases: ['防护职能'] },
    ],
  })

  assert.deepEqual(issues, [])
  assert.equal(entries.some((entry) => entry.id === 'job:dnc'), false)
  assert.equal(entries.some((entry) => entry.id === 'role:all'), false)
  assert.equal(entries.some((entry) => entry.id === 'entity:m6s-boss'), false)
  assert.equal(entries.some((entry) => entry.id === 'action:31399'), false)
  assert.equal(entries.some((entry) => entry.id === 'indicator:empty-mark'), false)
  assert.equal(entries.find((entry) => entry.id === 'indicator:described-mark')?.origin, 'catalog')
  const overridden = entries.find((entry) => entry.id === 'indicator:overridden-mark')
  assert.equal(overridden?.origin, 'authored')
  assert.equal(overridden?.title, '可覆盖标记')
  assert.deepEqual(overridden?.assets, [{ kind: 'indicator', key: 'overridden-mark' }])
  const tank = entries.find((entry) => entry.id === 'job:tank')
  assert.equal(tank?.origin, 'authored')
  assert.equal(tank?.title, 'T')
  assert.deepEqual(tank?.assets, [{ kind: 'job', key: 'tank' }])
})

test('多对一 assets 绑定自动抑制被覆盖素材的 catalog 占位词条，并由 createEntryIndex 统一映射', () => {
  const pairAssets: Asset[] = [
    makeAsset({ kind: 'job', key: 'dps', name: 'D' }),
    makeAsset({ kind: 'role', key: 'dps', name: 'D', description: '输出职能' }),
    makeAsset({ kind: 'indicator', key: 'stack', name: '分摊' }),
  ]

  const { entries, issues } = compileEntries({
    assets: pairAssets,
    drafts: [
      {
        id: 'job:dps',
        assets: [
          { kind: 'job', key: 'dps' },
          { kind: 'role', key: 'dps' },
        ],
      },
      {
        id: 'concept:shared-damage',
        title: '分摊',
        assets: [{ kind: 'indicator', key: 'stack' }],
        body: [paragraph(text('多人集合分摊。'))],
      },
    ],
  })

  assert.deepEqual(issues, [])
  assert.equal(entries.length, 2)
  assert.equal(entries.some((entry) => entry.id === 'role:dps'), false)
  assert.equal(entries.some((entry) => entry.id === 'indicator:stack'), false)

  const index = createEntryIndex(entries)
  assert.equal(index.get('job:dps')?.id, 'job:dps')
  assert.equal(index.get('role:dps')?.id, 'job:dps')
  assert.equal(index.get('indicator:stack')?.id, 'concept:shared-damage')

  // 同一素材被两条词条同时绑定时报错 asset-conflict
  const conflict = compileEntries({
    assets: pairAssets,
    drafts: [
      {
        id: 'job:dps',
        assets: [
          { kind: 'job', key: 'dps' },
          { kind: 'role', key: 'dps' },
        ],
      },
      {
        id: 'concept:another-dps',
        title: '进攻职能',
        assets: [{ kind: 'role', key: 'dps' }],
        body: [paragraph(text('说明。'))],
      },
    ],
  })
  assert.ok(
    conflict.issues.some(
      (issue) =>
        issue.severity === 'error' &&
        issue.code === 'asset-conflict' &&
        issue.target === 'role:dps',
    ),
  )
})
