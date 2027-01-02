import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { ASSET_KINDS, createCatalog } from '../../game-assets/src/core.ts'
import { auditCatalog } from '../../game-assets/src/audit.ts'
import { rawRecordsByKind } from '../../game-assets/src/records.ts'
import { buildRegistry, REGISTRY_FORMAT_VERSION } from '../../game-assets/src/registry.ts'
import { MIGRATION_FORMAT_VERSION, validateMigrationManifests } from '../../game-assets/src/migrate.ts'
import type { MigrationManifest } from '../../game-assets/src/migrate.ts'
import { authoredEntries, compileEntries } from '../../encyclopedia/src/index.ts'
import type { CompiledEncyclopediaData } from '../../encyclopedia/src/types.ts'
import { buildIconsBundle } from '../../../scripts/build-icons.ts'

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(packageRoot, '..', '..')
const gameAssetsSrc = path.join(repoRoot, 'packages', 'game-assets', 'src')
const encyclopediaSrc = path.join(repoRoot, 'packages', 'encyclopedia', 'src')
const require = createRequire(import.meta.url)
const tscPath = require.resolve('typescript/bin/tsc')

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function isRemoteUrl(iconPath: string): boolean {
  return iconPath.startsWith('http://') || iconPath.startsWith('https://')
}

interface ReleaseIndex {
  formatVersion: number
  currentVersion: string
  versions: { version: string; registry: string; migration: string }[]
}

const pkg = readJson<{ version: string }>(path.join(packageRoot, 'package.json'))
const index = readJson<ReleaseIndex>(path.join(repoRoot, 'releases', 'index.json'))
if (index.currentVersion !== pkg.version) {
  throw new Error(`releases/index.json 的 currentVersion（${index.currentVersion}）与包版本（${pkg.version}）不一致`)
}

const manifests: MigrationManifest[] = index.versions.map((entry) =>
  readJson<MigrationManifest>(path.join(repoRoot, entry.migration)),
)
const migrationValidation = validateMigrationManifests(manifests)
if (migrationValidation.issues.length > 0) {
  throw new Error(`迁移清单校验失败：\n${migrationValidation.issues.map((issue) => issue.message).join('\n')}`)
}

const auditIssues = auditCatalog()
const auditErrors = auditIssues.filter((issue) => issue.severity === 'error')
if (auditErrors.length > 0) {
  throw new Error(`素材目录自检失败：\n${auditErrors.map((issue) => `${issue.kind}:${issue.key}：${issue.message}`).join('\n')}`)
}

const catalog = createCatalog(rawRecordsByKind)
const encyclopediaBuild = compileEntries({ assets: catalog.listAllAssets(), drafts: authoredEntries })
const encyclopediaErrors = encyclopediaBuild.issues.filter((issue) => issue.severity === 'error')
if (encyclopediaErrors.length > 0) {
  throw new Error(
    `百科编译失败：\n${encyclopediaErrors.map((issue) => `${issue.entryId ? `${issue.entryId}：` : ''}${issue.message}`).join('\n')}`,
  )
}

const encyclopediaData: CompiledEncyclopediaData = {
  formatVersion: 2,
  generator: 'packages/encyclopedia/scripts/build-data.ts',
  entries: encyclopediaBuild.entries,
}

// 生成浏览器安全的派生源码目录 src/generated/（不入库）
const generatedDir = path.join(packageRoot, 'src', 'generated')
fs.rmSync(generatedDir, { recursive: true, force: true })
fs.mkdirSync(path.join(generatedDir, 'game-assets'), { recursive: true })
fs.mkdirSync(path.join(generatedDir, 'encyclopedia'), { recursive: true })

for (const file of ['types.ts', 'kinds.ts', 'icons.ts', 'url.ts', 'core.ts', 'migrate.ts', 'registry.ts']) {
  fs.copyFileSync(path.join(gameAssetsSrc, file), path.join(generatedDir, 'game-assets', file))
}

for (const file of ['types.ts', 'helpers.ts', 'resolve.ts', 'browser.ts']) {
  const source = fs.readFileSync(path.join(encyclopediaSrc, file), 'utf8')
  const rewritten = source
    .replaceAll("from '@mmw-devs/xivstrat-game-assets'", (match) =>
      file === 'helpers.ts' ? "from '../game-assets/core.ts'" : "from '../game-assets/types.ts'",
    )
    .replace(
      /import type \{([^}]+)\} from '\.\.\/game-assets\/types\.ts'/gu,
      "import type {$1} from '../game-assets/types.ts'",
    )
  const finalSource =
    file === 'helpers.ts'
      ? source
          .replace("import { formatAssetRef } from '@mmw-devs/xivstrat-game-assets'", "import { formatAssetRef } from '../game-assets/core.ts'")
          .replace("import type { AssetKind } from '@mmw-devs/xivstrat-game-assets'", "import type { AssetKind } from '../game-assets/types.ts'")
      : rewritten
  fs.writeFileSync(path.join(generatedDir, 'encyclopedia', file), finalSource)
}

