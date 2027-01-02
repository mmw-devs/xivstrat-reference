import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { rawRecordsByKind } from '../packages/game-assets/src/records.ts'
import { buildRegistry, REGISTRY_FORMAT_VERSION } from '../packages/game-assets/src/registry.ts'
import {
  MIGRATION_FORMAT_VERSION,
  validateManifestShape,
  validateMigrationManifests,
  validateReleaseMigration,
} from '../packages/game-assets/src/migrate.ts'
import { formatAssetRef } from '../packages/game-assets/src/core.ts'
import { isVersionedIconPath } from '../packages/game-assets/src/icons.ts'
import type { MigrationManifest } from '../packages/game-assets/src/migrate.ts'
import type { Asset } from '../packages/game-assets/src/types.ts'
import {
  compareSemver,
  isSemver,
  packageVersion,
  readJson,
  readReleaseIndex,
  readReleaseMigration,
  readReleaseRegistry,
  repoRoot,
  sha256,
  type RegistryFile,
} from './release-lib.ts'

function parseArgs(argv: string[]): { release: boolean; tag?: string } {
  const result: { release: boolean; tag?: string } = { release: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg === '--release') result.release = true
    else if (arg === '--tag') {
      result.tag = argv[i + 1]
      i += 1
    } else if (arg?.startsWith('--tag=')) result.tag = arg.slice('--tag='.length)
    else throw new Error(`未知参数：${String(arg)}`)
  }
  return result
}

