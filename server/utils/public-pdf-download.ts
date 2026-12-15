import type { UploadBuffer } from './upload-buffer'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { request as requestHttp } from 'node:http'
import { request as requestHttps } from 'node:https'
import { createError } from 'h3'

const MAX_PDF_BYTES = 100 * 1024 * 1024
const MAX_REDIRECTS = 5
const DOWNLOAD_TIMEOUT_MS = 180_000

interface DownloadedPdf {
  data: UploadBuffer
  filename: string
}

const isPublicIpv4 = (address: string) => {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const a = parts[0] ?? -1
  const b = parts[1] ?? -1
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false
  if (a === 100 && b >= 64 && b <= 127) return false
  if (a === 169 && b === 254) return false
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && (b === 0 || b === 168)) return false
  if (a === 198 && (b === 18 || b === 19 || b === 51)) return false
  if (a === 203 && b === 0) return false
  return true
}

const isPublicIp = (address: string) => {
  const family = isIP(address)
  if (family === 4) return isPublicIpv4(address)
  if (family !== 6) return false
  const normalized = address.toLowerCase()
  if (normalized.startsWith('::ffff:')) return isPublicIpv4(normalized.slice(7))
  return normalized.startsWith('2') || normalized.startsWith('3')
}

const resolvePublicTarget = async (url: URL) => {
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw createError({ statusCode: 400, message: 'Ссылка должна начинаться с http:// или https://.' })
  }
  if (url.username || url.password) {
    throw createError({ statusCode: 400, message: 'Ссылки с логином и паролем не поддерживаются.' })
  }
  if ((url.protocol === 'http:' && url.port && url.port !== '80') || (url.protocol === 'https:' && url.port && url.port !== '443')) {
    throw createError({ statusCode: 400, message: 'Для интернет-ссылки разрешены только стандартные порты 80 и 443.' })
  }

  const literalFamily = isIP(url.hostname)
  const addresses = literalFamily
    ? [{ address: url.hostname, family: literalFamily }]
    : await lookup(url.hostname, { all: true, verbatim: true }).catch(() => [])
  if (!addresses.length || addresses.some(entry => !isPublicIp(entry.address))) {
    throw createError({ statusCode: 400, message: 'Ссылка должна вести на общедоступный интернет-адрес.' })
  }
  return addresses[0]!
}

const contentDispositionFilename = (header: string | string[] | undefined) => {
  const value = Array.isArray(header) ? header[0] : header
  if (!value) return ''
  const encoded = value.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1]
  if (encoded) {
    try { return decodeURIComponent(encoded.replace(/^"|"$/g, '')) }
    catch { /* fall through to the plain filename */ }
  }
  return value.match(/filename\s*=\s*"([^"]+)"/i)?.[1]
    || value.match(/filename\s*=\s*([^;]+)/i)?.[1]?.trim()
    || ''
}

const safeFilename = (candidate: string) => {
  const clean = candidate
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]/g, '_')
    .trim()
    .slice(0, 220)
  if (!clean) return 'book.pdf'
  return clean.toLocaleLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`
}

const decodedPathFilename = (url: URL) => {
  const value = url.pathname.split('/').pop() || ''
  try { return decodeURIComponent(value) }
  catch { return value }
}

const requestPdf = async (url: URL, data: UploadBuffer, redirects = 0): Promise<DownloadedPdf> => {
  const target = await resolvePublicTarget(url)
  const requester = url.protocol === 'https:' ? requestHttps : requestHttp

  return await new Promise<DownloadedPdf>((resolve, reject) => {
    const request = requester({
      signal: data.signal,
      protocol: url.protocol,
      hostname: target.address,
      family: target.family,
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: 'GET',
      headers: {
        host: url.host,
        accept: 'application/pdf,application/octet-stream;q=0.8,*/*;q=0.1',
        'user-agent': 'MolitvaVoina-LibraryImporter/1.0',
      },
      ...(url.protocol === 'https:' && !isIP(url.hostname) ? { servername: url.hostname } : {}),
    }, (response) => {
      const status = response.statusCode || 0
      const location = response.headers.location
      if (status >= 300 && status < 400 && location) {
        response.resume()
        if (redirects >= MAX_REDIRECTS) {
          reject(createError({ statusCode: 400, message: 'Ссылка содержит слишком много перенаправлений.' }))
          return
        }
        let redirected: URL
        try { redirected = new URL(location, url) }
        catch {
          reject(createError({ statusCode: 400, message: 'Сайт вернул некорректное перенаправление.' }))
          return
        }
        void requestPdf(redirected, data, redirects + 1).then(resolve, reject)
        return
      }
      if (status < 200 || status >= 300) {
        response.resume()
        reject(createError({ statusCode: 400, message: `Не удалось скачать PDF по ссылке: сервер ответил ${status}.` }))
        return
      }

      const declaredLength = Number(response.headers['content-length'] || 0)
      if (declaredLength > MAX_PDF_BYTES) {
        response.resume()
        reject(createError({ statusCode: 413, message: 'PDF по ссылке превышает 100 МБ.' }))
        return
      }

      void data.write(response, MAX_PDF_BYTES, true).then(() => {
        const headerName = contentDispositionFilename(response.headers['content-disposition'])
        resolve({ data, filename: safeFilename(headerName || decodedPathFilename(url)) })
      }, reject)
    })

    request.setTimeout(DOWNLOAD_TIMEOUT_MS, () => {
      request.destroy(createError({ statusCode: 504, message: 'Сайт слишком долго не отвечает.' }))
    })
    request.on('error', reject)
    request.end()
  })
}

export const downloadPublicPdf = async (value: string, data: UploadBuffer) => {
  let url: URL
  try { url = new URL(value) }
  catch { throw createError({ statusCode: 400, message: 'В path указана некорректная интернет-ссылка.' }) }
  return await requestPdf(url, data)
}