for (const kind of ASSET_KINDS) {
  const records = rawRecordsByKind[kind]
  fs.writeFileSync(
    path.join(generatedDir, `catalog-${kind}.ts`),
    `// 由 packages/reference/scripts/build-package.ts 从 data/game-assets/${kind} 生成，不要手工修改。\n` +
      `import type { AssetRecord } from './game-assets/types.ts'\n\n` +
      `export const rawRecords = ${JSON.stringify(records, null, 2)} as const satisfies readonly AssetRecord[]\n`,
  )

  const iconPaths = new Set<string>()
  for (const record of records) {
    for (const icon of record.icons) {
      if (isRemoteUrl(icon)) {
        throw new Error(`发布包不允许包含未迁移的外链图标：${kind}:${record.key} → ${icon}`)
      }
      iconPaths.add(icon)
    }
  }
  const sortedIconPaths = [...iconPaths].sort()
  const entriesSource = sortedIconPaths
    .map((relPath) => `  ${JSON.stringify(relPath)}: new URL(${JSON.stringify(`../icons/files/${relPath}`)}, import.meta.url).href,`)
    .join('\n')
  fs.writeFileSync(
    path.join(generatedDir, `icons-${kind}.ts`),
    `// 由 packages/reference/scripts/build-package.ts 从 data/game-assets/${kind} 生成，不要手工修改。\n` +
      `import type { IconUrlMap } from './game-assets/url.ts'\n\n` +
      `export const iconUrls: IconUrlMap = Object.freeze({\n${entriesSource}\n})\n`,
  )
}

fs.writeFileSync(
  path.join(generatedDir, 'migrations.ts'),
  `// 由 packages/reference/scripts/build-package.ts 从 releases/index.json 生成，不要手工修改。\n` +
    `import type { MigrationManifest } from './game-assets/migrate.ts'\n\n` +
    `export const currentVersion = ${JSON.stringify(index.currentVersion)}\n\n` +
    `export const migrationManifests = ${JSON.stringify(manifests, null, 2)} as const satisfies readonly MigrationManifest[]\n`,
)

fs.writeFileSync(
  path.join(generatedDir, 'encyclopedia-data.ts'),
  `// 由 packages/reference/scripts/build-package.ts 从 data/encyclopedia 与 data/game-assets 生成，不要手工修改。\n` +
    `import type { CompiledEncyclopediaData } from './encyclopedia/types.ts'\n\n` +
    `export const encyclopediaData: CompiledEncyclopediaData = ${JSON.stringify(encyclopediaData, null, 2)} as const satisfies CompiledEncyclopediaData\n`,
)

// 编译 TypeScript 至 dist/
const distDir = path.join(packageRoot, 'dist')
fs.rmSync(distDir, { recursive: true, force: true })
execFileSync(process.execPath, [tscPath, '-p', path.join(packageRoot, 'tsconfig.build.json')], {
  cwd: repoRoot,
  stdio: 'inherit',
})

// tsc 的 rewriteRelativeImportExtensions 只改 JS；发布用的 .d.ts 也把相对 .ts 路径改成 .js。
function rewriteDeclarations(dir: string): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) rewriteDeclarations(full)
    else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      const text = fs.readFileSync(full, 'utf8')
      const rewritten = text.replace(/(\.\.?\/[A-Za-z0-9_./-]+)\.ts(?=['"])/gu, '$1.js')
      if (rewritten !== text) fs.writeFileSync(full, rewritten)
    }
  }
}
rewriteDeclarations(distDir)

// 收集当前版本引用的本地图标到 dist/icons/files/ 并生成 dist/icons/manifest.json
// （不清空整个 dist/icons/，保留 tsc 输出的 dist/icons/*.js 与 *.d.ts）
const iconsResult = buildIconsBundle({
  root: repoRoot,
  outDir: path.join(distDir, 'icons'),
})

const registry = buildRegistry(pkg.version, rawRecordsByKind)
if (registry.formatVersion !== REGISTRY_FORMAT_VERSION) {
  throw new Error('registry formatVersion 不一致')
}

writeJson(path.join(distDir, 'registry.json'), registry)
writeJson(path.join(distDir, 'migrations.json'), {
  formatVersion: MIGRATION_FORMAT_VERSION,
  currentVersion: index.currentVersion,
  manifests,
})
writeJson(path.join(distDir, 'encyclopedia.json'), encyclopediaData)

console.log(
  `构建完成：${pkg.version}，${registry.assets.length} 个素材，${encyclopediaData.entries.length} 条百科词条，${iconsResult.manifest.fileCount} 个图标（${iconsResult.manifest.totalBytes} 字节），${manifests.length} 个历史版本迁移清单 → packages/reference/dist/`,
)
