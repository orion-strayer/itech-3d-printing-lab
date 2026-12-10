// Tiny static server for the prototype page (browsers won't load ES modules from file://).
//   node serve.mjs [port]   → http://localhost:5180
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('../../', import.meta.url))
const port = Number(process.argv[2] ?? process.env.PORT ?? 5180)
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' }

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '')
  // The engine lives in the app (app/src/features/diagnosis/); serve that folder too.
  const shared = path.replaceAll('\\', '/').startsWith('app/src/features/diagnosis/')
  const base = shared ? repo : root
  const file = join(base, path || 'index.html')
  if (!file.startsWith(base)) return res.writeHead(403).end()
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': 'http://localhost:5173' }).end(body)
  } catch {
    res.writeHead(404).end('Not found')
  }
}).listen(port, () => console.log(`Diagnosis prototype on http://localhost:${port}`))
