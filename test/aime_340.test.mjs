// AIME 3.4.0: named targets in the hidden lab mode, Secret Lab alias, version source.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import * as SL from '../src/seclab.mjs'
import * as T from '../src/seclabtarget.mjs'

const u = m => ({ role: 'user', content: m })
let s = SL.seclabSession([u('Secret Lab check https://www.veteranprepper.org')])
assert.equal(s.active, true); assert.equal(s.instruction, 'check https://www.veteranprepper.org')
s = SL.seclabSession([u('Security Lab'), u('scan veteranprepper.org')])
assert.equal(s.active, true); assert.equal(s.instruction, 'scan veteranprepper.org')
s = SL.seclabSession([u('Secret Lab'), u('exit secret lab')])
assert.equal(s.isExit, true)
console.log('PASS Secret Lab enters the same hidden mode and exits')

assert.equal(T.parseNamedTarget('scan https://www.veteranprepper.org/p/aime.html').host, 'www.veteranprepper.org')
assert.equal(T.parseNamedTarget('check veteranprepper.org').host, 'veteranprepper.org')
assert.equal(T.parseNamedTarget('audit 192.0.2.10').host, '192.0.2.10')
assert.equal(T.parseNamedTarget('please look at notes.md'), null)
assert.equal(T.parseNamedTarget('scan my network'), null)
assert.equal(T.isGoogleHosted('demo.blogspot.com'), true)
assert.equal(T.isGoogleHosted('veteranprepper.org'), false)
assert.equal(T.hasCheckVerb('inspect this'), true)
console.log('PASS named host, URL and IP are parsed; file names are not targets')

// web check uses injected fetch and TLS info; no network, no port scan
const calls = []
const report = await T.webCheck({ host: 'demo.blogspot.com', url: 'https://demo.blogspot.com/' }, {
  tlsInfo: async h => { calls.push('tls:' + h); return { ok: true, issuer: 'Test CA', validTo: 'Jan 1 2027', protocol: 'TLSv1.3' } },
  fetch: async url => { calls.push('get:' + url); return { status: 200, headers: { get: h => (h === 'x-content-type-options' ? 'nosniff' : null) }, text: async () => '<img src="http://example.com/a.png">' } },
})
assert.match(report, /certificate is valid/)
assert.match(report, /X-Content-Type-Options: present/)
assert.match(report, /HSTS: missing/)
assert.match(report, /Mixed content: 1/)
assert.match(report, /no port scan/)
assert.deepEqual(calls, ['tls:demo.blogspot.com', 'get:https://demo.blogspot.com/'])
console.log('PASS web checks report TLS, headers and mixed content without a port scan')

const server = fs.readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8')
assert.match(server, /SLT\.parseNamedTarget\(instruction\)/)
assert.match(server, /explicitSweep = SL\.wantsSubnetSweep\(instruction\) && !named/)
assert.match(server, /SLT\.ASK_TARGET/)
console.log('PASS server never falls back to the local network when a target is named or missing')

const out = execFileSync('python3', ['scripts/check-version.py'], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' })
assert.match(out, /version check ok: 3\.4\.0/)
const cs = fs.readFileSync(new URL('../windows/AIMELauncher.cs', import.meta.url), 'utf8')
assert.match(cs, /@AIME_VERSION@/)
const bw = fs.readFileSync(new URL('../windows/build-win.py', import.meta.url), 'utf8')
assert.match(bw, /compile_launcher\(ver/) 
console.log('PASS one version source and stale-version check')

const tls = fs.readFileSync(new URL('../desktop/tlsguard.py', import.meta.url), 'utf8')
assert.match(tls, /cacert\.pem/)
assert.ok(fs.existsSync(new URL('../desktop/cacert.pem', import.meta.url)))
console.log('PASS bundled CA certificates for update checks')
