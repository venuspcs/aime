// Model catalog + "better model available?" check for the plan shown before each job.
// Sources: bundled curated list (catalog.default.json) < user's ~/.config/aime/catalog.json < Ollama library (when online, cached).
// Nothing here downloads anything; suggestions are only ever pulled after the user says so.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
import { CONFIG_DIR, DATA_DIR } from './config.mjs'
import * as M from './models.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CACHE = path.join(DATA_DIR, 'catalog-online.json')
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
const KV = 0.6   // GB per billion params at Q4, used only when a size is unknown

export function parseLibraryHtml(html) {
  const out = []
  for (const block of html.split('<li ').slice(1)) {
    const name = (block.match(/href="\/library\/([^"\/]+)"/) || [])[1]; if (!name) continue
    const tags = [...block.matchAll(/bg-indigo-50[^>]*>([^<]+)</g)].map(m => m[1].trim().toLowerCase())
    const sizes = [...block.matchAll(/bg-\[#ddf4ff\][^>]*>\s*(\d+(?:\.\d+)?)b\s*</gi)].map(m => parseFloat(m[1]))
    const desc = ((block.match(/line-clamp-2[^>]*>([^<]*)</) || [])[1] || '').trim()
    const upd = (block.match(/title="Updated ([A-Za-z]+ \d+, \d{4})"/) || [])[1]
    if (!sizes.length || tags.includes('embedding') || /embed/i.test(name)) continue
    const code = /cod(e|er)\b|coding/i.test(name + ' ' + desc)
    const vision = tags.includes('vision')
    out.push({ name, desc, tags: [...new Set([...(tags.includes('tools') ? ['tools'] : []), ...(tags.includes('thinking') ? ['reason'] : []), ...(code ? ['code'] : []), ...(vision ? ['vision'] : []), ...(!vision || code ? ['chat'] : [])])],
      sizes: sizes.map(b => [`${b}b`, b, +(b * KV + 0.2).toFixed(1)]), updated: upd ? new Date(upd + ' 12:00 UTC').toISOString().slice(0, 10) : null, source: 'online', quant: 'Q4_K_M', license: licenseFor(name) })
  }
  return out
}

const LIBRARY = [
  'https://ollama.com/search?o=popular',
  'https://ollama.com/search?c=tools&o=newest',
  'https://ollama.com/search?q=coder&o=newest',
]

// Exact base-model license table (no substring guessing). Unknown models show 'see the model card'.
export const KNOWN_LICENSES = Object.freeze({
  'codestral': 'Mistral Non-Production License',
  'devstral': 'Apache-2.0',
  'mistral': 'Apache-2.0',
  'mistral-nemo': 'Apache-2.0',
  'mistral-small': 'Apache-2.0',
  'mixtral': 'Apache-2.0',
  'phi3': 'MIT',
  'phi3.5': 'MIT',
  'phi4': 'MIT',
  'phi4-mini': 'MIT',
  'tinyllama': 'Apache-2.0',
  'llama3': 'Llama community license',
  'llama3.1': 'Llama community license',
  'llama3.2': 'Llama community license',
  'llama3.3': 'Llama community license',
  'gemma2': 'Gemma license',
  'gemma3': 'Gemma license',
  'deepseek-r1': 'MIT',
  'deepseek-v3': 'MIT',
  'deepseek-coder-v2': 'MIT',
  'qwen2.5': 'Apache-2.0',
  'qwen2.5-coder': 'Apache-2.0',
  'qwen3': 'Apache-2.0',
  'qwen3-coder': 'Apache-2.0',
  'gpt-oss': 'Apache-2.0',
})

export function licenseFor(name) {
  const raw = String(name || '').trim().toLowerCase()
  if (!raw) return 'see the model card'
  const base = raw.replace(/^library\//, '').split(':')[0]
  return KNOWN_LICENSES[base] || 'see the model card'
}

export function summarizeLicenseText(text) {
  const t = String(text || '').trim()
  if (!t) return ''
  if (/apache license\b[\s\S]{0,80}?2\.0|spdx-license-identifier:\s*apache-2\.0/i.test(t)) return 'Apache-2.0'
  if (/\bmit license\b|spdx-license-identifier:\s*mit\b/i.test(t)) return 'MIT'
  if (/mistral[^\n]*non-production/i.test(t)) return 'Mistral Non-Production License'
  if (/llama[^\n]*community license/i.test(t)) return 'Llama community license'
  if (/gemma[^\n]*terms of use|gemma license/i.test(t)) return 'Gemma license'
  if (/qwen[^\n]*license/i.test(t)) return 'Qwen license'
  const first = t.split(/\r?\n/).map(l => l.trim()).find(Boolean) || ''
  return first.slice(0, 80)
}

export async function ollamaModelLicense(ollamaBase, model, fetchImpl = fetch) {
  if (!ollamaBase || !model) return licenseFor(model)
  try {
    const r = await fetchImpl(ollamaBase.replace(/\/$/, '') + '/api/show', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model }),
      signal: AbortSignal.timeout(4000),
    })
    if (r.ok) {
      const data = await r.json()
      const label = summarizeLicenseText(data?.license)
      if (label) return label
    }
  } catch { /* offline or not installed */ }
  return licenseFor(model)
}

function rememberModels(models) {
  const seen = new Map()
  for (const m of models) if (m?.name && !seen.has(m.name)) seen.set(m.name, m)
  const data = { fetchedAt: Date.now(), models: [...seen.values()].slice(0, 400) }
  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.writeFileSync(CACHE, JSON.stringify(data), { mode: 0o600 })
  return data
}

// Live Ollama library search. Offline, or when the site does not answer, the last saved catalog is used.
export async function searchLibrary(query) {
  const cached = readJson(CACHE)?.models || []
  if (process.env.AIME_CATALOG_OFFLINE === '1') return { online: false, models: cached }
  const q = String(query || '').trim()
  const urls = q
    ? [`https://ollama.com/search?q=${encodeURIComponent(q)}`, `https://ollama.com/search?q=${encodeURIComponent(q)}&c=tools`]
    : LIBRARY
  try {
    const pages = await Promise.all(urls.map(async u => parseLibraryHtml(await (await fetch(u, { signal: AbortSignal.timeout(4000) })).text())))
    const data = rememberModels([...pages.flat(), ...cached])
    return { online: true, models: data.models, fetchedAt: data.fetchedAt }
  } catch {
    return { online: false, models: cached }
  }
}

let onlineState = { at: 0, ok: false }
async function isOnline() {
  if (process.env.AIME_CATALOG_OFFLINE === '1') return false
  if (process.env.AIME_CATALOG_ONLINE === '1') return true      // tests: trust the cache, no network probe
  if (Date.now() - onlineState.at < 5 * 60e3) return onlineState.ok
  let ok = false
  try { ok = (await fetch('https://ollama.com/', { method: 'HEAD', signal: AbortSignal.timeout(2000) })).status < 500 } catch { ok = false }
  onlineState = { at: Date.now(), ok }; return ok
}

// Refresh the cached online list when stale (never blocks longer than ~3 s). Returns { online, fetchedAt, count }.
export async function refresh(cfg) {
  const cc = cfg.catalog || {}; if (cc.enabled === false) return { online: false, disabled: true }
  if (!(await isOnline())) return { online: false }
  const cache = readJson(CACHE), ttl = (cc.ttlHours ?? 24) * 3600e3
  if (cache && Date.now() - cache.fetchedAt < ttl) return { online: true, fetchedAt: cache.fetchedAt, count: cache.models.length }
  try {
    const found = await searchLibrary('')
    return found.online ? { online: true, fetchedAt: found.fetchedAt, count: found.models.length } : (cache ? { online: true, fetchedAt: cache.fetchedAt, count: cache.models.length, stale: true } : { online: true, count: 0 })
  } catch { return cache ? { online: true, fetchedAt: cache.fetchedAt, count: cache.models.length, stale: true } : { online: true, count: 0 } }
}

export function load() {
  const by = new Map()
  const put = (m, src) => { const p = by.get(m.name); by.set(m.name, p ? { ...p, ...m, tags: m.tags || p.tags, sizes: m.sizes?.length ? m.sizes : p.sizes, source: p.source === 'curated' ? 'curated' : src } : { ...m, source: m.source || src }) }
  for (const m of readJson(CACHE)?.models || []) put(m, 'online')
  for (const m of readJson(path.join(HERE, 'catalog.default.json'))?.models || []) put(m, 'curated')
  for (const m of readJson(path.join(CONFIG_DIR, 'catalog.json'))?.models || []) put(m, 'user')
  return [...by.values()]
}

// nodes = [{ node, nodeMem, maxParamsB? }]; installed = candidate list (local + peers); returns up to N suggestions, best first.
export function suggest({ cls, installed, nodes, cfg, excluded = () => false, bestStrength = 0, now = Date.now() }) {
  const cc = cfg.catalog || {}, rc = cfg.router || {}, have = new Set(installed.map(c => c.model))
  const out = []
  for (const e of load()) for (const [tag, b, gb] of e.sizes || []) {
    const model = `${e.name}:${tag}`
    if (have.has(model) || excluded(model)) continue
    const tools = (e.tags || []).includes('tools')
    if (cls.type === 'code' && !tools) continue
    if (cls.type === 'chat' && !(e.tags || []).includes('chat')) continue
    const pr = M.profile({ model, params: `${b}B`, capabilities: tools ? ['completion', 'tools'] : ['completion'] })
    if (cls.type === 'code' && !pr.caps.code && !(e.tags || []).includes('code') && pr.strength < bestStrength * 1.4) continue   // general models only if clearly stronger
    const ageDays = e.updated ? (now - Date.parse(e.updated)) / 86400e3 : null
    const better = pr.strength > bestStrength * (cc.betterFactor ?? 1.25), newer = e.source === 'online' && ageDays != null && ageDays <= (cc.newDays ?? 90) && pr.strength >= bestStrength * 0.95
    if (!better && !newer) continue
    const fits = nodes.map(n => {
      if (n.maxParamsB && b > n.maxParamsB) return { node: n.node, ok: false, why: `over the ${n.maxParamsB}B limit set for this machine` }
      const f = M.fits({ sizeGB: gb, nodeMem: n.nodeMem }, rc); return { node: n.node, ok: f.ok, why: f.why }
    })
    out.push({ model, sizeGB: gb, paramsB: b, strength: pr.strength, tags: e.tags, updated: e.updated, source: e.source, fits,
      reason: better ? `stronger for this task (strength ${pr.strength} vs ${bestStrength || 'none'} installed)` : `newer (updated ${e.updated})` })
  }
  const anyFit = s => s.fits.some(f => f.ok)
  return out.sort((a, b) => anyFit(b) - anyFit(a) || b.strength - a.strength).slice(0, (cc.maxSuggestions ?? 3) * 3)
}
