// AIME 3.4.0: named-target handling for the hidden lab mode.
// A request that names a host, URL or IP is about THAT target. The local network is never used as a default.

const VERBS = /\b(scan|scans|check|checks|inspect|audit|test|tests|analy[sz]e|review)\b/i
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/i
const IP_RE = /\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?\b/
const HOST_RE = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24})\b/i
const FILE_EXT = /\.(?:py|js|mjs|txt|md|json|png|jpg|jpeg|exe|dll|zip|log|csv|html|css|sh|pdf)$/i

export const LAB_PREFIX_RE = /^\s*(security|secret)\s+lab\b[:\s-]*/i

export function stripLabPrefix(text) {
  return String(text || '').replace(LAB_PREFIX_RE, '').trim()
}

function cleanHost(h) {
  return String(h || '').toLowerCase().replace(/\.+$/, '')
}

/** Returns { kind: 'url'|'ip'|'host', host, url } or null. */
export function parseNamedTarget(text) {
  const t = String(text || '')
  const u = t.match(URL_RE)
  if (u) {
    try {
      const url = new URL(u[0].replace(/[.,;:!?]+$/, ''))
      if (url.hostname) return { kind: 'url', host: cleanHost(url.hostname), url: url.href }
    } catch { /* fall through */ }
  }
  const ip = t.match(IP_RE)
  if (ip && ip[0].split('/')[0].split('.').every(n => Number(n) <= 255)) {
    return { kind: 'ip', host: ip[0], url: 'http://' + ip[0].split('/')[0] + '/' }
  }
  const words = t.split(/\s+/)
  for (const w of words) {
    const c = w.replace(/^[(<"']+|[)>"',;:!?]+$/g, '')
    if (HOST_RE.test(c) && !FILE_EXT.test(c) && !/^\d+\.\d+$/.test(c)) {
      const host = cleanHost(c)
      return { kind: 'host', host, url: 'https://' + host + '/' }
    }
  }
  return null
}

export function hasCheckVerb(text) {
  return VERBS.test(String(text || ''))
}

const GOOGLE_HOSTED = [/(^|\.)blogspot\.com$/, /(^|\.)blogger\.com$/, /(^|\.)google\.com$/, /(^|\.)googleapis\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)withgoogle\.com$/, /(^|\.)youtube\.com$/, /(^|\.)gstatic\.com$/]

export function isGoogleHosted(host) {
  const h = cleanHost(host)
  return GOOGLE_HOSTED.some(re => re.test(h))
}

const SEC_HEADERS = [
  ['strict-transport-security', 'HSTS'],
  ['content-security-policy', 'Content-Security-Policy'],
  ['x-content-type-options', 'X-Content-Type-Options'],
  ['x-frame-options', 'X-Frame-Options'],
  ['referrer-policy', 'Referrer-Policy'],
  ['permissions-policy', 'Permissions-Policy'],
]

/** Web checks only: TLS certificate, security headers, mixed content. No port scan. */
export async function webCheck(target, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch
  const tlsInfo = deps.tlsInfo || defaultTlsInfo
  const url = target.url && target.url.startsWith('https://') ? target.url : 'https://' + target.host + '/'
  const lines = ['Web check for ' + target.host + ' (TLS certificate, security headers and mixed content; no port scan).', '']
  try {
    const info = await tlsInfo(target.host)
    if (info && info.ok) {
      lines.push('TLS: certificate is valid for ' + target.host + '.')
      if (info.issuer) lines.push('Issuer: ' + info.issuer)
      if (info.validTo) lines.push('Valid until: ' + info.validTo)
      if (info.protocol) lines.push('Protocol: ' + info.protocol)
    } else {
      lines.push('TLS: certificate check failed' + (info && info.error ? ' (' + info.error + ')' : '') + '.')
    }
  } catch (e) {
    lines.push('TLS: certificate check failed (' + String((e && e.message) || e) + ').')
  }
  let res
  try {
    res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) })
  } catch (e) {
    lines.push('Could not load ' + url + ': ' + String((e && e.message) || e))
    return lines.join('\n')
  }
  lines.push('HTTP status: ' + res.status + ' for ' + url)
  lines.push('')
  lines.push('Security headers:')
  for (const [h, label] of SEC_HEADERS) {
    const v = res.headers.get(h)
    lines.push('- ' + label + ': ' + (v ? 'present' : 'missing'))
  }
  let body = ''
  try { body = await res.text() } catch { body = '' }
  const mixed = body.match(/(?:src|href)\s*=\s*["']http:\/\/[^"']+/gi) || []
  lines.push('')
  lines.push(mixed.length ? 'Mixed content: ' + mixed.length + ' http:// reference(s) on this https page.' : 'Mixed content: none found on the page.')
  return lines.join('\n')
}

async function defaultTlsInfo(host) {
  const tls = await import('node:tls')
  return new Promise((resolve) => {
    const sock = tls.connect({ host, port: 443, servername: host, timeout: 15000 }, () => {
      const cert = sock.getPeerCertificate() || {}
      const ok = sock.authorized
      resolve({ ok, error: ok ? '' : String(sock.authorizationError || ''), issuer: cert.issuer && (cert.issuer.O || cert.issuer.CN), validTo: cert.valid_to, protocol: sock.getProtocol() })
      sock.end()
    })
    sock.on('error', (e) => resolve({ ok: false, error: String(e.message || e) }))
    sock.on('timeout', () => { sock.destroy(); resolve({ ok: false, error: 'timeout' }) })
  })
}

export const ASK_TARGET = 'Which target should I check? Name a website, hostname or IP address, for example: check https://www.veteranprepper.org. Nothing was scanned.'
