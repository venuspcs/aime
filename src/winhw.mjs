// 3.1.0 Windows: hardware facts that Linux reads from /proc and /sys, read here from CIM/WMI and the DirectX
// registry key, all readable without admin. One hidden PowerShell probe, cached for 60 s and refreshed in the
// background, so a page load never waits on it. Only the first call (server start) runs it synchronously.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'

const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const TTL_MS = 60000
const TIMEOUT_MS = 15000
// The first probe runs once at server start. A cold or busy PC (just after login or an install) can take well over
// 8 s for CIM, and an empty first reading left About showing no GPU, page file or temps, so it gets more time.
const FIRST_TIMEOUT_MS = 20000
// Fixed script, no user input. Each section fails on its own (for example thermal zones on locked-down PCs).
const SCRIPT = [
  "$ErrorActionPreference='SilentlyContinue'",
  "$o=[ordered]@{}",
  "$o.gpus=@(Get-CimInstance Win32_VideoController | % { [ordered]@{name=[string]$_.Name; ram=[double]$_.AdapterRAM; pnp=[string]$_.PNPDeviceID} })",
  "$o.dx=@(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\DirectX\\*' | ? Description | % { [ordered]@{name=[string]$_.Description; ded=[double]$_.DedicatedVideoMemory; shared=[double]$_.SharedSystemMemory} })",
  "$o.pf=@(Get-CimInstance Win32_PageFileUsage | % { [ordered]@{name=[string]$_.Name; mb=[double]$_.AllocatedBaseSize; used=[double]$_.CurrentUsage} })",
  "$o.tz=@(Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | % { [ordered]@{name=[string]$_.Name; dk=[double]$_.HighPrecisionTemperature; k=[double]$_.Temperature} })",
  "$o.disks=@(Get-PhysicalDisk | % { [ordered]@{id=[string]$_.DeviceId; name=[string]$_.FriendlyName; media=[string]$_.MediaType; bus=[string]$_.BusType; size=[double]$_.Size} })",
  "$o.parts=@(Get-Partition | ? DriveLetter | % { [ordered]@{disk=[string]$_.DiskNumber; letter=[string]$_.DriveLetter} })",
  "$o | ConvertTo-Json -Depth 4 -Compress",
].join('; ')
const ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT]
const OPTS = { windowsHide: true, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' } }

let cache = null, at = 0, running = false

const gb = n => +((Number(n) || 0) / 1073741824).toFixed(1)
const VENDOR = { '8086': 'intel', '1002': 'amd', '1022': 'amd', '10DE': 'nvidia' }
const SKIP = /basic render|basic display|remote display|virtual|parsec|idd|mirage|displaylink/i

export function parseProbe(raw) {
  let j
  try { j = JSON.parse(String(raw || '').trim() || '{}') } catch { return null }
  const arr = v => Array.isArray(v) ? v : (v ? [v] : [])
  const dx = arr(j.dx)
  const gpus = []
  for (const g of arr(j.gpus)) {
    const name = String(g.name || '').trim()
    if (!name || SKIP.test(name)) continue
    const ven = (String(g.pnp || '').match(/VEN_([0-9A-F]{4})/i) || [])[1]?.toUpperCase() || ''
    const vendor = VENDOR[ven] || (/nvidia/i.test(name) ? 'nvidia' : /radeon|amd/i.test(name) ? 'amd' : /intel/i.test(name) ? 'intel' : 'gpu')
    const d = dx.find(x => String(x.name || '').trim() === name)
    const dedicated = d && d.ded ? d.ded : (Number(g.ram) || 0)
    // Intel iGPUs and AMD APUs carve a small aperture and share system RAM; a real VRAM pool is 2 GB or more.
    const integrated = vendor === 'intel' ? !/arc\s*(a|b)\d/i.test(name) || dedicated < 2 * 1073741824 : dedicated < 2 * 1073741824
    gpus.push({ vendor, model: name, vramTotalGB: gb(dedicated), vramFreeGB: integrated ? 0 : +Math.max(0, gb(dedicated) - 0.6).toFixed(1), discrete: !integrated, shared: integrated, sharedGB: gb(d?.shared || 0), pcie: '', powerLimitW: 0, tempC: null })
  }
  gpus.sort((a, b) => Number(b.discrete) - Number(a.discrete))
  const pf = arr(j.pf)
  const pfMB = pf.reduce((s, p) => s + (Number(p.mb) || 0), 0)
  const swap = { present: pfMB > 0, zram: false, pagefile: true, totalGB: +(pfMB / 1024).toFixed(1), usedGB: +(pf.reduce((s, p) => s + (Number(p.used) || 0), 0) / 1024).toFixed(1) }
  let cpuC = null
  for (const t of arr(j.tz)) {
    const c = t.dk > 0 ? t.dk / 10 - 273.15 : (t.k > 0 ? t.k - 273.15 : NaN)
    if (c > 0 && c < 130) cpuC = Math.max(cpuC ?? -1, c)   // hottest ACPI thermal zone; implausible values are ignored
  }
  const OPT = /optane|\bMEMPEK|SSDPE21|SSDPED1|SSDPEL1|900P|905P|P4800X|P5800X/i
  const SPD = { optane: 4, nvme: 3, ssd: 2, hdd: 1, other: 0 }
  const parts = arr(j.parts)
  const drives = arr(j.disks).map(d => {
    const model = String(d.name || '').trim(), bus = String(d.bus || ''), media = String(d.media || '')
    const kind = OPT.test(model) ? 'optane' : /nvme/i.test(bus) ? 'nvme' : /hdd/i.test(media) ? 'hdd' : /ssd/i.test(media) ? 'ssd' : 'other'
    const removable = /usb|sd|mmc/i.test(bus)
    const mounts = parts.filter(x => String(x.disk) === String(d.id) && /^[A-Z]$/i.test(String(x.letter))).map(x => ({ mount: String(x.letter).toUpperCase() + ':\\', type: 'ntfs' }))
    return { name: 'disk' + String(d.id), kind, model, sizeGB: +((Number(d.size) || 0) / 1e9).toFixed(0), rotational: kind === 'hdd', removable, speed: SPD[kind], mounts, bus }
  }).sort((a, b) => b.speed - a.speed || b.sizeGB - a.sizeGB)
  return { gpus, swap, drives, temps: { cpuC: cpuC == null ? null : +cpuC.toFixed(1), cpuSource: cpuC == null ? null : 'acpi' }, at: Date.now() }
}

function refreshAsync() {
  if (running) return
  running = true
  let out = '', done = false
  let child
  try { child = spawn(PS, ARGS, { ...OPTS, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { running = false; return }
  const timer = setTimeout(() => { try { child.kill() } catch {} }, TIMEOUT_MS)
  timer.unref?.()
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', s => { if (out.length < 200000) out += s })
  const finish = () => { if (done) return; done = true; clearTimeout(timer); running = false; const p = parseProbe(out); if (p) { cache = p; at = Date.now() } }
  child.on('close', finish); child.on('error', finish)
}

// Last good reading. Never throws. Empty fields until the first probe answers.
export function winHardware() {
  if (process.platform !== 'win32') return null
  if (!cache) {
    try {
      const r = spawnSync(PS, ARGS, { ...OPTS, encoding: 'utf8', timeout: FIRST_TIMEOUT_MS, maxBuffer: 1 << 20 })
      const p = parseProbe(r.stdout)
      if (p) { cache = p; at = Date.now() }
    } catch { /* fall through to the empty reading */ }
    if (!cache) { at = 0; cache = { gpus: [], swap: { present: false, zram: false, pagefile: true, totalGB: 0 }, drives: [], temps: { cpuC: null }, at: 0 } }   // at = 0: the next call retries right away
  } else if (Date.now() - at > TTL_MS) refreshAsync()
  return cache
}
