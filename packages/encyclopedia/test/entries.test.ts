import assert from 'node:assert/strict'
import test from 'node:test'
import { listAllAssets } from '@mmw-devs/xivstrat-reference'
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
  assert.equal(compiled.entries.length, 129)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'authored').length, 22)
  assert.equal(compiled.entries.filter((entry) => entry.origin === 'catalog').length, 107)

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
    'concept:line-aoe',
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
  assert.equal(data.formatVersion, 1)
  assert.equal(data.generator, 'packages/encyclopedia/scripts/build-data.ts')
  assert.equal(data.entries.length, 129)
  const roundTrip = JSON.parse(JSON.stringify(data))
  assert.equal(roundTrip.entries.length, 129)

  // 「分摊」「物理伤害」「魔法伤害」「二二分摊」「四四分摊」各自唯一指向对应的 concept:* 词条
  const uniqueTermTargets = [
    ['分摊', 'concept:shared-damage'],
    ['物理伤害', 'concept:physical-damage'],
    ['魔法伤害', 'concept:magic-damage'],
    ['二二分摊', 'concept:pair-stack'],
    ['四四分摊', 'concept:four-four-stack'],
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
  ])
})
