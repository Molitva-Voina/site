import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

const listen = async server => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

test('library streams parallel uploads, retries PUT and cancels disconnected requests', { timeout: 90000 }, async t => {
  const size = 99 * 1024 * 1024
  let prepared = 0
  let writes = 0
  let completed = 0
  const backend = createServer(async (req, res) => {
    let count = 0
    for await (const chunk of req) count += chunk.length
    res.setHeader('content-type', 'application/json')
    if (req.method === 'PUT') {
      assert.equal(count, size)
      if (++writes === 1) res.statusCode = 503
      return res.end()
    }
    if (req.url.endsWith('/complete')) {
      completed++
      return res.end(JSON.stringify({ data: { id: 'asset' } }))
    }
    prepared++
    res.end(JSON.stringify({ data: { uploadUrl: 'http://127.0.0.1:' + api + '/storage', uploadId: 'session', requiredHeaders: {} } }))
  })
  const api = await listen(backend)
  t.after(() => backend.close())
  const probe = createServer()
  const port = await listen(probe)
  probe.close()
  const child = spawn(process.execPath, ['.output/server/index.mjs'], {
    cwd: new URL('../../', import.meta.url),
    env: { NODE_ENV: 'production', NITRO_HOST: '127.0.0.1', NITRO_PORT: String(port), NUXT_API_BASE: 'http://127.0.0.1:' + api },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  await once(child.stdout, 'data')
  const rss = () => Number(readFileSync('/proc/' + child.pid + '/status', 'utf8').match(/^VmRSS:\s*(\d+)/m)[1])
  const baseline = rss()
  let peak = baseline
  const timer = setInterval(() => { peak = Math.max(peak, rss()) }, 20)
  t.after(() => clearInterval(timer))
  const send = async (abort = false) => {
    const controller = new AbortController()
    async function * body() {
      yield '--file\r\nContent-Disposition: form-data; name="kind"\r\n\r\nBOOK_DOCUMENT\r\n--file\r\nContent-Disposition: form-data; name="file"; filename="book.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-'
      const bytes = Buffer.alloc(65536)
      for (let i = 5; i < size; i += bytes.length) {
        if (abort && i > 1048576) { await sleep(20); controller.abort(); return }
        yield bytes.subarray(0, size - i)
      }
      yield '\r\n--file--\r\n'
    }
    return fetch('http://127.0.0.1:' + port + '/__library-upload', {
      headers: { 'content-type': 'multipart/form-data; boundary=file', authorization: 'Bearer test' },
      method: 'POST', body: body(), duplex: 'half', signal: controller.signal,
    })
  }
  await assert.rejects(send(true), { name: 'AbortError' })
  const results = await Promise.all([send(), send(), send()])
  for (const result of results) assert.equal(result.status, 200, await result.text())
  assert.deepEqual([prepared, writes, completed], [3, 4, 3])
  t.diagnostic('Nitro RSS KiB baseline=' + baseline + ' peak=' + peak)
  assert.ok(peak - baseline < 256 * 1024)
})
