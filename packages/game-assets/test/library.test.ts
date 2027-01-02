import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ASSET_KINDS,
  formatAssetRef,
  getAction,
  getAsset,
  getAssetByGameId,
  getAssetByIdentifier,
  getBuff,
  getEntity,
  getIndicator,
  getJob,
  getRole,
  isAssetKind,
  listAllAssets,
  listAssets,
  parseAssetRef,
  resolveAssetIconUrls,
  resolveAssetUrl,
  resolveIconUrl,
} from '../src/index.ts'

test('角色选择器：key 定位，组合键使用连字符', () => {
  const any = getRole('any')
  assert.equal(any?.kind, 'role')
  assert.equal(any?.name, '任一角色')
  assert.equal(any?.icon, 'role/any@a68e2de9.webp')
  assert.deepEqual(any?.icons, ['role/any@a68e2de9.webp'])
  assert.equal(any?.gameId, undefined)

  const combined = getRole('tank-healer')
  assert.equal(combined?.name, 'T/H')
  assert.deepEqual(combined?.icons, ['role/tank@d8b8f017.webp', 'role/healer@f5b62073.webp'])
  assert.equal(getRole('tank|healer'), undefined)
  assert.equal(getRole('tank')?.icon, 'role/tank@d8b8f017.webp')
  assert.equal(getJob('tank')?.icon, 'role/tank@d8b8f017.webp')

  assert.equal(getRole('tank-1')?.name, 'T1')
  assert.equal(getRole('tank-1')?.icon, 'role/tank-1.webp')
  assert.equal(getRole('dps-1')?.name, 'D1')
  assert.equal(getRole('dps-1')?.icon, 'role/dps-1.webp')
  assert.equal(getRole('pure-healer')?.name, '纯奶')
  assert.equal(getRole('pure-healer')?.icon, 'role/pure-healer.webp')

  assert.equal(getRole('boss')?.icon, 'pixi/enemy/061712.png')
  assert.equal(getRole('boss')?.name, '')
  assert.equal(getRole('enemy-level1')?.name, '')
})

test('职业：内容键小写，游戏标识保留大写并可按 gameId 反查', () => {
  const pld = getJob('pld')
  assert.equal(pld?.name, '骑士')
  assert.equal(pld?.icon, 'job/pld@7cf05035.webp')
  assert.equal(pld?.gameId, 'PLD')
  assert.equal(getJob('PLD'), undefined)
  assert.deepEqual(getAssetByGameId('job', 'PLD').map((asset) => asset.key), ['pld'])

  assert.equal(getJob('blu')?.name, '青魔')
  assert.equal(getJob('blu')?.gameId, 'BLU')
  assert.equal(getJob('blu')?.icon, 'job/blu.webp')

  const tank = getJob('tank')
  assert.equal(tank?.name, 'T')
  assert.equal(tank?.gameId, undefined)
  assert.equal(getJob('magic')?.icon, 'role/magic@9961b678.webp')
})

test('状态完整条目与按层切换的图标', () => {
  const damageDown = getBuff(215520)
  assert.equal(damageDown?.name, '伤害降低')
  assert.equal(damageDown?.description, '攻击所造成的伤害降低')
  assert.equal(damageDown?.icon, 'buff/215520.webp')
  assert.equal(damageDown?.gameId, '215520')

  assert.equal(getBuff(215519)?.icon, 'buff/215519.webp')
  assert.equal(getBuff(217061)?.icon, 'buff/217061.webp')
  assert.equal(getBuff(217061)?.name, '伤害提高')
  assert.equal(getBuff('215067')?.icon, 'buff/215067.webp')
  assert.equal(getBuff('219941')?.icon, 'buff/219941.webp')
})

test('副本专属状态的名称、说明、配色与显式占位状态', () => {
  assert.equal(getBuff(214281)?.name, '音频炸弹 α')
  assert.equal(getBuff(214281)?.nameVariant, 'amber')
  assert.equal(getBuff(214282)?.name, '音频炸弹 β')
  assert.equal(getBuff(214282)?.nameVariant, 'indigo')

  assert.equal(getBuff(214261)?.name, '荆棘生死战 II')
  assert.equal(getBuff(214261)?.description, '身体被荆棘连接，体力逐渐流失')
  assert.equal(getBuff(214263)?.description, '身体被荆棘连接，体力严重流失')
  assert.equal(getBuff(219486)?.name, '生气猫')
  assert.equal(getBuff(215370)?.name, '无法使用传送装置')

  const placeholder = getBuff(214152)
  assert.equal(placeholder?.iconStatus, 'placeholder')
  assert.equal(placeholder?.status, 'active')
  assert.equal(placeholder?.icon, 'buff/214152.webp')
})

test('技能、敌人与战斗标记', () => {
  assert.equal(getAction(31399)?.name, '极限技')
  assert.equal(getAction(31399)?.icon, 'action/31399.webp')
  assert.equal(getAction(31399)?.gameId, '31399')
  assert.equal(getEntity('061712')?.icon, 'pixi/enemy/061712.png')
  assert.equal(getEntity('061712')?.gameId, '061712')
  assert.equal(getEntity('061707')?.icon, 'pixi/enemy/061707.png')
  assert.equal(getIndicator('waymark-1')?.name, '场地标点 1')
  assert.deepEqual(getIndicator('waymark-1')?.icons, ['indicator/waymark-1.webp'])
  assert.equal(getIndicator('attack-1')?.icon, 'indicator/attack-1.webp')
  assert.equal(getIndicator('limit-cut-1')?.icon, 'indicator/limit-cut-1.webp')
  assert.equal(getIndicator('stack')?.icon, 'indicator/stack.webp')
  assert.equal(getIndicator('tower-1')?.icon, 'indicator/tower-1.webp')
  assert.equal(getIndicator('rotate-cw')?.icon, 'indicator/rotate-cw.webp')
})

