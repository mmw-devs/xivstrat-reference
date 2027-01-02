import assert from 'node:assert/strict'
import test from 'node:test'
import { listAllAssets } from '@mmw-devs/xivstrat-game-assets'
import {
  authoredEntries,
  compileEntries,
  createEntryIndex,
  paragraph,
  ref,
  resolveBody,
  resolveParagraph,
  text,
} from '../src/index.ts'
import { buildEncyclopediaData } from '../scripts/build-data.ts'

const compiled = compileEntries({ assets: listAllAssets(), drafts: authoredEntries })
const index = createEntryIndex(compiled.entries)

test('M11S 相关真实词条已加入百科并全部可解析', () => {
  assert.deepEqual(
    compiled.issues.filter((issue) => issue.severity === 'error'),
    [],
  )
  assert.deepEqual(
    compiled.issues.filter((issue) => issue.code === 'duplicate-term'),
    [],
  )
  assert.equal(compiled.entries.length, 77)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'authored').length, 28)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'catalog').length, 49)

  // 具体职业等无说明纯素材不进入百科词条
  for (const jobId of ['job:dnc', 'job:smn', 'job:pld']) {
    assert.equal(compiled.entries.some((entry) => entry.id === jobId), false, jobId)
  }
  for (const term of ['舞者', '召唤']) {
    assert.equal(
      compiled.entries.some((entry) => entry.title === term || entry.aliases.includes(term)),
      false,
      `${term} 不应出现在百科词条中`,
    )
  }

  const requiredIds = [
    'buff:215020',
    'buff:215053',
    'buff:215057',
    'concept:damage-taken',
    'concept:physical-damage',
    'concept:magic-damage',
    'concept:mitigation',
    'concept:invulnerability',
    'concept:enmity',
    'concept:tankbuster',
    'concept:targeted-mechanic',
    'concept:bait',
    'concept:shared-damage',
    'concept:tower',
    'concept:enrage',
    'concept:ring-aoe',
    'concept:circle-aoe',
    'concept:spread',
    'concept:tether',
    'concept:four-four-stack',
    'concept:pair-stack',
  ]
  for (const id of requiredIds) {
    const entry = index.get(id)
    assert.ok(entry, id)
    assert.notEqual(entry.title.trim(), '', id)
    assert.ok(resolveBody(entry.body, index), id)
  }

  assert.equal(index.get('concept:shared-damage')?.title, '分摊')
  assert.equal(index.get('concept:tower')?.title, '踩塔')
  assert.equal(index.get('concept:tankbuster')?.title, '死刑')
  assert.equal(index.get('concept:ring-aoe')?.title, '月环')
  assert.equal(index.get('concept:circle-aoe')?.title, '钢铁')
  assert.equal(index.get('concept:tower')?.aliases.includes('塔'), true)
  assert.equal(index.get('concept:pair-stack')?.title, '二二分摊')
  assert.deepEqual(index.get('concept:pair-stack')?.related, ['concept:four-four-stack'])
  assert.equal(index.get('buff:215057')?.origin, 'authored')
})

test('正文引用解析：label 缺省取目标标题，目标不存在时返回 undefined', () => {
  const target = index.get('concept:shared-damage')
  assert.ok(target)
  assert.ok(resolveParagraph(paragraph(text('看'), ref('concept:shared-damage')), index))

  const resolvedDefault = resolveParagraph(
    paragraph(text('看'), ref('concept:shared-damage')),
    index,
  )
  assert.ok(resolvedDefault)
  assert.equal(resolvedDefault[0]?.type, 'text')
  const refNode = resolvedDefault[1]
  assert.ok(refNode && refNode.type === 'ref')
  assert.equal(refNode.label, '分摊')
  assert.equal(refNode.target.id, 'concept:shared-damage')

  const resolvedLabel = resolveParagraph(paragraph(ref('concept:shared-damage', '集合')), index)
  assert.ok(resolvedLabel?.[0] && resolvedLabel[0].type === 'ref')
  assert.equal(resolvedLabel[0].label, '集合')

  assert.equal(resolveParagraph(paragraph(ref('concept:missing')), index), undefined)
  assert.equal(
    resolveParagraph(paragraph(text('a'), ref('concept:missing'), text('b')), index),
    undefined,
  )
})

