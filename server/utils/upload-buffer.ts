import { createHash, randomUUID } from 'node:crypto'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unlink } from 'node:fs/promises'
import { createError, type H3Event } from 'h3'

let inFlight = 0

export type UploadBuffer = {
  signal: AbortSignal
  write: (source: AsyncIterable<Buffer>, limit: number, pdf: boolean) => Promise<void>
  body: () => AsyncGenerator<Uint8Array>
  size: number
  checksum: string
}

export async function withUploadBuffer<T>(event: H3Event, run: (file: UploadBuffer) => Promise<T>) {
  if (inFlight >= 4) throw createError({ statusCode: 503, message: 'Все места загрузки заняты. Повторите позже.' })
  inFlight++
  const controller = new AbortController()
  const cancel = () => controller.abort()
  event.node.res.once('close', cancel)
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(360_000)])
  let handle
  try {
    const path = join(process.env.LIBRARY_SPOOL_DIR || tmpdir(), randomUUID())
    const fd = await open(path, 'wx+', 0o600)
    handle = fd
    // Keep only the open descriptor, including across retries. The OS reclaims it on exit.
    await unlink(path)
    const file: UploadBuffer = {
      signal, size: 0, checksum: '',
      async write(source, limit, pdf) {
        const hash = createHash('sha256')
        const magic = Buffer.alloc(5)
        for await (const chunk of source) {
          signal.throwIfAborted()
          if (file.size < 5) chunk.copy(magic, file.size, 0, 5 - file.size)
          file.size += chunk.length
          if (file.size > limit) throw createError({ statusCode: 413, message: 'Файл превышает допустимый размер.' })
          hash.update(chunk)
          await fd.writeFile(chunk)
        }
        if (!file.size || (pdf && magic.toString('ascii') !== '%PDF-')) {
          throw createError({ statusCode: 415, message: 'Неверный формат файла.' })
        }
        file.checksum = hash.digest('hex')
      },
      async *body() {
        const block = Buffer.allocUnsafe(64 * 1024)
        for (let offset = 0; offset < file.size;) {
          signal.throwIfAborted()
          const { buffer, bytesRead } = await fd.read(block, 0, 64 * 1024, offset)
          if (!bytesRead) throw new Error('Unexpected end of upload')
          offset += bytesRead
          yield buffer.subarray(0, bytesRead)
        }
      },
    }
    return await run(file)
  }
  catch (error) {
    if (signal.aborted) throw createError({ statusCode: 408, message: 'Передача файла прервана.' })
    throw error
  }
  finally {
    inFlight--
    event.node.res.off('close', cancel)
    controller.abort()
    await handle?.close()
  }
}
