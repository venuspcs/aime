// Scripted OpenAI-compatible model for the Grok Build end-to-end test.
import http from 'node:http'
import fs from 'node:fs'
const port = +process.argv[2]
const log = process.argv[3] || '/tmp/mock-tools.log'
let step = 0
http.createServer((req, res) => {
  if (req.url === '/api/version') return res.end('{"version":"mock"}')
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b', size: 1, details: { parameter_size: '7B' }, capabilities: ['completion', 'tools'] }] }))
  if (req.url === '/api/ps') return res.end('{"models":[]}')
  let b = ''
  req.on('data', d => b += d)
  req.on('end', () => {
    if (!/chat\/completions/.test(req.url)) { res.writeHead(404); return res.end('{}') }
    const j = JSON.parse(b || '{}')
    fs.appendFileSync(log, JSON.stringify({ url: req.url, auth: req.headers.authorization || '', hdrs: Object.keys(req.headers).join(','), tools: (j.tools || []).map(t => t.function?.name), stream: !!j.stream, n: (j.messages || []).length }) + '\n')
    const msgs = j.messages || []
    const toolDone = msgs.some(m => m.role === 'tool')
    let delta, finish
    if (!toolDone && step === 0) {
      step = 1
      const names = (j.tools || []).map(t => t.function?.name)
      const writeName = names.includes('write') ? 'write' : (names.find(n => /write/i.test(n)) || 'write')
      const wt = (j.tools || []).find(t => t.function?.name === writeName)
      const props = wt?.function?.parameters?.properties || {}
      const args = {}
      for (const k of Object.keys(props)) {
        if (/path|file/i.test(k)) args[k] = 'hello.txt'
        else if (/content/i.test(k)) args[k] = 'Hello from Grok Build inside AIME\n'
      }
      if (!Object.keys(args).length) { args.file_path = 'hello.txt'; args.content = 'Hello from Grok Build inside AIME\n' }
      delta = { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: writeName, arguments: JSON.stringify(args) } }] }
      finish = 'tool_calls'
    } else {
      delta = { role: 'assistant', content: 'I wrote hello.txt.' }
      finish = 'stop'
    }
    if (j.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: null }] }) + '\n\n')
      res.write('data: ' + JSON.stringify({ id: 'c1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: finish }] }) + '\n\n')
      return res.end('data: [DONE]\n\n')
    }
    res.end(JSON.stringify({ id: 'c1', object: 'chat.completion', choices: [{ index: 0, message: delta, finish_reason: finish }] }))
  })
}).listen(port, '127.0.0.1')
