import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import path from 'path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { indexLocalSessions } from './server/session-indexer'

function localSessionIndexer(): Plugin {
  const middleware = async (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void
  ) => {
    const pathname = request.url ? new URL(request.url, 'http://localhost').pathname : ''
    if (pathname !== '/api/local-sessions') return next()

    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('Cache-Control', 'no-store')

    const remoteAddress = request.socket.remoteAddress || ''
    if (!/^(?:127\.|::1$|::ffff:127\.)/.test(remoteAddress)) {
      response.statusCode = 403
      response.end(JSON.stringify({ error: 'Local session indexing is restricted to this computer' }))
      return
    }

    if (request.method !== 'GET') {
      response.statusCode = 405
      response.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }

    try {
      const forceRefresh = new URL(request.url, 'http://localhost').searchParams.get('refresh') === '1'
      response.end(JSON.stringify(await indexLocalSessions(forceRefresh)))
    } catch (error) {
      response.statusCode = 500
      response.end(JSON.stringify({
        error: error instanceof Error ? error.message : 'Failed to index local sessions',
      }))
    }
  }

  return {
    name: 'local-session-indexer',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig({
  plugins: [localSessionIndexer(), react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
})