function gitTagExists(tag: string): boolean {
  try {
    execFileSync('git', ['-C', repoRoot, 'rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

function gitShow(tag: string, file: string): string {
  return execFileSync('git', ['-C', repoRoot, 'show', `${tag}:${file}`], { encoding: 'utf8' })
}

function checkRegistryShape(registry: RegistryFile, version: string, errors: string[]): void {
  if (registry.formatVersion !== REGISTRY_FORMAT_VERSION) errors.push(`${version}: registry.formatVersion 必须是 ${REGISTRY_FORMAT_VERSION}`)
  if (registry.package !== '@mmw-devs/xivstrat-reference') errors.push(`${version}: registry.package 不正确：${String(registry.package)}`)
  if (registry.version !== version) errors.push(`${version}: registry.version 不一致：${String(registry.version)}`)
  if (!Array.isArray(registry.assets)) {
    errors.push(`${version}: registry.assets 必须是数组`)
    return
  }
  const seen = new Set<string>()
  for (const asset of registry.assets) {
    if (!asset || typeof asset !== 'object') {
      errors.push(`${version}: registry.assets 含非法条目`)
      continue
    }
    if (asset.kind !== 'role' && asset.kind !== 'job' && asset.kind !== 'buff' && asset.kind !== 'action' && asset.kind !== 'entity' && asset.kind !== 'indicator') {
      errors.push(`${version}: 未知类别：${String(asset.kind)}（${String(asset.key)}）`)
      continue
    }
    let ref: string
    try {
      ref = formatAssetRef(asset.kind, asset.key)
    } catch (error) {
      errors.push(`${version}: ${String(error)}`)
      continue
    }
    if (seen.has(ref)) errors.push(`${version}: 素材引用重复：${ref}`)
    seen.add(ref)
    if (!Array.isArray(asset.icons) || asset.icons.length === 0) errors.push(`${version}: ${ref} 没有图标`)
    if (typeof asset.icon !== 'string' || asset.icon !== asset.icons[0]) errors.push(`${version}: ${ref} 的 icon 不是 icons[0]`)
  }
}

function isRemoteIconUrl(icon: string): boolean {
  return icon.startsWith('http://') || icon.startsWith('https://')
}

function listTagIconBlobs(tag: string): Map<string, string> {
  const output = execFileSync('git', ['-C', repoRoot, 'ls-tree', '-r', tag, '--', 'icons'], {
    encoding: 'utf8',
  })
  const blobs = new Map<string, string>()
  for (const line of output.split('\n')) {
    if (!line.trim()) continue
    const match = /^\d+\s+blob\s+([0-9a-f]+)\ticons\/(.+)$/u.exec(line)
    if (!match) continue
    const hash = match[1]
    const relPath = match[2]
    if (hash && relPath) blobs.set(relPath, hash)
  }
  return blobs
}

function listWorkingIconBlobs(root: string): Map<string, string> {
  const iconsDir = path.join(root, 'icons')
  const blobs = new Map<string, string>()
  if (!fs.existsSync(iconsDir)) return blobs
  const files: string[] = []
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) files.push(full)
    }
  }
  walk(iconsDir)
  for (const full of files.sort()) {
    const relPath = path.relative(iconsDir, full).split(path.sep).join('/')
    const hash = execFileSync('git', ['hash-object', full], { encoding: 'utf8' }).trim()
    blobs.set(relPath, hash)
  }
  return blobs
}

/**
 * 图标路径-内容不可变检查：
 * 1. 允许多个素材描述合法共享同一个已发布的物理图标路径；
 * 2. 允许在新版本中把已被替换的旧路径移出 icons[]（旧版本由不可变 npm 包与 Git 标签保留）；
 * 3. 同一物理路径一旦在历史标签中发布，其内容（git blob 哈希）不得改变；
 * 4. 已有本地图标的素材若新增此前从未发布过的本地图标路径，新路径必须是带内容哈希的版本化路径。
 */
export function checkIconImmutability(
  versions: { version: string; assets: readonly Asset[]; iconBlobs?: ReadonlyMap<string, string> }[],
  errors: string[],
  currentIconBlobs?: ReadonlyMap<string, string>,
): void {
  const publishedLocalPaths = new Set<string>()
  const publishedBlobByPath = new Map<string, { version: string; hash: string }>()

  for (const [index, release] of versions.entries()) {
    if (release.iconBlobs) {
      for (const [relPath, hash] of release.iconBlobs) {
        const prevBlob = publishedBlobByPath.get(relPath)
        if (prevBlob && prevBlob.hash !== hash) {
          errors.push(
            `${release.version}: 已发布图标路径 icons/${relPath} 的内容与 ${prevBlob.version} 不一致（禁止原地覆盖已发布图标）`,
          )
        } else if (!prevBlob) {
          publishedBlobByPath.set(relPath, { version: release.version, hash })
        }
      }
    }

    if (index > 0) {
      const prevRelease = versions[index - 1]
      const prevByRef = new Map(prevRelease?.assets.map((asset) => [formatAssetRef(asset.kind, asset.key), asset]))
      const releaseOwnedVersionedPaths = new Set<string>()
      for (const asset of release.assets) {
        for (const icon of asset.icons) {
          if (!isRemoteIconUrl(icon) && isVersionedIconPath(asset.kind, asset.key, icon)) {
            releaseOwnedVersionedPaths.add(icon)
          }
        }
      }
      for (const asset of release.assets) {
        const ref = formatAssetRef(asset.kind, asset.key)
        const prev = prevByRef.get(ref)
        if (!prev) continue
        const prevHadLocal = prev.icons.some((icon) => !isRemoteIconUrl(icon))
        if (!prevHadLocal) continue
        for (const icon of asset.icons) {
          if (isRemoteIconUrl(icon)) continue
          if (prev.icons.includes(icon)) continue
          if (publishedLocalPaths.has(icon) || releaseOwnedVersionedPaths.has(icon)) {
            // 注册表轻量冗余：允许多个描述共享已发布或同版本自有的版本化物理图标文件。
            continue
          }
          if (!isVersionedIconPath(asset.kind, asset.key, icon)) {
            errors.push(
              `${release.version}: ${ref} 的图标已变化且新增了未发布的本地路径（${icon}）；应使用 <类别>/<内容键>@<内容哈希>.webp`,
            )
          }
        }
      }
    }

    for (const asset of release.assets) {
      for (const icon of asset.icons) {
        if (!isRemoteIconUrl(icon)) publishedLocalPaths.add(icon)
      }
    }
  }

  if (currentIconBlobs) {
    for (const [relPath, hash] of currentIconBlobs) {
      const prevBlob = publishedBlobByPath.get(relPath)
      if (prevBlob && prevBlob.hash !== hash) {
        errors.push(
          `当前工作区: 已发布图标路径 icons/${relPath} 的内容与 ${prevBlob.version} 不一致（禁止原地覆盖已发布图标，请使用 @<内容哈希>.webp 新路径）`,
        )
      }
    }
  }
}

function main(): void {
  const args = parseArgs(process.argv.slice(2))
  const errors: string[] = []
  const indexPath = path.join(repoRoot, 'releases', 'index.json')
  if (!fs.existsSync(indexPath)) {
    errors.push('缺少 releases/index.json')
    console.error(errors.join('\n'))
    process.exit(1)
  }
  const index = readReleaseIndex(repoRoot)
  if (index.formatVersion !== 1) errors.push('releases/index.json 的 formatVersion 必须是 1')
  const pkgVersion = packageVersion(repoRoot)
  const encyclopediaPkg = readJson<{ dependencies?: Record<string, string> }>(
    path.join(repoRoot, 'packages', 'encyclopedia', 'package.json'),
  )
  const refDep = encyclopediaPkg.dependencies?.['@mmw-devs/xivstrat-game-assets']
  if (refDep !== 'workspace:*') {
    errors.push(
      'packages/encyclopedia/package.json 对 @mmw-devs/xivstrat-game-assets 的依赖应为 workspace:*',
    )
  }
  if (index.versions.length === 0) errors.push('releases/index.json 至少应包含一个版本')
  if (index.currentVersion !== pkgVersion) {
    errors.push(`releases/index.json 的 currentVersion（${index.currentVersion}）与包版本（${pkgVersion}）不一致`)
  }
  const releases: {
    version: string
    assets: readonly Asset[]
    manifest: MigrationManifest
    iconBlobs?: ReadonlyMap<string, string>
  }[] = []
  const manifests: MigrationManifest[] = []
  let previousVersion: string | undefined
  for (const entry of index.versions) {
    if (!isSemver(entry.version)) errors.push(`非法 semver：${entry.version}`)
    if (entry.tag !== `v${entry.version}`) errors.push(`${entry.version}: tag 必须是 v${entry.version}`)
    if (previousVersion !== undefined && compareSemver(entry.version, previousVersion) <= 0) {
      errors.push(`${entry.version}: 版本号必须严格大于上一版本 ${previousVersion}`)
    }
    previousVersion = entry.version
    const registryPath = path.join(repoRoot, entry.registry)
    const migrationPath = path.join(repoRoot, entry.migration)
    if (entry.registry !== `releases/v${entry.version}/registry.json`) {
      errors.push(`${entry.version}: registry 路径必须是 releases/v${entry.version}/registry.json`)
    }
    if (entry.migration !== `releases/v${entry.version}/migration.json`) {
      errors.push(`${entry.version}: migration 路径必须是 releases/v${entry.version}/migration.json`)
    }
    if (!fs.existsSync(registryPath)) {
      errors.push(`${entry.version}: 缺少 ${entry.registry}`)
      continue
    }
    if (!fs.existsSync(migrationPath)) {
      errors.push(`${entry.version}: 缺少 ${entry.migration}`)
      continue
    }
    const registryText = fs.readFileSync(registryPath, 'utf8')
    const migrationText = fs.readFileSync(migrationPath, 'utf8')
    if (sha256(registryText) !== entry.registrySha256) {
      errors.push(`${entry.version}: ${entry.registry} 的 sha256 与 index 记录不一致（已发布文件被修改？）`)
    }
    if (sha256(migrationText) !== entry.migrationSha256) {
      errors.push(`${entry.version}: ${entry.migration} 的 sha256 与 index 记录不一致（已发布文件被修改？）`)
    }
    const registry = JSON.parse(registryText) as RegistryFile
    const manifest = JSON.parse(migrationText) as MigrationManifest
    checkRegistryShape(registry, entry.version, errors)
    if (manifest.formatVersion !== MIGRATION_FORMAT_VERSION) {
      errors.push(`${entry.version}: migration.formatVersion 必须是 ${MIGRATION_FORMAT_VERSION}`)
    }
    if (manifest.toVersion !== entry.version) {
      errors.push(`${entry.version}: migration.toVersion 不一致：${String(manifest.toVersion)}`)
    }
    for (const issue of validateManifestShape(manifest)) errors.push(`${entry.version}: ${issue.message}`)
    let iconBlobs: ReadonlyMap<string, string> | undefined
    if (entry.tag && gitTagExists(entry.tag)) {
      try {
        if (gitShow(entry.tag, entry.registry) !== registryText) {
          errors.push(`${entry.version}: ${entry.tag} 标签里的 ${entry.registry} 与当前文件不一致（已发布版本不可修改）`)
        }
        if (gitShow(entry.tag, entry.migration) !== migrationText) {
          errors.push(`${entry.version}: ${entry.tag} 标签里的 ${entry.migration} 与当前文件不一致（已发布版本不可修改）`)
        }
        iconBlobs = listTagIconBlobs(entry.tag)
      } catch (error) {
        errors.push(`${entry.version}: 无法读取标签 ${entry.tag} 中的发布文件：${String(error)}`)
      }
    }
    releases.push({ version: entry.version, assets: registry.assets, manifest, iconBlobs })
    manifests.push(manifest)
  }
  const validation = validateMigrationManifests(manifests)
  for (const issue of validation.issues) errors.push(`迁移清单链：${issue.message}`)
  if (validation.chain.length === manifests.length) {
    for (const [index, manifest] of manifests.entries()) {
      const expectedFrom = index === 0 ? null : manifests[index - 1]?.toVersion
      if (manifest.fromVersion !== expectedFrom) {
        errors.push(`${manifest.toVersion}: fromVersion 应为 ${String(expectedFrom)}，实际为 ${String(manifest.fromVersion)}`)
      }
    }
  }
  for (let i = 1; i < releases.length; i += 1) {
    const prev = releases[i - 1]
    const next = releases[i]
    if (!prev || !next) continue
    for (const error of validateReleaseMigration(prev.assets, next.assets, next.manifest)) {
      errors.push(`${prev.version} → ${next.version}: ${error}`)
    }
  }
  checkIconImmutability(releases, errors, listWorkingIconBlobs(repoRoot))

  const latest = releases[releases.length - 1]
  if (args.release) {
    const tag = args.tag ?? `v${pkgVersion}`
    if (tag !== `v${pkgVersion}`) errors.push(`发布标签 ${tag} 与包版本 ${pkgVersion} 不一致（应为 v${pkgVersion}）`)
    if (!latest) {
      errors.push('没有可发布的版本记录')
    } else {
      if (latest.version !== pkgVersion) {
        errors.push(`发布版本 ${pkgVersion} 没有对应的已提交发布记录（最新记录是 ${latest.version}）；请先运行 release:prepare`)
      }
      const expected = buildRegistry(pkgVersion, rawRecordsByKind)
      if (!isDeepStrictEqual(latest.assets, expected.assets)) {
        errors.push(
          `当前 data/game-assets 与 ${latest.version} 发布快照不一致；请重新运行 release:prepare 并提交更新后的发布记录`,
        )
      }
      if (latest.manifest.toVersion !== pkgVersion) {
        errors.push(`最新迁移清单不是发布版本 ${pkgVersion} 的清单`)
      }
    }
  }

  if (errors.length > 0) {
    console.error(`发布记录校验失败，共 ${errors.length} 个问题：`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  const auto = manifests.reduce((sum, manifest) => sum + manifest.entries.filter((entry) => entry.autoRewritable).length, 0)
  const manual = manifests.reduce((sum, manifest) => sum + manifest.entries.filter((entry) => !entry.autoRewritable).length, 0)
  console.log(
    `发布记录校验通过：${releases.length} 个版本（当前 ${index.currentVersion}），迁移条目 ${auto} 条自动 / ${manual} 条手工，${args.release ? '发布模式' : '日常检查模式'}`,
  )
}

const entryUrl = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (entryUrl === import.meta.url) {
  main()
}
