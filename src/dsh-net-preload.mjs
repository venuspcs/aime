// Preloaded into dsh child processes so slow local Ollama prompt prefill / reasoning
// does not trip Node/undici's built-in 300 s headersTimeout or bodyTimeout.
try {
  const undici = await import('undici')
  const timeoutMs = Number(process.env.AIME_UNDICI_TIMEOUT_MS || 0)
  const agent = new undici.Agent({
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
  })
  undici.setGlobalDispatcher(agent)
  const sym = Symbol.for('undici.globalDispatcher.1')
  if (globalThis[sym] !== undefined) globalThis[sym] = agent
} catch {
  // undici not resolvable in this environment; Node's default dispatcher stays active
}
