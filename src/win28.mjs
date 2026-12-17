// 3.1.0 Windows: Hardware-tab helpers that Linux does with /sys, /dev, dd, systemctl and ufw.
// Everything here is read-only or runs only after the person confirms in the app; nothing asks for admin.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { winHardware } from './winhw.mjs'

export const IS_WIN = process.platform === 'win32'
const SYS32 = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')
const PS = path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const ENV = () => ({ ...process.env, NoDefaultCurrentDirectoryInExePath: '1' })

// PATH lookup with PATHEXT, absolute folders only (a relative PATH entry or the current folder is never searched).
export function whichWin(cmd, env = process.env) {
  const name = String(cmd || '').replace(/[^\w.+-]/g, '')
  if (!name) return ''
  const exts = path.extname(name) ? [''] : String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
  for (const dir of String(env.Path || env.PATH || '').split(';')) {
    if (!dir || !path.win32.isAbsolute(dir) || dir.startsWith('\\\\')) continue
    for (const e of exts) { const p = path.win32.join(dir, name + e); try { if (fs.statSync(p).isFile()) return p } catch {} }
  }
  return ''
}

export function psJson(script, timeout = 15000) {
  return new Promise(resolve => {
    let out = ''
    let p
    try { p = spawn(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, env: ENV(), stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return resolve(null) }
    const t = setTimeout(() => { try { p.kill() } catch {} }, timeout)
    p.stdout.setEncoding('utf8'); p.stdout.on('data', s => { if (out.length < 1e6) out += s })
    const done = () => { clearTimeout(t); try { resolve(JSON.parse(out.trim() || 'null')) } catch { resolve(null) } }
    p.on('close', done); p.on('error', done)
  })
}

const arr = v => Array.isArray(v) ? v : (v ? [v] : [])
// USB devices by VID:PID (same table as Linux) and the COM ports Windows gave them.
export async function boardsWin(boardFor) {
  const j = await psJson("$ErrorActionPreference='SilentlyContinue'; @(Get-CimInstance Win32_PnPEntity -Filter \"PNPDeviceID LIKE 'USB%'\" | % { [ordered]@{id=[string]$_.PNPDeviceID; name=[string]$_.Name; maker=[string]$_.Manufacturer} }) | ConvertTo-Json -Compress")
  return parseBoards(arr(j), boardFor)
}
export function parseBoards(rows, boardFor) {
  const boards = [], ports = new Set(), seen = new Set()
  for (const d of rows) {
    const m = String(d.id || '').match(/VID_([0-9A-F]{4})&PID_([0-9A-F]{4})/i); if (!m) continue
    const com = (String(d.name || '').match(/\((COM\d{1,3})\)/) || [])[1]
    if (com) ports.add(com)
    const v = m[1].toLowerCase(), p = m[2].toLowerCase(), kind = boardFor(v, p)
    if (!kind || seen.has(v + ':' + p + (com || ''))) continue
    seen.add(v + ':' + p + (com || ''))
    boards.push({ usb: v + ':' + p, kind, maker: d.maker || '', product: String(d.name || '').replace(/\s*\(COM\d+\)/, ''), port: com || '', esp: /esp|cp210|ch910|ch340/i.test(kind) })
  }
  return { boards, ports: [...ports].sort((a, b) => +a.slice(3) - +b.slice(3)) }
}

export const WIN_TOOL_HELP = {
  'arduino-cli': 'winget install ArduinoSA.CLI', platformio: 'py -m pip install --user platformio', esptool: 'py -m pip install --user esptool',
  esphome: 'py -m pip install --user esphome', avrdude: 'winget install avrdudes.avrdude', tio: 'winget install PuTTY.PuTTY  (Windows serial monitor; tio is Linux-only)',
}

// Live GPU panel: nvidia-smi when the NVIDIA driver is installed, otherwise what Windows reports for each adapter.
export function gpuLiveWin() {
  const smi = path.join(SYS32, 'nvidia-smi.exe')
  if (fs.existsSync(smi)) {
    const r = spawnSync(smi, ['--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,power.draw,fan.speed,clocks.sm', '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 5000, windowsHide: true })
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split('\n').map(l => { const [name, temp, util, used, total, power, fan, clock] = l.split(',').map(s => s.trim()); return { vendor: 'nvidia', name, tempC: +temp || 0, usePct: +util || 0, memUsedMiB: +used || 0, memTotalMiB: +total || 0, powerW: +power || 0, fanPct: +fan || 0, clockMHz: +clock || 0 } })
  }
  return (winHardware()?.gpus || []).map(g => ({ vendor: g.vendor, name: g.model + (g.shared ? ' (integrated, shares system RAM)' : ''), ...(g.discrete ? { memTotalMiB: Math.round(g.vramTotalGB * 1024) } : {}) }))
}

// Drive speed without dd: sequential write with fsync, sequential read, random 4K reads. Windows has no
// O_DIRECT from Node, so the read number can include the file cache; the note says so.
export function driveSpeedWin(dir, mb = 256) {
  const f = path.join(dir, '.aime-speedtest-' + process.pid); fs.accessSync(dir, fs.constants.W_OK)
  const chunk = Buffer.alloc(4 * 1024 * 1024, 0x5a), n = Math.ceil(mb / 4)
  try {
    let fd = fs.openSync(f, 'wx'); let t0 = process.hrtime.bigint()
    for (let i = 0; i < n; i++) fs.writeSync(fd, chunk)
    fs.fsyncSync(fd); fs.closeSync(fd)
    const wSecs = Number(process.hrtime.bigint() - t0) / 1e9
    fd = fs.openSync(f, 'r'); t0 = process.hrtime.bigint()
    while (fs.readSync(fd, chunk, 0, chunk.length, null) > 0) {}
    const rSecs = Number(process.hrtime.bigint() - t0) / 1e9
    const buf = Buffer.alloc(4096), size = fs.fstatSync(fd).size, k = 2000; t0 = process.hrtime.bigint()
    for (let i = 0; i < k; i++) fs.readSync(fd, buf, 0, 4096, Math.floor(Math.random() * (size / 4096 - 1)) * 4096)
    const qSecs = Number(process.hrtime.bigint() - t0) / 1e9; fs.closeSync(fd)
    return { dir, sizeMB: n * 4, writeMBs: +((n * 4) / wSecs).toFixed(1), readMBs: +((n * 4) / rSecs).toFixed(1), random4kIOPS: Math.round(k / qSecs), direct: false, note: 'Windows: the read numbers can include the memory cache' }
  } finally { try { fs.unlinkSync(f) } catch {} }
}

// Read-only checks a Windows user can run without admin.
export async function repairChecksWin() {
  const checks = [
    ['Drives and file systems', "Get-Volume | ? DriveLetter | Sort DriveLetter | Format-Table DriveLetter,FileSystemLabel,FileSystem,HealthStatus,@{n='SizeGB';e={[math]::Round($_.Size/1GB,1)}},@{n='FreeGB';e={[math]::Round($_.SizeRemaining/1GB,1)}} -AutoSize | Out-String -Width 200"],
    ['Drive health', "Get-PhysicalDisk | Format-Table FriendlyName,MediaType,HealthStatus,OperationalStatus,@{n='SizeGB';e={[math]::Round($_.Size/1GB)}} -AutoSize | Out-String -Width 200"],
    ['Errors in the last day (System log)', "Get-WinEvent -FilterHashtable @{LogName='System';Level=1,2;StartTime=(Get-Date).AddDays(-1)} -MaxEvents 25 -ErrorAction SilentlyContinue | Format-Table TimeCreated,ProviderName,Id,@{n='Message';e={($_.Message -split [char]10)[0]}} -AutoSize -Wrap | Out-String -Width 200"],
  ]
  const out = []
  for (const [name, script] of checks) { const j = await psJson('(' + script + ') | ConvertTo-Json -Compress', 20000); out.push({ name, cmd: 'powershell', ok: j != null, out: String(j || '').slice(0, 3000) }) }
  return out
}

export function computeOfferWin(gpus) {
  const vendor = (gpus.find(g => g.vendor !== 'intel') || gpus[0] || {}).vendor || 'none'
  const smi = fs.existsSync(path.join(SYS32, 'nvidia-smi.exe'))
  const steps = []
  if (vendor === 'nvidia' && !smi) steps.push('Install the latest NVIDIA Game Ready or Studio driver from nvidia.com/drivers (it includes CUDA for Ollama).')
  if (vendor === 'amd') steps.push('Install the latest AMD Adrenalin driver from amd.com/support. Ollama for Windows brings its own ROCm for supported Radeon cards.')
  if (vendor === 'intel' || vendor === 'none') steps.push('Ollama runs on the CPU here. Intel integrated graphics share system RAM, so there is nothing extra to install.')
  return { vendor, nvidiaSmi: smi, nvcc: !!whichWin('nvcc'), rocminfo: false, vulkan: !!whichWin('vulkaninfo'), steps, note: 'On Windows, Ollama includes its own CUDA and ROCm runtimes; only the graphics driver is needed. AIME never asks for admin.' }
}

// One-time firewall rule for LAN web chat, for an admin PowerShell window. AIME cannot see or change Windows Firewall rules without admin.
export function firewallWin(subnets, port) {
  return { ufw: 'windows', subnets, lines: subnets.map(s => 'New-NetFirewallRule -DisplayName "AIME LAN chat" -Direction Inbound -Protocol TCP -LocalPort ' + (+port) + ' -RemoteAddress ' + s + ' -Action Allow -Profile Private') }
}
