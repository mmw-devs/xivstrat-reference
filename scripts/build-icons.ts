import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { ASSET_KINDS } from '../packages/game-assets/src/kinds.ts'
import { rawRecordsByKind } from '../packages/game-assets/src/records.ts'
import {
  packageVersion,
  repoRoot,
  serializeJson,
} from './release-lib.ts'

export interface IconBundleFile {
  readonly path: string
  readonly bytes: number
  readonly sha256: string
}

export interface IconBundleManifest {
  readonly formatVersion: number
  readonly version: string
  readonly fileCount: number
  readonly totalBytes: number
  readonly files: readonly IconBundleFile[]
}

export interface BuildIconsBundleOptions {
  readonly root?: string
  readonly outDir?: string
  readonly check?: boolean
}

export interface BuildIconsBundleResult {
  readonly outDir: string
  readonly manifest: IconBundleManifest
  readonly ok: boolean
  readonly errors: readonly string[]
}

function isRemoteUrl(iconPath: string): boolean {
  return iconPath.startsWith('http://') || iconPath.startsWith('https://')
}

function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function resolveInsideDir(baseDir: string, relPath: string): string | undefined {
  const root = path.resolve(baseDir)
  const resolved = path.resolve(root, relPath)
  if (!resolved.startsWith(`${root}${path.sep}`)) return undefined
  return resolved
}

function toPosixPath(relPath: string): string {
  return relPath.split(path.sep).join('/')
}

function walkFiles(dir: string, baseDir: string = dir): string[] {
  const results: string[] = []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, baseDir))
    } else if (entry.isFile()) {
      results.push(toPosixPath(path.relative(baseDir, fullPath)))
    }
  }
  return results
}

/**
 * 收集当前版本素材目录中引用的全部去重本地相对图标路径（跳过 http/https 外链）。
 * 物理存储层只包含当前版本实际引用的文件，不再背负历史快照已淘汰的图标。
 */
export function collectReferencedIconPaths(_root: string = repoRoot): string[] {
  const paths = new Set<string>()

  for (const kind of ASSET_KINDS) {
    for (const record of rawRecordsByKind[kind]) {
      for (const icon of record.icons) {
        if (!isRemoteUrl(icon)) paths.add(icon)
      }
    }
  }

  return [...paths].sort()
}

export function buildIconsBundle(options: BuildIconsBundleOptions = {}): BuildIconsBundleResult {
  const root = path.resolve(options.root ?? repoRoot)
  const iconsDir = path.join(root, 'icons')
  const outDir = path.resolve(options.outDir ?? path.join(root, 'packages', 'reference', 'dist', 'icons'))
  const filesDir = path.join(outDir, 'files')
  const check = options.check ?? false

  const relPaths = collectReferencedIconPaths(root)
  const errors: string[] = []
  const files: IconBundleFile[] = []
  const buffers = new Map<string, Buffer>()

  for (const relPath of relPaths) {
    const sourcePath = resolveInsideDir(iconsDir, relPath)
    if (!sourcePath) {
      errors.push(`图标路径越界：${relPath}`)
      continue
    }
    let stat: fs.Stats
    try {
      stat = fs.statSync(sourcePath)
    } catch {
      errors.push(`缺少图标文件：icons/${relPath}`)
      continue
    }
    if (!stat.isFile()) {
      errors.push(`图标路径不是普通文件：icons/${relPath}`)
      continue
    }
    const content = fs.readFileSync(sourcePath)
    buffers.set(relPath, content)
    files.push({
      path: relPath,
      bytes: content.byteLength,
      sha256: sha256Hex(content),
    })
  }

  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0)
  const manifest: IconBundleManifest = {
    formatVersion: 1,
    version: packageVersion(root),
    fileCount: files.length,
    totalBytes,
    files,
  }

  if (errors.length > 0) {
    if (!check) {
      throw new Error(`图标产物构建失败：\n${errors.map((err) => `  - ${err}`).join('\n')}`)
    }
    return { outDir, manifest, ok: false, errors }
  }

  const expectedManifestText = serializeJson(manifest)
  const manifestPath = path.join(outDir, 'manifest.json')

  if (check) {
    if (!fs.existsSync(outDir) || !fs.statSync(outDir).isDirectory()) {
      errors.push(`输出目录不存在：${outDir}`)
      return { outDir, manifest, ok: false, errors }
    }
    if (!fs.existsSync(manifestPath)) {
      errors.push(`缺少清单文件：${manifestPath}`)
    } else {
      const actualManifestText = fs.readFileSync(manifestPath, 'utf8')
      if (actualManifestText !== expectedManifestText) {
        errors.push('manifest.json 与根据源数据重新计算的结果不一致')
      }
    }

    const expectedSet = new Set(files.map((file) => file.path))
    if (!fs.existsSync(filesDir) || !fs.statSync(filesDir).isDirectory()) {
      errors.push(`图标文件目录不存在：${filesDir}`)
      return { outDir, manifest, ok: false, errors }
    }
    for (const file of files) {
      const targetPath = resolveInsideDir(filesDir, file.path)
      if (!targetPath || !fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
        errors.push(`产物缺少图标文件：${file.path}`)
        continue
      }
      const actualHash = sha256Hex(fs.readFileSync(targetPath))
      if (actualHash !== file.sha256) {
        errors.push(`产物图标哈希不一致：${file.path}`)
      }
    }

    const actualFiles = walkFiles(filesDir)
    for (const actualRel of actualFiles) {
      if (!expectedSet.has(actualRel)) {
        errors.push(`产物存在清单外的多余文件：${actualRel}`)
      }
    }

    return { outDir, manifest, ok: errors.length === 0, errors }
  }

  // 只重建 files/ 并覆写 manifest.json，保留 outDir 中由 tsc 生成的 *.js / *.d.ts 入口模块。
  fs.mkdirSync(outDir, { recursive: true })
  fs.rmSync(filesDir, { recursive: true, force: true })
  fs.mkdirSync(filesDir, { recursive: true })
  for (const file of files) {
    const content = buffers.get(file.path)
    if (!content) continue
    const targetPath = path.join(filesDir, file.path)
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    fs.writeFileSync(targetPath, content)
  }
  fs.writeFileSync(manifestPath, expectedManifestText)

  return { outDir, manifest, ok: true, errors: [] }
}

function printHelp(): void {
  console.log(`用法：node --import tsx scripts/build-icons.ts [选项]

选项：
  --out <路径>  指定输出目录（默认 packages/reference/dist/icons）
  --check       校验输出目录与清单是否与源数据完全一致
  --help        显示这段说明`)
}

function main(): void {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    printHelp()
    return
  }

  const check = args.includes('--check')
  let outDir: string | undefined
  const outFlagIndex = args.indexOf('--out')
  if (outFlagIndex !== -1) {
    const value = args[outFlagIndex + 1]
    if (!value) {
      console.error('--out 需要一个目录路径')
      process.exitCode = 2
      return
    }
    outDir = path.resolve(value)
  }

  try {
    const result = buildIconsBundle({ outDir, check })
    if (!result.ok) {
      console.error('图标产物校验失败：')
      for (const err of result.errors) {
        console.error(`  - ${err}`)
      }
      process.exitCode = 1
      return
    }
    const action = check ? '校验通过' : '已生成'
    console.log(
      `图标产物${action}：${result.outDir}（${result.manifest.fileCount} 个文件，${result.manifest.totalBytes} 字节）`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : ''
if (entryUrl === import.meta.url) {
  main()
}
