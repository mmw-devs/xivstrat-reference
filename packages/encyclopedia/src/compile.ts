import type { Asset } from '@mmw-devs/xivstrat-reference'
import { assetEntryId } from './helpers.ts'
import type {
  CompileInput,
  CompileResult,
  Entry,
  EntryIssue,
  InlineNode,
  Paragraph,
} from './types.ts'

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function assetKey(asset: Pick<Asset, 'kind' | 'key'>): string {
  return assetEntryId(asset.kind, asset.key)
}

function bodyFromDescription(description: string | undefined): readonly Paragraph[] {
  const value = normalizeText(description)
  return value === '' ? [] : [[{ type: 'text', text: value }]]
}

function freezeEntry(entry: Entry): Entry {
  const aliases = Object.freeze([...entry.aliases])
  const body = Object.freeze(
    entry.body.map((paragraph) => Object.freeze([...paragraph])),
  )
  const related =
    entry.related && entry.related.length > 0
      ? Object.freeze([...entry.related])
      : undefined
  const assets = Object.freeze(entry.assets.map((item) => Object.freeze({ kind: item.kind, key: item.key })))
  return Object.freeze({
    id: entry.id,
    title: entry.title,
    aliases,
    assets,
    body,
    ...(related ? { related } : {}),
    origin: entry.origin,
  })
}

