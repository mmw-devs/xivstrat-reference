// 纯契约入口：类型、常量、引用工具、目录与迁移工厂、图标路径与 URL 工具；不含大体积数据。
export * from './generated/game-assets/core.ts'
export * from './generated/game-assets/migrate.ts'
export * from './generated/game-assets/registry.ts'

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
