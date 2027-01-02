import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import {
  ASSET_KINDS,
  allAssets,
  currentVersion,
  getAsset,
  getAssetByIdentifier,
  getIndicator,
  listAllAssets,
  migrateJson,
  migrateRefs,
  migrationManifests,
} from '@mmw-devs/xivstrat-reference'
import * as contract from '@mmw-devs/xivstrat-reference/contract'
import * as catalog from '@mmw-devs/xivstrat-reference/catalog'
import * as roleCatalog from '@mmw-devs/xivstrat-reference/catalog/role'
import * as jobCatalog from '@mmw-devs/xivstrat-reference/catalog/job'
import * as buffCatalog from '@mmw-devs/xivstrat-reference/catalog/buff'
import * as actionCatalog from '@mmw-devs/xivstrat-reference/catalog/action'
import * as entityCatalog from '@mmw-devs/xivstrat-reference/catalog/entity'
import * as indicatorCatalog from '@mmw-devs/xivstrat-reference/catalog/indicator'
import * as migrations from '@mmw-devs/xivstrat-reference/migrations'
import * as icons from '@mmw-devs/xivstrat-reference/icons'
import * as roleIcons from '@mmw-devs/xivstrat-reference/icons/role'
import * as jobIcons from '@mmw-devs/xivstrat-reference/icons/job'
import * as buffIcons from '@mmw-devs/xivstrat-reference/icons/buff'
import * as actionIcons from '@mmw-devs/xivstrat-reference/icons/action'
import * as entityIcons from '@mmw-devs/xivstrat-reference/icons/entity'
import * as indicatorIcons from '@mmw-devs/xivstrat-reference/icons/indicator'
import * as iconsNode from '@mmw-devs/xivstrat-reference/icons/node'
import * as encyclopedia from '@mmw-devs/xivstrat-reference/encyclopedia'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distRoot = path.join(packageRoot, 'dist')
const repoRoot = path.resolve(packageRoot, '../..')
const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')) as {
  version: string
  exports: Record<string, unknown>
}
const releaseIndex = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'releases/index.json'), 'utf8'),
) as { versions: readonly unknown[] }