function normalizeAliases(aliases: readonly string[] | undefined): string[] {
  if (!Array.isArray(aliases)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const alias of aliases) {
    const value = normalizeText(alias)
    if (value === '' || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function normalizeRelated(
  related: readonly string[] | undefined,
  entryId: string,
  issues: EntryIssue[],
  options: { reportDuplicates?: boolean } = {},
): readonly string[] | undefined {
  if (related === undefined) return []
  if (!Array.isArray(related)) {
    issues.push({
      severity: 'error',
      code: 'invalid-related',
      entryId,
      message: '关联词条列表必须是字符串数组',
    })
    return undefined
  }
  let valid = true
  const result: string[] = []
  const seen = new Set<string>()
  related.forEach((raw, index) => {
    if (typeof raw !== 'string') {
      valid = false
      issues.push({
        severity: 'error',
        code: 'invalid-related',
        entryId,
        message: `第 ${index + 1} 个关联词条不是字符串`,
      })
      return
    }
    const value = normalizeText(raw)
    if (value === '') {
      valid = false
      issues.push({
        severity: 'error',
        code: 'invalid-related',
        entryId,
        message: `第 ${index + 1} 个关联词条标识为空`,
      })
      return
    }
    if (seen.has(value)) {
      if (options.reportDuplicates) {
        issues.push({
          severity: 'error',
          code: 'duplicate-related',
          entryId,
          target: value,
          message: `关联词条标识重复：${value}`,
        })
      }
      return
    }
    seen.add(value)
    result.push(value)
  })
  return valid ? Object.freeze(result) : undefined
}

function normalizeBody(
  body: readonly Paragraph[],
  entryId: string,
  issues: EntryIssue[],
): readonly Paragraph[] | undefined {
  if (!Array.isArray(body)) {
    issues.push({
      severity: 'error',
      code: 'invalid-node',
      entryId,
      message: '正文必须是段落数组',
    })
    return undefined
  }

  let valid = true
  const paragraphs: Paragraph[] = []

  body.forEach((value, paragraphIndex) => {
    if (!Array.isArray(value)) {
      valid = false
      issues.push({
        severity: 'error',
        code: 'invalid-node',
        entryId,
        message: `第 ${paragraphIndex + 1} 段不是节点数组`,
      })
      return
    }

    const nodes: InlineNode[] = []
    value.forEach((node, nodeIndex) => {
      const where = `第 ${paragraphIndex + 1} 段第 ${nodeIndex + 1} 个节点`
      if (node === null || typeof node !== 'object') {
        valid = false
        issues.push({
          severity: 'error',
          code: 'invalid-node',
          entryId,
          message: `${where}不是对象`,
        })
        return
      }

      if (node.type === 'text') {
        if (typeof node.text !== 'string' || node.text.trim() === '') {
          valid = false
          issues.push({
            severity: 'error',
            code: 'empty-text',
            entryId,
            message: `${where}的文本为空`,
          })
          return
        }
        nodes.push({ type: 'text', text: node.text })
      } else if (node.type === 'ref') {
        const target = normalizeText(node.target)
        if (target === '') {
          valid = false
          issues.push({
            severity: 'error',
            code: 'invalid-ref',
            entryId,
            message: `${where}的引用目标为空`,
          })
          return
        }
        const label = normalizeText(node.label)
        nodes.push(label === '' ? { type: 'ref', target } : { type: 'ref', target, label })
      } else {
        valid = false
        issues.push({
          severity: 'error',
          code: 'invalid-node',
          entryId,
          message: `${where}的类型无法识别`,
        })
      }
    })
    paragraphs.push(Object.freeze(nodes))
  })

  return valid ? Object.freeze(paragraphs) : undefined
}

function canonicalCycleKey(nodes: readonly string[]): string {
  if (nodes.length === 0) return ''
  let best = nodes.join('\u0000')
  for (let index = 1; index < nodes.length; index++) {
    const rotated = [...nodes.slice(index), ...nodes.slice(0, index)].join('\u0000')
    if (rotated < best) best = rotated
  }
  return best
}

/** 检查已经编译好的词条：标识、标题、素材关联、引用目标，以及引用形成的循环。 */
export function validateEntries(
  entries: readonly Entry[],
  assets: readonly Asset[],
): EntryIssue[] {
  const issues: EntryIssue[] = []
  const assetKeys = new Set(assets.map(assetKey))
  const entryById = new Map<string, Entry>()

  const assetOwner = new Map<string, string>()

  for (const entry of entries) {
    const id = normalizeText(entry.id)
    if (id === '') {
      issues.push({
        severity: 'error',
        code: 'empty-id',
        message: '词条标识为空',
      })
      continue
    }
    if (entryById.has(id)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-id',
        entryId: id,
        message: '词条标识重复',
      })
      continue
    }
    entryById.set(id, entry)

    if (normalizeText(entry.title) === '') {
      issues.push({
        severity: 'error',
        code: 'missing-title',
        entryId: id,
        message: '词条标题为空',
      })
    }

    const seenAssets = new Set<string>()
    for (const assetRef of entry.assets ?? []) {
      const key = assetKey(assetRef)
      if (!assetKeys.has(key)) {
        issues.push({
          severity: 'error',
          code: 'unknown-asset',
          entryId: id,
          target: key,
          message: `词条关联的素材不存在：${key}`,
        })
        continue
      }
      if (seenAssets.has(key)) continue
      seenAssets.add(key)
      const owner = assetOwner.get(key)
      if (owner && owner !== id) {
        issues.push({
          severity: 'error',
          code: 'asset-conflict',
          entryId: id,
          target: key,
          message: `素材 ${key} 已被词条 ${owner} 关联，不能重复绑定`,
        })
      } else {
        assetOwner.set(key, id)
      }
    }
  }

  const graph = new Map<string, string[]>()
  for (const [id, entry] of entryById) {
    const body = normalizeBody(
      (Array.isArray(entry.body) ? entry.body : []) as readonly Paragraph[],
      id,
      issues,
    )
    const targets: string[] = []
    if (body) {
      for (const paragraph of body) {
        for (const node of paragraph) {
          if (node.type !== 'ref') continue
          targets.push(node.target)
          if (!entryById.has(node.target)) {
            issues.push({
              severity: 'error',
              code: 'unresolved-ref',
              entryId: id,
              target: node.target,
              message: `引用了不存在的词条：${node.target}`,
            })
          }
        }
      }
    }
    if (entry.related !== undefined) {
      const related = normalizeRelated(entry.related, id, issues, { reportDuplicates: true })
      if (related) {
        for (const target of related) {
          if (target === id) {
            issues.push({
              severity: 'error',
              code: 'cycle',
              entryId: id,
              target,
              message: `关联词条不能指向自身：${id} → ${id}`,
            })
            continue
          }
          if (!entryById.has(target)) {
            issues.push({
              severity: 'error',
              code: 'unresolved-ref',
              entryId: id,
              target,
              message: `关联了不存在的词条：${target}`,
            })
          }
        }
      }
    }
    graph.set(id, targets)
  }

  const state = new Map<string, 0 | 1 | 2>()
  const stack: string[] = []
  const reportedCycles = new Set<string>()

  const visit = (id: string): void => {
    state.set(id, 1)
    stack.push(id)
    for (const target of graph.get(id) ?? []) {
      if (!entryById.has(target)) continue
      const targetState = state.get(target) ?? 0
      if (targetState === 1) {
        const cycleStart = stack.indexOf(target)
        const cycle = [...stack.slice(cycleStart), target]
        const key = canonicalCycleKey(cycle.slice(0, -1))
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key)
          issues.push({
            severity: 'error',
            code: 'cycle',
            entryId: cycle[0],
            message: `引用形成循环：${cycle.join(' → ')}`,
          })
        }
      } else if (targetState === 0) {
        visit(target)
      }
    }
    stack.pop()
    state.set(id, 2)
  }

  for (const id of entryById.keys()) {
    if ((state.get(id) ?? 0) === 0) visit(id)
  }

  // 检查手工词条的标题/别名是否与其他词条重名（防止下游自动匹配时因歧义被跳过）
  const entriesByTerm = new Map<string, Entry[]>()
  for (const entry of entryById.values()) {
    const terms = new Set<string>()
    const title = normalizeText(entry.title)
    if (title !== '') terms.add(title)
    for (const alias of entry.aliases ?? []) {
      const normalized = normalizeText(alias)
      if (normalized !== '') terms.add(normalized)
    }
    for (const term of terms) {
      const list = entriesByTerm.get(term)
      if (list) list.push(entry)
      else entriesByTerm.set(term, [entry])
    }
  }
  for (const [term, matched] of entriesByTerm) {
    if (matched.length < 2) continue
    for (const entry of matched) {
      if (entry.origin !== 'authored') continue
      const others = matched.filter((other) => other.id !== entry.id)
      const label = others
        .map((other) => `${other.id}（${other.origin === 'catalog' ? '素材' : '手工'}）`)
        .join('、')
      issues.push({
        severity: 'warning',
        code: 'duplicate-term',
        entryId: entry.id,
        target: others[0]?.id,
        message: `标题或别名「${term}」与其他词条重复：${label}，可能导致下游自动匹配跳过`,
      })
    }
  }

  return issues
}

