# xivstrat-reference

这是 XivStrat 的资料仓库，保存攻略站引用的两类源资料。游戏素材目录的数据在 `data/game-assets/<类别>/<内容键>.json`（每条一个文件，记录素材的名称、图标、说明、来源与状态），查询与校验工具在 `packages/game-assets`，支持按内容键和按游戏标识查询；百科词条的人工内容在 `data/encyclopedia/`（`entries/` 放独立概念词条，`overrides/` 放素材词条的补充），编译逻辑和本地编辑器在 `packages/encyclopedia`。两个包都由本仓库维护、在本地或 CI 中检验。发布时，素材目录以 npm 包 `@mmw-devs/xivstrat-reference` 发布（浏览器可直接导入的入口不依赖 Node 内置模块），同时在仓库里保存不可变的版本快照 `releases/v<版本>/registry.json` 与当前版本迁移清单 `releases/v<版本>/migration.json`；百科源编译出 `encyclopedia.json`，连同版本清单 `release-manifest.json` 作为 GitHub 发布产物交给攻略站仓库（`xivstrat-site`）按固定版本消费。攻略站只负责页面渲染与攻略正文，不再保存这里的源码。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `data/game-assets/` | 游戏素材目录的源数据：每条目一个 JSON 文件 |
| `data/encyclopedia/` | 百科人工词条的源数据：独立词条与素材词条补充，每条一个 JSON 文件 |
| `rules/` | 只减不增的旧图标路径与外链允许名单 |
| `schemas/` | 素材记录与百科词条文件的 JSON 结构定义 |
| `packages/game-assets/` | 游戏素材目录的查询函数、自检、目录预览与新增骨架脚本；该目录发布为 npm 包 `@mmw-devs/xivstrat-reference` |
| `packages/encyclopedia/` | 百科词条编译、校验、浏览页与编辑器 |
| `releases/` | 素材目录的发布快照与迁移清单，按版本目录保存，发布后不再修改 |
| `scripts/prepare-release.ts` | 对比上一版快照，生成当前版本的目录快照与迁移清单 |
| `scripts/release-lib.ts`、`scripts/check-releases.ts` | 发布快照的读取、校验与不可变检查 |
| `scripts/make-release-manifest.ts` | 发布前计算百科数据、素材快照与迁移清单的版本清单（标签、条目数、SHA-256） |
| `scripts/build-icons.ts` | 收集当前目录与历史发布引用的 `icons/` 文件，打包到 `dist/icons/` 并生成 `manifest.json` |
| `docs/reference-workflow.md` | 资料提交、整理、评审与发布规范 |
| `.github/workflows/ci.yml` | 每个提交请求与主干推送的校验 |
| `.github/workflows/release.yml` | 标签发布产物并通知攻略站 |
| `.github/workflows/deploy-icons-pages.yml` | 可选的过渡图床发布工作流（部署 `dist/icons/` 到 GitHub Pages） |

## 本地命令

环境要求：Node.js ≥ 24，使用 pnpm（版本锁定于 `package.json` 的 `packageManager` 字段：`pnpm@10.33.0`）。

```bash
pnpm install --frozen-lockfile
pnpm run check                  # 结构校验 + 类型检查 + 素材目录与百科包全部测试
pnpm run check:schemas          # 只校验源数据文件的 JSON 结构
pnpm run assets:check           # 只跑素材目录自检
pnpm run assets:new -- --kind=buff --key=215520 --source-ref=<依据>  # 新建素材 JSON 骨架
pnpm run build:reference        # 生成素材 npm 包的 dist/（浏览器入口与 registry.json/migrations.json）
pnpm run build:encyclopedia     # 生成 packages/encyclopedia/dist/encyclopedia.json
pnpm run build:icons            # 收集并打包图标与 manifest.json 到 dist/icons/
pnpm run check:icons-bundle     # 校验 dist/icons/ 与源数据及历史快照是否完全一致
pnpm run release:prepare        # 生成/更新当前版本 releases/v<版本>/{registry,migration}.json
pnpm run check:releases         # 校验已保存的发布快照、迁移链与标签不可变规则
pnpm run preview:assets         # 生成素材目录浏览页
pnpm run preview:encyclopedia   # 生成百科浏览页
pnpm run encyclopedia:editor    # 启动本地百科词条编辑器（127.0.0.1:4310）
```

`pnpm run check:icons` 会联网检查图标地址；它不属于必过校验。`pnpm run assets:check` 会校验非外链图标在本地 `icons/` 目录中是否存在。过渡期如需用 GitHub Pages 托管 `dist/icons/`，在仓库 Settings → Pages 中将 Source 设为 GitHub Actions，并可设置仓库变量 `ENABLE_ICONS_PAGES=true` 以在 `main` 更新时自动部署 `.github/workflows/deploy-icons-pages.yml`。生成物（`dist/`、`packages/game-assets/src/generated/`、`catalog.html`、`encyclopedia.html`）不入库，不要手工修改；`releases/` 下的快照与迁移清单需要入库，但写入后不能修改。

## 提交与发布

- 本仓库使用双分支发布模型，默认分支为 `develop`：`develop` 与 `main` 均已启用分支保护（强制通过 PR、必过 `verify` 检查、禁止强推与删除、管理员同样受约束）。
- 日常改动（素材目录、百科词条、工具与规则）从 `develop` 切出功能分支，通过 PR 合入 `develop`（采用 Squash / Rebase 合并以保持线性历史）。素材目录与百科词条的改动分开提交，用各自的提交模板说明数据来源和校验范围。
- 准备发布新版本时：先在 `develop`（或从 `develop` 切出的 `release/v<版本>` 分支并先合入 `develop`）提升 `packages/game-assets/package.json` 的版本号，运行 `pnpm run release:prepare` 生成或更新 `releases/v<版本>/` 下的目录快照与迁移清单，检查自动迁移条目并补齐无法自动生成的说明，连同快照一并合入 `develop`。
- 积累完本期需要发布的内容后，创建 `develop → main` 的发布 PR（`verify` 会校验来源分支仅允许 `develop`、`release/*` 或 `hotfix/*`），通过检查后使用 **Merge Commit** 合入 `main`（避免 `develop` 与 `main` 分叉）。合入 `main` 后，`release.yml` 会自动检测新版本、重新跑校验、拒绝覆盖已发布的 npm 版本、发布 `@mmw-devs/xivstrat-reference` 到 npm、构建 `encyclopedia.json` 与 `release-manifest.json`，创建带素材快照、迁移清单、百科数据与版本清单的 GitHub 发布，并在配置了 `SITE_DISPATCH_TOKEN` 时向攻略站发送 `reference-release` 事件（也兼容在 `main` 上推送 `v*` 标签触发）。
- npm 发布走 npm Trusted Publishing（OIDC）：工作流需要 `id-token: write` 权限，且需在 npmjs 的 `@mmw-devs/xivstrat-reference` 包设置中配置 GitHub Actions 可信发布者（仓库 `mmw-devs/xivstrat-reference`、工作流 `release.yml`）；不需要也不应配置长期 npm 令牌。
- 攻略站收到事件后从本仓库最新发布的版本下载百科数据与发布清单，核对后更新锁定文件与数据快照，经自己的校验后合入。素材 npm 包可直接从 npm 安装，浏览器端入口为包默认导出。

素材包的浏览器入口、迁移函数、图标版本化规则与 npm 发布细节见 [游戏素材目录说明](packages/game-assets/README.md)；完整流程与规则见 [资料提交与整理规范](docs/reference-workflow.md)。
