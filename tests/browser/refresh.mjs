import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import ts from 'typescript'

for (const backend of ['IndexedDB', 'Web Locks']) {
  test(`two Firefox contexts rotate one HttpOnly cookie in order using ${backend}`, { timeout: 35000 }, async t => {
    const source = readFileSync(new URL('../../shared/api/auth.ts', import.meta.url), 'utf8')
      .replace("import { apiRequest, authHeaders } from './client'", `
        const apiRequest = async () => ({ data: await (await fetch('/rotate', { method: 'POST' })).json() })
        ${backend === 'IndexedDB' ? 'const navigator = {}' : ''}
      `)
      .replaceAll('import.meta.server', 'false')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    const profile = mkdtempSync(join(tmpdir(), 'site-browser-'))
    const sent = []
    const ready = []
    const result = Promise.withResolvers()
    let done = 0
    const server = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'text/html')
      switch (req.url) {
        case '/':
          res.setHeader('Set-Cookie', 'session=0; Path=/; HttpOnly')
          return res.end('<iframe src="/tab"></iframe><iframe src="/tab"></iframe>')
        case '/tab':
          return res.end(`<script type="module">
            ${outputText}
            try {
              if (document.cookie.includes('session=')) throw Error('cookie exposed')
              if ('${backend}' === 'Web Locks' && !navigator.locks) throw Error('locks unavailable')
              await fetch('/ready')
              await Promise.all([refreshRequest(), refreshRequest()])
              await fetch('/done')
            } catch (e) { await fetch('/error?' + encodeURIComponent(e.message)) }
          </script>`)
        case '/ready':
          ready.push(res)
          if (ready.length === 2) ready.forEach(r => r.end('ready'))
          return
        case '/rotate': {
          const id = sent.push(req.headers.cookie)
          return setTimeout(() => {
            res.setHeader('Set-Cookie', `session=${id}; Path=/; HttpOnly`)
            res.end(JSON.stringify({ accessToken: String(id) }))
          }, 160)
        }
        case '/done':
          if (++done === 2) result.resolve()
          return res.end()
        default:
          if (req.url.startsWith('/error?')) result.reject(Error(decodeURIComponent(req.url.slice(7))))
          return res.end()
      }
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const firefox = spawn('firefox', ['--headless', '--no-remote', '--profile', profile,
      `http://127.0.0.1:${server.address().port}/`], { stdio: 'ignore' })
    firefox.on('error', result.reject)
    firefox.on('exit', () => result.reject(Error('Firefox exited before test completion')))
    t.after(async () => {
      server.close()
      server.closeAllConnections()
      if (firefox.pid && firefox.exitCode === null && !firefox.signalCode) {
        const closed = once(firefox, 'exit')
        firefox.kill()
        await closed
      }
      rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
    })
    await result.promise
    assert.deepEqual(sent, ['session=0', 'session=1'])
  })
}