/**
 * 根据素材目录生成基础词条，再应用手工词条草稿。
 * - 已被手工词条 `assets` 声明覆盖的素材，不再生成独立的空占位 `catalog` 词条。
 * - 名称为空的素材不生成基础词条；没有说明文字的战斗标记（`indicator`）也不自动生成空占位词条。
 * - 需要补充时可在手工草稿里指定标题/正文，它们仍会自动关联对应素材。
 */
export function compileEntries({ assets, drafts = [] }: CompileInput): CompileResult {
  const issues: EntryIssue[] = []
  const entriesById = new Map<string, Entry>()
  const assetByEntryId = new Map<string, Asset>()

  for (const asset of assets) {
    assetByEntryId.set(assetEntryId(asset.kind, asset.key), asset)
  }

  // 先解析手工草稿，收集已被手工词条声明关联的素材，避免为它们重复生成 catalog 占位词条。
  const compiledDrafts = new Map<string, Entry>()
  const claimedAssetIds = new Set<string>()
  const seenDraftIds = new Set<string>()

  for (const draft of drafts) {
    const id = normalizeText(draft.id)
    if (id === '') {
      issues.push({
        severity: 'error',
        code: 'empty-id',
        message: '词条标识为空',
      })
      continue
    }
    if (seenDraftIds.has(id)) {
      issues.push({
        severity: 'error',
        code: 'duplicate-id',
        entryId: id,
        message: '手工词条的标识重复',
      })
      continue
    }
    seenDraftIds.add(id)

    const matchedAsset = assetByEntryId.get(id)
    let linkedAssets: Asset[] = []

    if (draft.assets !== undefined) {
      if (!Array.isArray(draft.assets)) {
        issues.push({
          severity: 'error',
          code: 'unknown-asset',
          entryId: id,
          message: '词条的关联素材列表必须是数组',
        })
        continue
      }
      let valid = true
      const seenKeys = new Set<string>()
      for (const item of draft.assets) {
        if (item === null || typeof item !== 'object') {
          valid = false
          issues.push({
            severity: 'error',
            code: 'unknown-asset',
            entryId: id,
            message: '词条的素材关联格式不正确',
          })
          continue
        }
        const linkedKey = assetEntryId(item.kind, item.key)
        const linkedAsset = assetByEntryId.get(linkedKey)
        if (!linkedAsset) {
          valid = false
          issues.push({
            severity: 'error',
            code: 'unknown-asset',
            entryId: id,
            target: linkedKey,
            message: `词条关联的素材不存在：${linkedKey}`,
          })
          continue
        }
        if (seenKeys.has(linkedKey)) continue
        seenKeys.add(linkedKey)
        linkedAssets.push(linkedAsset)
      }
      if (!valid) continue
      if (matchedAsset && !seenKeys.has(assetKey(matchedAsset))) {
        issues.push({
          severity: 'error',
          code: 'asset-mismatch',
          entryId: id,
          target: assetKey(matchedAsset),
          message: `词条标识 ${id} 对应的是 ${assetKey(matchedAsset)}，assets 中必须包含它`,
        })
        continue
      }
    } else if (matchedAsset) {
      linkedAssets = [matchedAsset]
    }

    const primaryAsset = matchedAsset ?? linkedAssets[0]
    const title =
      draft.title !== undefined ? normalizeText(draft.title) : normalizeText(primaryAsset?.name)
    if (title === '') {
      issues.push({
        severity: 'error',
        code: 'missing-title',
        entryId: id,
        message: '词条标题为空',
      })
      continue
    }

    let body: readonly Paragraph[]
    if (draft.body !== undefined) {
      const normalized = normalizeBody(draft.body, id, issues)
      if (normalized === undefined) continue
      body = normalized
    } else {
      body = bodyFromDescription(primaryAsset?.description)
    }

    const related = normalizeRelated(draft.related, id, issues)
    if (related === undefined) continue

    const aliases = normalizeAliases(draft.aliases)
    const entry = freezeEntry({
      id,
      title,
      aliases,
      assets: linkedAssets.map((item) => ({ kind: item.kind, key: item.key })),
      body,
      ...(related.length > 0 ? { related } : {}),
      origin: 'authored',
    })
    compiledDrafts.set(id, entry)
    for (const item of linkedAssets) claimedAssetIds.add(assetKey(item))
  }

  // 生成基础词条（若存在对应手工词条，则在原位置直接使用手工词条以保持排序稳定）
  for (const asset of assets) {
    const id = assetEntryId(asset.kind, asset.key)
    const override = compiledDrafts.get(id)
    if (override) {
      entriesById.set(id, override)
      continue
    }
    if (claimedAssetIds.has(id)) continue
    const title = normalizeText(asset.name)
    if (title === '') continue
    const body = bodyFromDescription(asset.description)
    if (asset.kind === 'indicator' && body.length === 0) continue
    entriesById.set(
      id,
      freezeEntry({
        id,
        title,
        aliases: [],
        assets: [{ kind: asset.kind, key: asset.key }],
        body,
        origin: 'catalog',
      }),
    )
  }

  for (const [id, entry] of compiledDrafts) {
    if (!entriesById.has(id)) entriesById.set(id, entry)
  }

  const entries = Object.freeze([...entriesById.values()])
  const validationIssues = validateEntries(entries, assets)
  return Object.freeze({
    entries,
    issues: Object.freeze([...issues, ...validationIssues]),
  })
}
