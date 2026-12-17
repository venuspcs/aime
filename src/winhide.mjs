// 3.1.0 Windows: the server runs with no console (DETACHED_PROCESS), so every console child (ollama, git, nvidia-smi, powershell)
// would open its own visible console window. Default windowsHide: true for every child_process call. No effect on Linux.
import cp from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'

const isOpts = v => v !== null && typeof v === 'object' && !Array.isArray(v)
function hide(args, at) {
  const v = args[at]
  if (isOpts(v)) args[at] = { windowsHide: true, ...v }
  else if (v === undefined) args[at] = { windowsHide: true }
  else if (typeof v === 'function') args.splice(at, 0, { windowsHide: true })
  return args
}
if (process.platform === 'win32' && !cp.__aimeHidden) {
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork']) {
    const orig = cp[name]
    cp[name] = function (file, ...rest) { const at = Array.isArray(rest[0]) ? 1 : 0; return orig.call(this, file, ...hide(rest, at)) }
  }
  for (const name of ['exec', 'execSync']) {
    const orig = cp[name]
    cp[name] = function (cmd, ...rest) { return orig.call(this, cmd, ...hide(rest, 0)) }
  }
  Object.defineProperty(cp, '__aimeHidden', { value: true })
  syncBuiltinESMExports()
}
