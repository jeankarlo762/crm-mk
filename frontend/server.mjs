// Servidor de produção do frontend: serve o build estático como SPA
// (qualquer rota devolve index.html, o React Router resolve o resto).
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import handler from 'serve-handler'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3000

http
  .createServer((req, res) =>
    handler(req, res, {
      public: path.join(__dirname, 'dist'),
      rewrites: [{ source: '**', destination: '/index.html' }],
      headers: [
        { source: 'assets/**', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
        { source: 'index.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      ],
    }),
  )
  .listen(PORT, '0.0.0.0', () => console.log(`CRM MK (frontend) em http://localhost:${PORT}`))
