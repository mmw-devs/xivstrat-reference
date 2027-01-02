# xivstrat-reference

这是 XivStrat 的资料仓库，维护游戏素材目录、图标与百科词条，并统一打包发布唯一离线优先 npm 包 `@mmw-devs/xivstrat-reference`（位于 `packages/reference/`）。

从 `v0.5.0` 起，仓库收敛为**单一交付渠道、单一版本线、领域模块化交付**：
- 契约、素材目录（含 6 个按类别子入口）、离线图标与 SHA-256 清单、编译后百科数据与迁移清单在同一版本中随 npm 包发布；
- 所有素材图标均已离线化并随包提供构建期派生静态映射（浏览器端零硬编码路径、按需打包）与 Node 侧读取入口；
- GitHub Release 仅作发版记录与版本链接，不再上传 JSON 附件；过渡期 GitHub Pages 图床工作流与 `release-manifest.json` 已退役。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `data/game-assets/` | 游戏素材目录的源数据：每条目一个 JSON 文件 |
| `data/encyclopedia/` | 百科人工词条的源数据：独立词条与素材词条补充，每条一个 JSON 文件 |
| `icons/` | 去重后的本地物理图标文件（WebP/PNG） |
| `rules/` | 只减不增的旧图标路径允许名单 |
| `schemas/` | 素材记录与百科词条文件的 JSON 结构定义 |
| `packages/game-assets/` | 私有内部包 `@mmw-devs/xivstrat-game-assets`：查询逻辑、自检、预览与新增骨架脚本 |
| `packages/encyclopedia/` | 私有内部包 `@mmw-devs/xivstrat-encyclopedia`：百科词条编译、校验、浏览页与本地编辑器 |
| `packages/reference/` | 唯一对外发布包 `@mmw-devs/xivstrat-reference`：聚合契约、素材目录、图标、百科与迁移工具 |
| `releases/` | 素材目录的发布快照与迁移清单，按版本目录保存，发布后不再修改 |
| `scripts/prepare-release.ts` | 对比上一版快照，生成当前版本的目录快照与迁移清单 |
| `scripts/release-lib.ts`、`scripts/check-releases.ts` | 发布快照的读取、校验、迁移链与图标路径-内容不可变检查 |
| `scripts/build-icons.ts` | 收集当前版本引用的去重本地 `icons/` 文件到 `packages/reference/dist/icons/files/` 并生成 `manifest.json` |
| `docs/reference-workflow.md` | 资料提交、整理、评审与发布规范 |
| `.github/workflows/ci.yml` | 每个提交请求与主干推送的离线校验 |
| `.github/workflows/release.yml` | 发布 `@mmw-devs/xivstrat-reference` 到 npm、创建发版记录并通知攻略站 |

## 本地命令

环境要求：Node.js ≥ 24，使用 pnpm（锁定于 `package.json` 的 `packageManager`：`pnpm@10.33.0`）。

```bash
pnpm install --frozen-lockfile
pnpm run check                  # 结构校验 + 类型检查 + 三个包全部测试 + 图标产物与发布快照校验（完全离线）
pnpm run check:schemas          # 只校验源数据文件的 JSON 结构
pnpm run assets:check           # 只跑素材目录自检
pnpm run assets:new -- --kind=buff --key=215520 --source-ref=<依据>  # 新建素材 JSON 骨架
pnpm run build:reference        # 构建聚合发布包 packages/reference/dist/（含图标与百科）
pnpm run build:encyclopedia     # 生成 packages/encyclopedia/dist/encyclopedia.json
pnpm run build:icons            # 收集并打包当前版本图标与 manifest.json 到 packages/reference/dist/icons/
pnpm run check:icons-bundle     # 校验图标产物与当前源数据是否完全一致
pnpm run release:prepare        # 生成当前版本 releases/v<版本>/{registry,migration}.json
pnpm run check:releases         # 校验发布快照、迁移链与图标路径-内容不可变规则
pnpm run preview:assets         # 生成素材目录离线浏览页
pnpm run preview:encyclopedia   # 生成百科浏览页
pnpm run encyclopedia:editor    # 启动本地百科词条编辑器（127.0.0.1:4310）
```

`pnpm run check:icons -- --base-url <地址>`（或设置 `GAME_ASSETS_BASE_URL`）可按需联网检查外部镜像可达性；它不属于必过校验。生成物（`dist/`、`packages/reference/src/generated/`、`catalog.html`、`encyclopedia.html`）不入库，不要手工修改；`releases/` 下的快照与迁移清单需要入库，但写入后不能修改。

## 提交与发布

- 本仓库使用双分支发布模型，默认分支为 `develop`：`develop` 与 `main` 均已启用分支保护（强制通过 PR、必过 `verify` 检查、禁止强推与删除、管理员同样受约束）。
- 日常改动（素材目录、百科词条、工具与规则）从 `develop` 切出功能分支，通过 PR 合入 `develop`（采用 Squash / Rebase 合并以保持线性历史）。素材目录与百科词条的改动分开提交。
- 准备发布新版本时：在 `develop`（或 `release/v<版本>`）提升 `packages/reference/package.json` 的版本号，运行 `pnpm run release:prepare` 生成 `releases/v<版本>/` 快照与迁移清单，连同改动合入 `develop`。
- 通过 `develop → main` 发布 PR（Merge Commit 合入 `main`）后，`release.yml` 自动运行校验、发布 `@mmw-devs/xivstrat-reference` 到 npm（Trusted Publishing / OIDC）、创建仅作发版记录的 GitHub Release，并在配置了 `SITE_DISPATCH_TOKEN` 时向攻略站发送 `reference-release` 事件。

模块子路径、图标映射用法与多版本约定见 [聚合发布包说明](packages/reference/README.md)；完整流程与规则见 [资料提交与整理规范](docs/reference-workflow.md)。
