// 3.3.0 Control 1 (Separation of Authority):
// Deterministic secret redaction and subprocess environment isolation.
// Runs outside the model so credentials never enter the agent sandbox or leak into logs/prompts/memory.

const SECRET_PATTERNS = [
  { kind: 'PRIVATE_KEY', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g },
  { kind: 'AWS_KEY', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: 'GITHUB_TOKEN', re: /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { kind: 'ANTHROPIC_KEY', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { kind: 'OPENAI_KEY', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g },
  { kind: 'XAI_KEY', re: /\bxai-[A-Za-z0-9_-]{20,}\b/g },
  { kind: 'STRIPE_KEY', re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { kind: 'SLACK_TOKEN', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: 'HF_TOKEN', re: /\bhf_[A-Za-z0-9]{20,}\b/g },
  { kind: 'BEARER_TOKEN', re: /(\bBearer\s+)[A-Za-z0-9._~+/=-]{16,}\b/gi, keepGroup1: true },
  { kind: 'URL_CRED', re: /(https?:\/\/[^\s/:@]+:)([^\s/@]+)(@)/gi, urlCred: true },
  { kind: 'ENV_SECRET', re: /(\b[A-Z0-9_]*(?:API_KEY|SECRET_KEY|ACCESS_KEY|AUTH_TOKEN|PRIVATE_KEY|PASSWORD|PASSWD|CLIENT_SECRET|SIGNING_KEY|TOKEN)\s*[=:]\s*["']?)([A-Za-z0-9._~+/=-]{12,})(["']?)/gi, kvSecret: true },
]

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function scrubSecrets(text, extraSecrets = []) {
  let out = String(text ?? '')
  if (!out) return out
  for (const raw of extraSecrets || []) {
    const s = String(raw || '')
    if (s.length >= 8 && out.includes(s)) {
      out = out.replace(new RegExp(escapeRe(s), 'g'), '[REDACTED:RUNTIME_SECRET]')
    }
  }
  for (const p of SECRET_PATTERNS) {
    if (p.keepGroup1) {
      out = out.replace(p.re, (_, g1) => `${g1}[REDACTED:${p.kind}]`)
    } else if (p.urlCred) {
      out = out.replace(p.re, (_, g1, _pw, g3) => `${g1}[REDACTED:${p.kind}]${g3}`)
    } else if (p.kvSecret) {
      out = out.replace(p.re, (_, g1, val, g3) => {
        if (/^\[REDACTED:/.test(val)) return `${g1}${val}${g3}`
        return `${g1}[REDACTED:${p.kind}]${g3}`
      })
    } else {
      out = out.replace(p.re, `[REDACTED:${p.kind}]`)
    }
  }
  return out
}

export function hasSecretLeak(text, extraSecrets = []) {
  const s = String(text ?? '')
  return scrubSecrets(s, extraSecrets) !== s
}

const SENSITIVE_ENV_RE = /(?:^|_)(?:SECRET|TOKEN|API_KEY|APIKEY|PASS|PASSWORD|PASSWD|CREDENTIAL|PRIVATE_KEY|AUTH|COOKIE|SESSION_KEY)(?:$|_)|^(?:AWS_|GITHUB_|GH_|OPENAI_|ANTHROPIC_|XAI_|STRIPE_|NPM_TOKEN|PYPI_TOKEN|DOCKER_|KUBECONFIG|SSH_AUTH_SOCK|SSH_AGENT_PID|GPG_AGENT_INFO|GNUPGHOME|AZURE_|GCP_|GOOGLE_APPLICATION_CREDENTIALS|HF_TOKEN|HUGGING_FACE_HUB_TOKEN|CLOUDFLARE_|CF_API)/i

// Strip host credentials from subprocess env before launching an agent or untrusted tool.
// Explicit allowlist overrides (e.g. AIME_JOB_ID, AIME_READ_ONLY) remain intact.
export function scrubEnvForAgent(env = process.env, allowKeys = []) {
  const allow = new Set([
    'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TERM', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ',
    'TMPDIR', 'TEMP', 'TMP', 'XDG_RUNTIME_DIR', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME',
    'DSH_HOME', 'AIME_JOB_ID', 'AIME_READ_ONLY', 'AIME_ROOT_URL', 'NODE_OPTIONS',
    ...allowKeys,
  ])
  const clean = {}
  for (const [k, v] of Object.entries(env || {})) {
    if (v === undefined) continue
    if (allow.has(k)) { clean[k] = v; continue }
    if (SENSITIVE_ENV_RE.test(k)) continue
    clean[k] = v
  }
  return clean
}
