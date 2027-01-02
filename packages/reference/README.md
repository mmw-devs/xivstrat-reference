# @mmw-devs/xivstrat-reference

XivStrat 的离线优先统一参考数据包，按领域模块通过 `exports` 子路径按需导出契约、素材目录、图标、百科数据与迁移工具。所有图标文件均随 npm 包离线交付，运行时无需访问线上图床。

## 安装

```bash
pnpm add @mmw-devs/xivstrat-reference
```

## 子路径入口

| 子路径 | 说明 |
| --- | --- |
| `@mmw-devs/xivstrat-reference` | 兼容根入口：契约 + 全量素材目录 + 迁移工具（不含图标二进制与百科数据） |
| `./contract` | 纯契约：类型、常量、引用工具、目录与迁移工厂、图标路径与 URL 工具（零大数据） |
| `./catalog` | 全量素材目录与查询函数（含 `getIndicator`） |
| `./catalog/{role,job,buff,action,entity,indicator}` | 按类别拆分的素材目录与查询函数 |
| `./migrations` | 迁移清单与 `migrateRefs` / `migrateJson` |
| `./icons` | 构建期从注册表生成的静态 `iconPath -> URL` 映射（`iconUrls`、`getIconUrl`、`getAssetIconUrls`） |
| `./icons/{role,job,buff,action,entity,indicator}` | 按类别拆分的静态图标映射，打包器仅带入所用类别的图标 |
| `./icons/node` | Node 侧工具：`iconsDir`、`iconManifestPath`、`readIconManifest`、`resolveIconFilePath`、`readIcon` |
| `./icons/manifest.json` | 图标文件数、总字节与逐文件 SHA-256 清单 |
| `./icons/files/*` | 原始图标静态文件 |
| `./encyclopedia` | 编译后的百科数据、索引与浏览器安全解析函数 |
| `./encyclopedia.json` | 原始百科 JSON |
| `./registry.json` | 当前版本完整素材目录快照 |
| `./migrations.json` | 当前版本及全部历史迁移清单 |

## 按需使用示例

### 1. 仅引入契约（零数据体积）

```ts
import { formatAssetRef, parseAssetRef, resolveAssetUrl } from '@mmw-devs/xivstrat-reference/contract'
```

### 2. 浏览器端按类别查询素材与离线图标

```ts
import { getJob } from '@mmw-devs/xivstrat-reference/catalog/job'
import { getAssetIconUrls, getIconUrl } from '@mmw-devs/xivstrat-reference/icons/job'

const pld = getJob('pld')
const urls = pld ? getAssetIconUrls(pld) : undefined // 不存在时返回 undefined，不拼外链
const iconUrl = getIconUrl('pixi/job/PLD.png')
```

### 3. Node / SSG 站点构建期拷贝或读取图标

```ts
import fs from 'node:fs'
import { iconsDir, readIconManifest, resolveIconFilePath } from '@mmw-devs/xivstrat-reference/icons/node'

const manifest = readIconManifest()
const file = resolveIconFilePath('buff/215520.webp')
```

### 4. 百科数据与引用解析

```ts
import { getEntry, resolveBody, entryIndex } from '@mmw-devs/xivstrat-reference/encyclopedia'

const entry = getEntry('concept:shared-damage')
const body = entry ? resolveBody(entry.body, entryIndex) : undefined
```

### 5. 引用迁移

```ts
import { migrateRefs, migrateJson } from '@mmw-devs/xivstrat-reference/migrations'

const result = migrateRefs(['buff:215520'], { fromVersion: '0.4.5' })
```

## 多版本与解耦约定

- 跨库与持久化边界请只保存规范引用 `kind:key`（如 `buff:215520`），不要持久化物理 `iconPath`；渲染侧用同一版本的 `catalog` + `icons` 解析。
- 组件库或中间包建议将 `@mmw-devs/xivstrat-reference` 声明为 `peerDependencies`，避免菱形依赖导致的版本错配。
- `DEFAULT_ASSET_BASE_URL` 已在 `0.5.0` 移除；若 SSG 站点自行托管图标（如拷贝 `iconsDir` 到 `public/icons/`），使用 `resolveAssetUrl(src, '/icons')` 显式传入根路径。