test('编译后的数据形态可直接序列化给渲染器消费', () => {
  const { data, errors } = buildEncyclopediaData()
  assert.deepEqual(errors, [])
  assert.equal(data.formatVersion, 2)
  assert.equal(data.generator, 'packages/encyclopedia/scripts/build-data.ts')
  assert.equal(data.entries.length, 77)
  const roundTrip = JSON.parse(JSON.stringify(data))
  assert.equal(roundTrip.entries.length, 77)

  // 「分摊」「物理伤害」「魔法伤害」「二二分摊」「四四分摊」「T」「H」「D」「法系」「近战」「远敏」均唯一匹配
  const uniqueTermTargets = [
    ['分摊', 'concept:shared-damage'],
    ['物理伤害', 'concept:physical-damage'],
    ['魔法伤害', 'concept:magic-damage'],
    ['二二分摊', 'concept:pair-stack'],
    ['四四分摊', 'concept:four-four-stack'],
    ['T', 'job:tank'],
    ['H', 'job:healer'],
    ['D', 'job:dps'],
    ['法系', 'job:magic'],
    ['近战', 'job:melee'],
    ['远敏', 'job:ranged'],
  ] as const
  for (const [term, expectedId] of uniqueTermTargets) {
    const matched = roundTrip.entries.filter(
      (entry: { title: string; aliases: readonly string[] }) =>
        entry.title === term || entry.aliases.includes(term),
    )
    assert.deepEqual(
      matched.map((entry: { id: string }) => entry.id),
      [expectedId],
      `${term} 应唯一指向 ${expectedId}`,
    )
  }

  // 多对一索引映射：悬停 role:* 或 indicator:* 都能解析到对应的唯一主词条
  assert.equal(index.get('role:dps')?.id, 'job:dps')
  assert.equal(index.get('role:tank')?.id, 'job:tank')
  assert.equal(index.get('role:healer')?.id, 'job:healer')
  assert.equal(index.get('role:magic')?.id, 'job:magic')
  assert.equal(index.get('role:melee')?.id, 'job:melee')
  assert.equal(index.get('role:ranged')?.id, 'job:ranged')
  assert.equal(index.get('indicator:damage-variant-stack')?.id, 'concept:shared-damage')
  assert.equal(index.get('indicator:damage-type-physical')?.id, 'concept:physical-damage')
  assert.equal(index.get('indicator:damage-type-magical')?.id, 'concept:magic-damage')
  const shared = roundTrip.entries.find((entry: { id: string }) => entry.id === 'concept:shared-damage')
  assert.equal(shared?.body[0][0].type, 'text')
  assert.deepEqual(shared?.related, ['concept:targeted-mechanic'])
  assert.ok(
    roundTrip.entries.some(
      (entry: { related?: readonly string[] }) =>
        Array.isArray(entry.related) && entry.related.includes('concept:damage-taken'),
    ),
  )
  assert.equal(
    roundTrip.entries.some(
      (entry: { body: readonly (readonly { type: string; text?: string }[])[] }) =>
        entry.body.some((p) => p[0]?.type === 'text' && /^相关(?:概念|词条)[：:]/u.test(p[0].text ?? '')),
    ),
    false,
  )
  const tankbuster = roundTrip.entries.find((entry: { id: string }) => entry.id === 'concept:tankbuster')
  assert.deepEqual(tankbuster?.related, [
    'concept:enmity',
    'concept:mitigation',
    'concept:invulnerability',
    'concept:targeted-mechanic',
    'job:tank',
  ])
})
