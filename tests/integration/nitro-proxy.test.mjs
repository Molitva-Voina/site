import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import test from 'node:test'

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

test('built Nitro forwards the browser API requests to the configured backend', { timeout: 15_000 }, async (t) => {
  const calls = []
  const backend = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    calls.push([req.method, req.url, body])
    res.end('from backend')
  })
  const apiPort = await listen(backend)
  t.after(() => backend.close())

  // Nitro treats port 0 as its default port, so select a local port before launching it.
  const probe = createServer()
  const port = await listen(probe)
  await new Promise(resolve => probe.close(resolve))
  const nitro = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../../', import.meta.url),
    env: {
      NODE_ENV: 'production',
      NITRO_HOST: '127.0.0.1',
      NITRO_PORT: String(port),
      NUXT_API_BASE: `http://127.0.0.1:${apiPort}`,
      NUXT_PUBLIC_API_BASE: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => nitro.kill())
  const origin = `http://127.0.0.1:${port}`
  let listening = false
  for await (const line of createInterface({ input: nitro.stdout })) {
    if (line.includes(`Listening on ${origin}`)) {
      listening = true
      break
    }
  }
  assert.ok(listening, 'Build the site before testing the Nitro server')
  const routes = [
    ['GET', '/api/v1/contact-channels', ''],
    ['GET', '/api/v1/occupations', ''],
    ['GET', '/api/v1/admin/occupations/1', ''],
    ['GET', '/api/v1/admin/prayer-import-runs?limit=1', ''],
    ['GET', '/api/v1/dioceses?limit=1', ''],
    ['POST', '/v1/group-invitations/accept', '{"token":"demo"}'],
  ]
  for (const [method, path, body] of routes) {
    const response = await fetch(origin + path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body || undefined,
      signal: AbortSignal.timeout(3000),
    })
    assert.equal(response.status, 200)
    assert.equal(await response.text(), 'from backend')
  }
  assert.deepEqual(calls, routes)
})
