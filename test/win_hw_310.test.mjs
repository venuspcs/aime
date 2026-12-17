
// 3.1.0 Windows hardware: parse a CIM probe like Cyberdeck-Mini's (Intel UHD 620, 2.9 GB page file, ACPI zone).
import assert from 'node:assert/strict'
import { parseProbe } from '../src/winhw.mjs'
import { withWindows, profileText, buildProfile } from '../src/hardware.mjs'
const raw = JSON.stringify({ gpus: [{ name: 'Intel(R) UHD Graphics 620', ram: 1073741824, pnp: 'PCI\\VEN_8086&DEV_3EA0' }, { name: 'Microsoft Basic Render Driver', ram: 0, pnp: '' }],
  dx: [{ name: 'Intel(R) UHD Graphics 620', ded: 134217728, shared: 8505651200 }], pf: { name: 'C:\\pagefile.sys', mb: 2944, used: 80 }, tz: { name: '\\_TZ.TZ0', dk: 3502, k: 350 } })
const p = parseProbe(raw)
assert.equal(p.gpus.length, 1); assert.equal(p.gpus[0].vendor, 'intel'); assert.equal(p.gpus[0].shared, true); assert.equal(p.gpus[0].vramFreeGB, 0)
assert.equal(p.swap.present, true); assert.equal(p.swap.totalGB, 2.9); assert.equal(p.swap.zram, false)
assert.equal(p.temps.cpuC, 77.1)
const amd = parseProbe(JSON.stringify({ gpus: [{ name: 'AMD Radeon RX 7600', ram: 4293918720, pnp: 'PCI\\VEN_1002&DEV_7480' }], dx: [{ name: 'AMD Radeon RX 7600', ded: 8573157376, shared: 1 }], pf: [], tz: [] }))
assert.equal(amd.gpus[0].discrete, true); assert.equal(amd.gpus[0].vramTotalGB, 8); assert.equal(amd.swap.present, false); assert.equal(amd.temps.cpuC, null)
assert.equal(parseProbe('not json'), null)
assert.equal(parseProbe(JSON.stringify({ tz: [{ dk: 99999 }] })).temps.cpuC, null)   // implausible zone ignored
const prof = withWindows(buildProfile({ cpuinfo: 'processor : 0\nmodel name : X\n', meminfo: 'MemTotal: 16000000 kB\nMemAvailable: 8000000 kB\n' }), p)
const text = profileText(prof)
assert.match(text, /GPU Intel\(R\) UHD Graphics 620 \(integrated/); assert.match(text, /Page file \(Windows swap\) 2\.9 GB/); assert.match(text, /system \(ACPI\) 77\.1°C/)
assert.doesNotMatch(text, /No GPU reported|No swap or zram/)
// Linux text is unchanged
const lin = profileText(buildProfile({ swaps: 'Filename Type Size Used Priority\n/dev/zram0 partition 4194300 0 100\n' }))
assert.match(lin, /Swap 4 GB including zram/); assert.match(lin, /No GPU reported/); assert.match(lin, /Temps CPU -°C, GPU -°C/)
console.log('win hardware: ok')