function collectModuleGraph(entryFile: string): Set<string> {
  const visited = new Set<string>()
  const queue = [entryFile]
  const importPattern = /(?:from\s*|import\s*\(\s*)['"](\.[^'"]+)['"]/gu
  while (queue.length > 0) {
    const file = queue.pop() as string
    if (visited.has(file)) continue
    visited.add(file)
    const source = fs.readFileSync(file, 'utf8')
    assert.ok(!/from\s*['"]node:/.test(source), `${path.relative(distRoot, file)} 引入了 node: 模块`)
    assert.ok(!/import\s*\(\s*['"]node:/.test(source), `${path.relative(distRoot, file)} 动态引入了 node: 模块`)
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1] as string
      const resolved = path.resolve(path.dirname(file), specifier)
      assert.ok(fs.existsSync(resolved), `${path.relative(distRoot, file)} 的导入不存在：${specifier}`)
      queue.push(resolved)
    }
  }
  return visited
}

function sha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

test('根入口与领域子入口导出完整且与当前版本一致', () => {
  assert.equal(currentVersion, pkg.version)
  assert.ok(allAssets.length >= 200)
  assert.equal(allAssets.length, ASSET_KINDS.reduce((sum, kind) => sum + catalog.rawRecordsByKind[kind].length, 0))
  assert.equal(listAllAssets().length, allAssets.filter((asset) => asset.status === 'active').length)
  assert.equal(getAsset('role', 'tank')?.name, 'T')
  assert.equal(getAssetByIdentifier('role:tank')?.key, 'tank')
  assert.equal(getIndicator('waymark-1')?.icon, 'indicator/waymark-1.webp')
  assert.equal(catalog.allAssets.length, allAssets.length)
  assert.equal(migrations.currentVersion, pkg.version)
  assert.equal(migrationManifests.length, releaseIndex.versions.length)
  assert.equal('DEFAULT_ASSET_BASE_URL' in contract, false)
  assert.equal(contract.resolveAssetUrl('buff/215520.webp', '/icons'), '/icons/buff/215520.webp')

  const perKind = {
    role: roleCatalog,
    job: jobCatalog,
    buff: buffCatalog,
    action: actionCatalog,
    entity: entityCatalog,
    indicator: indicatorCatalog,
  }
  for (const kind of ASSET_KINDS) {
    assert.equal(perKind[kind].kind, kind)
    assert.ok(perKind[kind].allAssets.length > 0)
    assert.equal(perKind[kind].listAssets().length, catalog.listAssets(kind).length)
  }

  assert.equal(encyclopedia.encyclopediaData.formatVersion, 2)
  assert.equal(encyclopedia.entries.length, encyclopedia.encyclopediaData.entries.length)
  assert.ok(encyclopedia.getEntry('concept:shared-damage'))
  assert.ok(encyclopedia.getEntry('buff:215520'))
})

test('当前版本迁移幂等；未知版本返回可读问题', () => {
  assert.deepEqual(migrateRefs(['role:tank'], { fromVersion: currentVersion }), {
    refs: ['role:tank'],
    changes: [],
    issues: [],
  })
  const unknown = migrateRefs(['role:tank'], { fromVersion: '0.2.0' })
  assert.deepEqual(unknown.refs, ['role:tank'])
  assert.equal(unknown.issues[0]?.code, 'unknown-version')
  const json = migrateJson({ ref: 'role:tank', nested: ['role:none'] }, { fromVersion: currentVersion })
  assert.equal(json.value.ref, 'role:tank')
  assert.deepEqual(json.issues, [])
})

test('所有浏览器入口零 node: 依赖，且各子路径严格隔离', () => {
  const rootGraph = [...collectModuleGraph(path.join(distRoot, 'public.js'))].map((f) =>
    path.relative(distRoot, f).split(path.sep).join('/'),
  )
  assert.ok(rootGraph.every((f) => !f.startsWith('icons/') && !f.includes('encyclopedia')))

  const contractGraph = [...collectModuleGraph(path.join(distRoot, 'contract.js'))].map((f) =>
    path.relative(distRoot, f).split(path.sep).join('/'),
  )
  assert.ok(
    contractGraph.every(
      (f) => !f.includes('catalog-') && !f.startsWith('icons/') && !f.includes('generated/icons-') && !f.includes('encyclopedia'),
    ),
  )

  for (const entry of ['catalog/index.js', 'migrations.js', 'icons/index.js', 'encyclopedia.js']) {
    collectModuleGraph(path.join(distRoot, entry))
  }

  for (const kind of ASSET_KINDS) {
    const catGraph = [...collectModuleGraph(path.join(distRoot, 'catalog', `${kind}.js`))].map((f) =>
      path.relative(distRoot, f).split(path.sep).join('/'),
    )
    for (const other of ASSET_KINDS) {
      if (other !== kind) {
        assert.ok(
          catGraph.every((f) => !f.endsWith(`catalog-${other}.js`)),
          `catalog/${kind} 不应引入 catalog-${other}.js`,
        )
      }
    }

    const iconGraph = [...collectModuleGraph(path.join(distRoot, 'icons', `${kind}.js`))].map((f) =>
      path.relative(distRoot, f).split(path.sep).join('/'),
    )
    for (const other of ASSET_KINDS) {
      if (other !== kind) {
        assert.ok(
          iconGraph.every((f) => !f.endsWith(`icons-${other}.js`)),
          `icons/${kind} 不应引入 icons-${other}.js`,
        )
      }
    }
  }
})

test('全部素材图标均已离线化，映射 URL、Node 读取与清单 SHA-256 完全一致', () => {
  const manifest = iconsNode.readIconManifest()
  assert.equal(manifest.formatVersion, 1)
  assert.equal(manifest.version, currentVersion)
  const manifestMap = new Map(manifest.files.map((item) => [item.path, item]))

  const perKindIcons = {
    role: roleIcons,
    job: jobIcons,
    buff: buffIcons,
    action: actionIcons,
    entity: entityIcons,
    indicator: indicatorIcons,
  }

  for (const asset of allAssets) {
    for (const iconPath of asset.icons) {
      assert.ok(!iconPath.startsWith('http://') && !iconPath.startsWith('https://'), `仍含外链图标：${asset.kind}:${asset.key} → ${iconPath}`)
      const url = icons.getIconUrl(iconPath)
      assert.ok(url?.startsWith('file://'), `缺少图标静态 URL：${iconPath}`)
      const kindUrl = perKindIcons[asset.kind].getIconUrl(iconPath)
      assert.equal(kindUrl, url)
      const resolvedPath = fileURLToPath(url as string)
      const nodePath = iconsNode.resolveIconFilePath(iconPath)
      assert.equal(nodePath, resolvedPath)
      const content = iconsNode.readIcon(iconPath)
      assert.ok(content)
      const record = manifestMap.get(iconPath)
      assert.ok(record, `清单缺少 ${iconPath}`)
      assert.equal(content.byteLength, record.bytes)
      assert.equal(sha256(content), record.sha256)
    }
    const urls = icons.getAssetIconUrls(asset)
    assert.equal(urls?.length, asset.icons.length)
  }

  assert.equal(icons.getIconUrl('not-exist.webp'), undefined)
  assert.equal(iconsNode.resolveIconFilePath('not-exist.webp'), undefined)
  assert.equal(iconsNode.resolveIconFilePath('../package.json'), undefined)
  assert.equal(iconsNode.readIcon('../package.json'), undefined)
})

test('发布包不含 dist/data/ 冗余目录，且 exports 目标全部存在', () => {
  assert.equal(fs.existsSync(path.join(distRoot, 'data')), false)

  for (const [subpath, target] of Object.entries(pkg.exports)) {
    if (subpath.includes('*')) continue
    if (typeof target === 'string') {
      assert.ok(fs.existsSync(path.join(packageRoot, target)), `exports["${subpath}"] 不存在：${target}`)
      continue
    }
    if (target && typeof target === 'object') {
      for (const file of Object.values(target as Record<string, string>)) {
        assert.ok(fs.existsSync(path.join(packageRoot, file)), `exports["${subpath}"] 不存在：${file}`)
      }
    }
  }

  const registry = JSON.parse(fs.readFileSync(path.join(distRoot, 'registry.json'), 'utf8')) as {
    formatVersion: number
    package: string
    version: string
    assets: unknown[]
  }
  assert.equal(registry.formatVersion, 1)
  assert.equal(registry.package, '@mmw-devs/xivstrat-reference')
  assert.equal(registry.version, currentVersion)
  assert.equal(registry.assets.length, allAssets.length)

  const encJson = JSON.parse(fs.readFileSync(path.join(distRoot, 'encyclopedia.json'), 'utf8')) as {
    formatVersion: number
    entries: unknown[]
  }
  assert.equal(encJson.formatVersion, 2)
  assert.equal(encJson.entries.length, encyclopedia.entries.length)
})
