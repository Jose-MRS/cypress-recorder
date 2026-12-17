import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { getRecorderScript } from './src/utils/recorderScript.js'

function setCorsHeaders(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.headers['access-control-request-private-network']) {
    res.setHeader('Access-Control-Allow-Private-Network', 'true')
  }
}

function cypressRecorderPlugin() {
  const recordedStepsQueue = []

  return {
    name: 'cypress-recorder-plugin',
    configureServer(server) {
      server.middlewares.use('/api/ping', (req, res) => {
        setCorsHeaders(req, res)
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          return res.end()
        }
        res.setHeader('Content-Type', 'application/json')
        res.statusCode = 200
        res.end(JSON.stringify({ ok: true }))
      })

      server.middlewares.use('/api/step', (req, res) => {
        setCorsHeaders(req, res)
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          return res.end()
        }
        if (req.method === 'POST') {
          const chunks = []
          req.on('data', chunk => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = Buffer.concat(chunks).toString('utf8')
              const data = JSON.parse(body)
              const step = data.step || data
              step._receivedAt = Date.now()
              recordedStepsQueue.push(step)
              if (recordedStepsQueue.length > 200) recordedStepsQueue.shift()

              server.ws.send({
                type: 'custom',
                event: 'cypress-flow:step',
                data: { step }
              })

              res.setHeader('Content-Type', 'application/json')
              res.statusCode = 200
              res.end(JSON.stringify({ status: 'ok' }))
            } catch {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Invalid JSON' }))
            }
          })
          return
        }
        res.statusCode = 405
        res.end()
      })

      server.middlewares.use('/api/poll-steps', (req, res) => {
        setCorsHeaders(req, res)
        if (req.method === 'OPTIONS') {
          res.statusCode = 204
          return res.end()
        }
        const url = new URL(req.url, 'http://127.0.0.1:5173')
        const since = parseInt(url.searchParams.get('since') || '0', 10)
        const newSteps = recordedStepsQueue.filter(s => (s._receivedAt || 0) > since)

        res.setHeader('Content-Type', 'application/json')
        res.statusCode = 200
        res.end(JSON.stringify({ steps: newSteps, serverTime: Date.now() }))
      })

      // Proxy leve para tentar abrir sites dentro do iframe e injetar o gravador automaticamente
      server.middlewares.use('/proxy', async (req, res) => {
        try {
          const reqUrl = new URL(req.url, 'http://127.0.0.1:5173')
          const target = reqUrl.searchParams.get('url')
          if (!target) {
            res.statusCode = 400
            return res.end('URL ausente')
          }

          const parsedTarget = new URL(target)
          if (!['http:', 'https:'].includes(parsedTarget.protocol)) {
            res.statusCode = 400
            return res.end('Protocolo inválido')
          }

          const upstream = await fetch(parsedTarget.toString(), {
            headers: {
              'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0',
              'Accept': req.headers['accept'] || 'text/html,application/xhtml+xml,*/*'
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(10000)
          })

          const finalUrl = upstream.url || parsedTarget.toString()
          const finalParsed = new URL(finalUrl)
          const contentType = upstream.headers.get('content-type') || 'application/octet-stream'

          // Copia headers removendo bloqueios de iframe/CSP
          upstream.headers.forEach((value, key) => {
            const lower = key.toLowerCase()
            if ([
              'x-frame-options',
              'content-security-policy',
              'content-security-policy-report-only',
              'cross-origin-opener-policy',
              'cross-origin-embedder-policy',
              'content-encoding',
              'content-length',
              'transfer-encoding'
            ].includes(lower)) return
            res.setHeader(key, value)
          })

          res.statusCode = upstream.status

          if (contentType.includes('text/html')) {
            let html = await upstream.text()
            const baseTag = `<base href="${finalParsed.origin}${finalParsed.pathname.replace(/[^/]*$/, '')}">`
            const injectedScript = `<script>${getRecorderScript('http://' + (req.headers.host || '127.0.0.1:5173'), true)}</script>`

            if (/<head[^>]*>/i.test(html)) {
              html = html.replace(/<head[^>]*>/i, match => `${match}\n${baseTag}`)
            } else {
              html = `${baseTag}\n${html}`
            }

            if (/<\/body>/i.test(html)) {
              html = html.replace(/<\/body>/i, `${injectedScript}\n</body>`)
            } else {
              html = `${html}\n${injectedScript}`
            }

            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            return res.end(html)
          }

          const arrayBuffer = await upstream.arrayBuffer()
          return res.end(Buffer.from(arrayBuffer))
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(`
            <div style="font-family:sans-serif;background:#090d16;color:#e2e8f0;padding:32px;text-align:center;min-height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;align-items:center;">
              <h3 style="color:#f87171;margin:0 0 8px;">Não foi possível carregar este site aqui dentro</h3>
              <p style="color:#94a3b8;font-size:13px;max-width:420px;line-height:1.5;">
                Este site bloqueia acesso por proxy ou está offline (${String(err?.message || 'Erro de conexão')}).<br/>
                Abra o site em uma aba normal do navegador e use o botão <b>Favorito</b> ou <b>Copiar F12</b> acima!
              </p>
            </div>
          `)
        }
      })
    }
  }
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cypressRecorderPlugin()
  ],
})
