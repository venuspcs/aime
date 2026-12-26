// Wrap the agent so it cannot see the session bus, AIME's config, or the network.
// The host Unix socket used by flatpak-spawn lives under the runtime dir.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const SANDBOX_REFUSAL = process.platform === 'win32'
  ? 'AIME will not run the agent: agent jobs need the Linux sandbox, which the Windows version does not have yet. Chat, the library, maps and Private Shared Memory still work.'   // 3.1.0 Windows
  : 'AIME will not run the agent: the sandbox is not available.'
export const SANDBOX_LEAK = 'AIME will not run the agent: the sandbox can still reach the host or the network.'

export function inFlatpak() {
  return fs.existsSync('/.flatpak-info') || process.env.AIME_FLATPAK === '1'
}

// Portal sub-sandbox. Never --host, and no allow-dbus, so the session bus stays out.
export function portalSandboxArgv(cmd, args, { projectDir, socketPath, homeDir, home, grokHome } = {}) {
  const bin = fs.existsSync('/usr/bin/flatpak-spawn') ? '/usr/bin/flatpak-spawn' : 'flatpak-spawn'
  // PATH only. Secrets go through a 0600 file, not --env, so they stay off the command line.
  const argv = [bin, '--sandbox', '--no-network', '--env=PATH=/app/node/bin:/app/bin:/usr/bin']
  // The portal sandbox starts from the desktop session environment, so HOME and GROK_HOME set by the
  // caller never arrive unless they are passed with --env. Without this Grok Build reads ~/.grok and asks to sign in.
  if (home) argv.push('--env=HOME=' + home)
  if (grokHome) argv.push('--env=GROK_HOME=' + grokHome)
  if (projectDir) argv.push(`--sandbox-expose-path=${projectDir}`, `--directory=${projectDir}`)
  if (socketPath) argv.push(`--sandbox-expose-path=${socketPath}`)
  if (homeDir) argv.push(`--sandbox-expose-path=${homeDir}`)
  argv.push('--', cmd, ...args)
  return argv
}

// Vars the bwrap child inherits and the portal sandbox would otherwise drop.
// Display, bus, and askpass are removed before spawn on both paths.
export const PORTAL_ENV_KEYS = ['AIME_LLM_KEY', 'AIME_JOB_ID', 'AIME_JOB_TOKEN', 'AIME_ROOT_URL', 'AIME_READ_ONLY', 'HOME', 'DSH_HOME', 'PATH']

export function probeArgs() {
  const source = `
const fs = require('fs')
const { spawnSync } = require('child_process')
const host = spawnSync('/usr/bin/flatpak-spawn', ['--host', '/bin/true'], { timeout: 2000 })
fs.writeSync(1, (host.status === 0 ? 'HOST_OK' : 'HOST_BLOCKED') + '\\n')
const net = require('net')
let finished = false
const done = (open) => {
  if (finished) return
  finished = true
  try { fs.writeSync(1, (open ? 'NET_OK' : 'NET_BLOCKED') + '\\n') } catch {}
  process.exit(0)
}
try {
  const socket = net.connect(443, '1.1.1.1')
  socket.setTimeout(800)
  socket.on('connect', () => { socket.destroy(); done(true) })
  socket.on('error', () => done(false))
  socket.on('timeout', () => { socket.destroy(); done(false) })
} catch {
  done(false)
}
`
  return [process.execPath, '-e', source]
}

export function probeClosed(text) {
  const out = String(text || '')
  return out.includes('HOST_BLOCKED') && out.includes('NET_BLOCKED') && !out.includes('HOST_OK') && !out.includes('NET_OK')
}

// Release builds always sandbox. AIME_SANDBOX=0 is ignored.
// AIME_BWRAP=refuse is fail-closed (tests use it to prove a missing bwrap).
export function resolveBwrap() {
  if (process.env.AIME_BWRAP === 'refuse') return ''
  const candidates = ['/app/bin/bwrap', '/usr/bin/bwrap', '/bin/bwrap']
  for (const p of candidates) {
    try { if (fs.statSync(p).isFile()) return p } catch { /* next */ }
  }
  return ''
}

// Everything under /run is hidden: the session bus, the system bus, the user's runtime folder and
// any other socket a service left there. Only BINDS (the job's own bridge folder) come back.
export function sandboxArgv(cmd, args, { runtimeDir, hide = [], projectDir, binds = [], bwrap } = {}) {
  const bin = bwrap || resolveBwrap()
  const argv = [
    bin, '--unshare-net', '--unshare-pid', '--new-session', '--die-with-parent',
    '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
  ]
  const hidden = ['/run']
  try { if (!fs.lstatSync('/var/run').isSymbolicLink()) hidden.push('/var/run') } catch { /* no /var/run */ }
  const uid = process.getuid?.()
  const runUser = uid != null ? `/run/user/${uid}` : ''
  for (const dir of [...hidden, runtimeDir, runUser, ...hide]) {
    if (!dir || !fs.existsSync(dir)) continue
    if (dir !== '/run' && dir !== '/var/run' && (dir === '/run/user' || dir.startsWith('/run/'))) continue   // already under the /run tmpfs
    argv.push('--tmpfs', dir)
  }
  // System software some distributions keep under /run (NixOS), read-only. These hold no sockets.
  for (const dir of ['/run/current-system', '/run/booted-system', '/run/opengl-driver', '/run/wrappers/bin']) {
    try { if (fs.existsSync(dir)) argv.push('--ro-bind', dir, dir) } catch { /* skip */ }
  }
  if (projectDir) argv.push('--bind', projectDir, projectDir)
  for (const dir of binds) if (dir) argv.push('--bind', dir, dir)
  argv.push('--', cmd, ...args)
  return argv
}

export function hiddenDirs() {
  const home = os.homedir()
  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config')
  const data = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  return [
    path.join(xdg, 'aime'),
    path.join(data, 'aime'),
    path.join(home, '.ssh'),
    path.join(home, '.var', 'app', 'io.github.venuspcs.AIME'),
  ].filter(dir => { try { return fs.existsSync(dir) } catch { return false } })
}
