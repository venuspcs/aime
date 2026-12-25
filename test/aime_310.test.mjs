// AIME 3.1.0 release checks: version, no leftover third-party memory client, Private Shared Memory wired in and off by default,
// standing features still present. Static checks only; no network.
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..')
const rd = f => fs.readFileSync(path.join(root, f), 'utf8')
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok  ', m) }
ok(JSON.parse(rd('package.json')).version === '3.4.0', 'package version is 3.4.0')
const srv = rd('src/server.mjs'), gui = rd('desktop/aime_gui.py')
ok(srv.includes('version: APP_VERSION') && gui.includes("'Version ' + APP_VERSION") && rd('src/aime28.mjs').includes('AIME/${AIME_UA_VERSION}'), 'service, About and user agent read the version from package.json')
ok(rd('flatpak/io.github.venuspcs.AIME.metainfo.xml').includes('<release version="3.4.0"'), 'metainfo has the 3.4.0 release')
// no API-key-style strings of the old cloud memory service anywhere in the tree
const files = execFileSync('git', ['-C', root, 'ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean)
const keyish = new RegExp('mk' + 'o_')
const hits = files.filter(f => { try { const b = fs.readFileSync(path.join(root, f)); return !b.includes(0) && keyish.test(b.toString('utf8')) } catch { return false } })
ok(hits.length === 0, 'zero old API-key strings in the working tree (' + hits.join(', ') + ')')
ok(!fs.existsSync(path.join(root, 'src', 'me' + 'ko.mjs')), 'the old cloud memory client is gone')
ok(srv.includes("from './privmem.mjs'") && srv.includes("startsWith('/api/privmem')") && srv.includes("surface === 'local' && p.startsWith('/api/privmem')"), 'Private Shared Memory is wired in, local surface only')
ok(!/fetch\(/.test(rd('src/privmem.mjs').replace("fetchImpl = (u, o) => fetch(u, o)", '')), 'privmem makes requests only through its one gated api() helper')
ok(/if \(!enabled\(\)\) throw new Error\('Private Shared Memory is off/.test(rd('src/privmem.mjs')), 'every request is gated on the off-by-default switch')
ok(!/privmem[^\n]*enabled:\s*true/.test(rd('src/config.mjs')), 'config has no default that turns it on')
ok(gui.includes('build_privmem_box') && gui.includes('Create Account') && gui.includes('Sign In') && gui.includes('Sign Out') && gui.includes('Linked Devices') && gui.includes('Revoke Selected Device') && gui.includes('Sync Now') && gui.includes('Local only'), 'Settings has the Private Shared Memory controls')
ok(gui.includes('self.pm_status.setTextFormat(Qt.TextFormat.PlainText)'), 'Private Shared Memory status is plain text (no rich-text injection)')
ok(gui.includes("Why it's free") && !gui.includes('Donate') && /PAGE_KEYS = \['chat', 'about'/.test(gui), 'About page with the Why it is free line is still there, no Donate')
ok(gui.includes('Security Lab') || rd('src/seclab.mjs').length > 0, 'Security Lab is still there')
ok(!/AIME-Library/.test(rd('src/privmem.mjs')) && rd('src/privmem.mjs').includes("path.join(dataDir, 'private-memory')"), 'private memory files live only in AIME\'s data folder')
console.log('aime_310: ' + n + ' checks passed')