test('按内容键查询、缺失项与列表口径', () => {
  assert.equal(getAsset('buff', '215520')?.key, '215520')
  assert.equal(getAsset('job', 'pld')?.key, 'pld')
  assert.equal(getRole('不存在'), undefined)
  assert.equal(getBuff(999999), undefined)

  const all = listAllAssets()
  assert.ok(all.length >= ASSET_KINDS.length)
  assert.equal(all.length, ASSET_KINDS.reduce((sum, kind) => sum + listAssets(kind).length, 0))
  assert.ok(all.every((asset) => asset.status === 'active'))

  const keys = ASSET_KINDS.flatMap((kind) => listAssets(kind).map((asset) => `${kind}:${asset.key}`))
  assert.equal(new Set(keys).size, keys.length)
})

test('按 gameId 反查返回列表，不假定唯一；前导零保持字符串', () => {
  assert.deepEqual(getAssetByGameId('buff', '215520').map((asset) => asset.key), ['215520'])
  assert.deepEqual(getAssetByGameId('entity', '061712').map((asset) => asset.key), ['061712'])
  assert.deepEqual(getAssetByGameId('job', 'pld'), [])
  assert.deepEqual(getAssetByGameId('buff', ''), [])
})

test('图片地址解析与静态图标映射解析', () => {
  assert.equal(resolveAssetUrl('buff/215520.webp', 'https://cos.xivstrat.cn'), 'https://cos.xivstrat.cn/buff/215520.webp')
  assert.equal(resolveAssetUrl('pixi/job/PLD.png', 'https://cos.xivstrat.cn/'), 'https://cos.xivstrat.cn/pixi/job/PLD.png')
  assert.equal(resolveAssetUrl('buff/215520.webp', '/icons'), '/icons/buff/215520.webp')
  assert.equal(resolveAssetUrl('/buff/215520.webp', '../../icons/'), '../../icons/buff/215520.webp')
  assert.equal(
    resolveAssetUrl('https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png', '/icons'),
    'https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png',
  )

  const iconMap = {
    'role/tank@d8b8f017.webp': 'file:///icons/role/tank@d8b8f017.webp',
    'role/healer@f5b62073.webp': 'file:///icons/role/healer@f5b62073.webp',
  }
  assert.equal(resolveIconUrl('role/tank@d8b8f017.webp', iconMap), 'file:///icons/role/tank@d8b8f017.webp')
  assert.equal(resolveIconUrl('missing.webp', iconMap), undefined)
  assert.equal(resolveIconUrl('', iconMap), undefined)
  assert.equal(resolveIconUrl('toString', iconMap), undefined)

  const tankHealer = getRole('tank-healer')
  assert.ok(tankHealer)
  assert.deepEqual(resolveAssetIconUrls(tankHealer, iconMap), [
    'file:///icons/role/tank@d8b8f017.webp',
    'file:///icons/role/healer@f5b62073.webp',
  ])
  assert.equal(resolveAssetIconUrls({ icons: ['role/tank@d8b8f017.webp', 'missing.webp'] }, iconMap), undefined)
})

test('规范引用：kind:key 的生成与解析', () => {
  assert.deepEqual(ASSET_KINDS, ['role', 'job', 'buff', 'action', 'entity', 'indicator'])
  assert.equal(formatAssetRef('buff', 215520), 'buff:215520')
  assert.equal(formatAssetRef('entity', '061712'), 'entity:061712')
  assert.equal(formatAssetRef('job', 'pld'), 'job:pld')
  assert.deepEqual(parseAssetRef('buff:215520'), { kind: 'buff', key: '215520' })
  assert.deepEqual(parseAssetRef('entity:061712'), { kind: 'entity', key: '061712' })
  assert.equal(parseAssetRef('unknown:1'), undefined)
  assert.equal(parseAssetRef('buff:'), undefined)
  assert.equal(parseAssetRef(':215520'), undefined)
  assert.equal(parseAssetRef('215520'), undefined)
  assert.equal(parseAssetRef('buff:215 520'), undefined)
  assert.equal(parseAssetRef('job:PLD'), undefined)

  assert.equal(isAssetKind('buff'), true)
  assert.equal(isAssetKind('unknown'), false)
  assert.equal(isAssetKind(null), false)

  assert.equal(getAssetByIdentifier('buff:215520')?.name, '伤害降低')
  assert.equal(getAssetByIdentifier('job:pld')?.name, '骑士')
  assert.equal(getAssetByIdentifier('unknown:1'), undefined)
  assert.equal(getAssetByIdentifier('buff:999999'), undefined)
  assert.equal(getAssetByIdentifier('not-an-identifier'), undefined)
})

test('未知类别、空键与缺失条目的统一返回约定', () => {
  assert.equal(getAsset('unknown' as never, '215520'), undefined)
  assert.equal(getAsset('buff', ''), undefined)
  assert.equal(getAsset('buff', '999999'), undefined)
  assert.equal(getRole('不存在'), undefined)
  assert.deepEqual(listAssets('unknown' as never), [])
  assert.throws(() => formatAssetRef('unknown' as never, '1'), /未知的素材类别/)
  assert.throws(() => formatAssetRef('buff', ''), /不能为空/)
  assert.throws(() => formatAssetRef('job', 'PLD'), /不符合规范/)
})
