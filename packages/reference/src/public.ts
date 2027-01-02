// 根入口（兼容默认导出）：契约 + 全量素材目录 + 迁移工具，不拉入图标二进制与百科数据。
export * from './contract.ts'
export * from './catalog/index.ts'
export * from './migrations.ts'
