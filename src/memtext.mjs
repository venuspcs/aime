// Turning chat text into memory facts (AIME 3.0.2 "Remember ..." handling, moved here in 3.1.0). No network, no files.
const WORKY = /\b(fix|error|bug|broken|build|crash|fail|failing|code|script|app|install|compile|test|run|website|repo)\b/i
export function rememberIntent(text) {
  const t = String(text || '').trim().replace(/\s+/g, ' ')
  if (!t || t.length > 400 || /\?\s*$/.test(t)) return null
  let m = t.match(/^(?:hey\s+\w+[,!]?\s+)?(?:please\s+)?(?:remember|memorize|don'?t forget|do not forget|note|make a note|save)\b(?:\s+(?:that|this|for me|:))*\s*[:,-]?\s*(.{3,})$/i)
  if (m) { const f = m[1].replace(/[!.\s]+$/, ''); return f.length >= 3 && !/^(me|it|this|that)$/i.test(f) && !/^to\s/i.test(f) ? f : null }
  m = t.match(/^my\s+[a-z0-9' -]{1,40}?\s+(?:is|are|was|were)\s+.{2,200}$/i)
  if (m && !WORKY.test(t) && t.length <= 220) return t.replace(/[!.\s]+$/, '')
  return null
}
// first person -> about the user, so a fact reads the same to every model and every machine
export function aboutUser(fact) {
  return String(fact || '').trim()
    .replace(/\bI am\b|\bI'm\b/gi, 'the user is').replace(/\bI have\b|\bI've got\b|\bI've\b/gi, 'the user has')
    .replace(/\bI (live|work|own|drive|like|love|use|need|want|prefer|ride|eat|run)\b/g, (x, v) => 'the user ' + v + 's')
    .replace(/\bmy\b/gi, "the user's").replace(/\bmine\b/gi, "the user's").replace(/\bme\b/g, 'the user').replace(/\bI\b/g, 'the user')
    .replace(/^the user/, 'The user')
}
export const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
