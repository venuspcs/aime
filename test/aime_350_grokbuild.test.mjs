// AIME 3.5.0 (private): Grok Build integration checks.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { grokConfigToml, grokArgs, grokEnv, lineDiff, snapshot, changesSince, DISALLOWED_TOOLS } from '../src/grokbuild.mjs'

let n = 0
const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS', m) }

const toml = grokConfigToml({ baseUrl: 'http://127.0.0.1:8765/llm/demo/ollama/v1', modelId: 'qwen2.5-coder:7b', token: 'tok123' })
ok(toml.includes('base_url = "http://127.0.0.1:8765/llm/demo/ollama/v1"'), 'config points at AIME on 127.0.0.1')
ok(toml.includes('api_key = "tok123"'), 'config carries the per-user AIME token')
ok(/telemetry = false/.test(toml) && /auto_update = false/.test(toml) && /trace_upload = false/.test(toml), 'telemetry, trace upload and auto-update are off')
ok(!/api\.x\.ai|grok\.com|https:\/\//.test(toml), 'config names no cloud endpoint')

const args = grokArgs({ cwd: '/p', promptFile: '/h/task.txt' })
ok(args.includes('--no-auto-update') && args.includes('streaming-json'), 'headless streaming run with update checks off')
ok(DISALLOWED_TOOLS.includes('web_search') && DISALLOWED_TOOLS.includes('web_fetch') && args.join(' ').includes('web_search,web_fetch'), 'web tools are removed')

const env = grokEnv({ home: '/h', grokHome: '/h/.grok' })
ok(!Object.keys(env).some(k => /XAI|API_KEY|PROXY$/i.test(k) && k !== 'NO_PROXY'), 'no cloud API key or proxy in the agent environment')
ok(env.GROK_HOME === '/h/.grok' && env.HOME === '/h', 'private GROK_HOME and HOME')

const d = lineDiff('a\nb\nc\n', 'a\nB\nc\n', 'f.txt')
ok(d.includes('-b') && d.includes('+B'), 'diff shows the edited line')

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-test-'))
fs.writeFileSync(path.join(dir, 'keep.txt'), 'same\n')
fs.writeFileSync(path.join(dir, 'edit.txt'), 'one\n')
const before = snapshot(dir)
fs.writeFileSync(path.join(dir, 'edit.txt'), 'two\n')
fs.writeFileSync(path.join(dir, 'new.txt'), 'hello\n')
const ch = changesSince(dir, before)
ok(ch.some(c => c.file === 'edit.txt' && c.kind === 'edited') && ch.some(c => c.file === 'new.txt' && c.kind === 'created') && !ch.some(c => c.file === 'keep.txt'), 'changed and new files are reported')

const srv = fs.readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8')
ok(srv.includes("'/api/grokbuild/start'") && srv.includes("'/api/grokbuild/cancel'"), 'server exposes start and cancel routes')
const gui = fs.readFileSync(new URL('../desktop/aime_gui.py', import.meta.url), 'utf8')
ok(gui.includes("'code'"), 'Code page is in the page list')
const page = fs.readFileSync(new URL('../desktop/grokbuildpage.py', import.meta.url), 'utf8')
ok(!/donate/i.test(page) && !/off-grid/i.test(page), 'Code page has no Donate text')
ok(JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version === '3.5.0', 'version is 3.5.0')
console.log(n + ' checks passed')
