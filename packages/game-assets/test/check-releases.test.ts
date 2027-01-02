import assert from 'node:assert/strict'
import test from 'node:test'
import { checkIconImmutability } from '../../../scripts/check-releases.ts'
import type { Asset, AssetKind } from '../src/types.ts'

function asset(kind: AssetKind, key: string, icons: string[]): Asset {
  return {
    kind,
    key,
    name: key,
    icons,
    icon: icons[0] as string,
    status: 'active',
    iconStatus: 'ok',
    source: { type: 'manual', ref: 'test' },
  }
}

test('允许多个描述共享已发布的物理图标，并允许移除被替换的旧路径', () => {
  const errors: string[] = []
  checkIconImmutability(
    [
      {
        version: '0.4.0',
        assets: [
          asset('indicator', 'waymark-1', ['https://plan.xivstrat.cn/marker/waymark_1.png', 'indicator/waymark-1.webp']),
          asset('role', 'tank', ['pixi/role/tank.png']),
        ],
        iconBlobs: new Map([
          ['indicator/waymark-1.webp', 'aaa111'],
          ['pixi/role/tank.png', 'bbb222'],
        ]),
      },
      {
        version: '0.5.0',
        assets: [
          asset('indicator', 'waymark-1', ['indicator/waymark-1.webp']),
          asset('role', 'tank', ['pixi/role/tank.png']),
          asset('role', 'tank-alias', ['pixi/role/tank.png']),
        ],
        iconBlobs: new Map([
          ['indicator/waymark-1.webp', 'aaa111'],
          ['pixi/role/tank.png', 'bbb222'],
        ]),
      },
    ],
    errors,
  )
  assert.deepEqual(errors, [])
})

test('拒绝原地覆盖已发布图标内容，并要求新增未发布本地路径使用版本化哈希', () => {
  const errors: string[] = []
  checkIconImmutability(
    [
      {
        version: '0.4.0',
        assets: [asset('buff', '215520', ['buff/215520.webp'])],
        iconBlobs: new Map([['buff/215520.webp', 'hash-v1']]),
      },
      {
        version: '0.5.0',
        assets: [asset('buff', '215520', ['buff/215520-new.webp'])],
        iconBlobs: new Map([['buff/215520.webp', 'hash-v2']]),
      },
    ],
    errors,
  )
  assert.equal(errors.some((e) => e.includes('禁止原地覆盖已发布图标')), true)
  assert.equal(errors.some((e) => e.includes('buff/215520-new.webp')), true)
})

test('外链条目首次迁移至本地允许使用默认路径，已有本地条目换图允许版本化路径', () => {
  const errors: string[] = []
  checkIconImmutability(
    [
      {
        version: '0.4.5',
        assets: [
          asset('buff', '214152', ['https://asset.xivstrat.cn/ui/icon/214000/214152_hr1.tex?format=png']),
          asset('buff', '215520', ['buff/215520.webp']),
        ],
      },
      {
        version: '0.5.0',
        assets: [
          asset('buff', '214152', ['buff/214152.webp']),
          asset('buff', '215520', ['buff/215520@0123abcd.webp']),
        ],
      },
    ],
    errors,
  )
  assert.deepEqual(errors, [])
})

test('同版本内允许多个条目共享本版本新引入的版本化物理图标路径', () => {
  const errors: string[] = []
  checkIconImmutability(
    [
      {
        version: '0.4.5',
        assets: [
          asset('role', 'tank', ['pixi/role/tank.png']),
          asset('role', 'healer', ['pixi/role/healer.png']),
          asset('role', 'tank-healer', ['pixi/role/tank.png', 'pixi/role/healer.png']),
          asset('job', 'tank', ['pixi/job/TANK.png']),
        ],
      },
      {
        version: '0.5.0',
        assets: [
          asset('role', 'tank', ['role/tank@1111aaaa.webp']),
          asset('role', 'healer', ['role/healer@2222bbbb.webp']),
          asset('role', 'tank-healer', ['role/tank@1111aaaa.webp', 'role/healer@2222bbbb.webp']),
          asset('job', 'tank', ['role/tank@1111aaaa.webp']),
        ],
      },
    ],
    errors,
  )
  assert.deepEqual(errors, [])
})
