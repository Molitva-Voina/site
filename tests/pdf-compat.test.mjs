import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'

test('PDF runtime supplies missing Promise.withResolvers in an isolated browser context only when needed', async () => {
  const source = await readFile(new URL('../shared/pdf-compat.ts', import.meta.url), 'utf8')
  const script = stripTypeScriptTypes(source).replace('export {}', '')
  const sandbox = {}
  runInNewContext('delete Promise.withResolvers', sandbox)
  runInNewContext(script, sandbox)
  const { promise, resolve } = runInNewContext('Promise.withResolvers()', sandbox)
  resolve('ready')
  assert.equal(await promise, 'ready')
  const failed = runInNewContext('Promise.withResolvers()', sandbox)
  failed.reject(new Error('cancelled'))
  await assert.rejects(failed.promise, /cancelled/)
  const native = runInNewContext('Promise.withResolvers', sandbox)
  runInNewContext(script, sandbox)
  assert.equal(runInNewContext('Promise.withResolvers', sandbox), native)
})
