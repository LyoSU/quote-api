const https = require('https')
const http = require('http')
const dns = require('dns')
const net = require('net')
const sharp = require('sharp')
const redactToken = require('./redact-token')

const REQUEST_TIMEOUT_MS = 10000
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024
const MAX_REDIRECTS = 5
// The byte cap bounds the download, not the decode: a 20 MB PNG of one flat
// colour can decode to gigabytes of pixels in canvas. Anything over this many
// pixels is downscaled by sharp (which streams) before canvas ever sees it —
// a quote never draws an image anywhere near this large.
const MAX_DECODED_PIXELS = 25 * 1000 * 1000
const MAX_DECODED_SIDE = 4096
// Past this even sharp's streaming resize is minutes of CPU: refused outright.
const MAX_INPUT_PIXELS = 268 * 1000 * 1000

// SSRF guard: media/avatar URLs come from the request body, so without this
// a caller could make the server fetch cloud metadata (169.254.169.254),
// localhost or other containers on the docker network. Private addresses are
// refused after DNS resolution (and the connection uses that checked address,
// so DNS rebinding can't swap it), on every redirect hop. The self-hosted Bot
// API server (BOT_API_ROOT) may legitimately be internal: its file-download
// route (same origin, /file/bot…) is allowed, nothing else on that host — the
// same loader fetches caller-supplied URLs. Hosts in IMAGE_HOST_ALLOWLIST
// (comma-separated) are allowed outright. Tests that serve fixtures from
// localhost set ALLOW_PRIVATE_IMAGE_URLS=1.
function isPrivateIp (ip) {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase()
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
    if (mapped) return isPrivateIp(mapped[1])
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || /^ff/.test(v)
  }
  const [a, b] = ip.split('.').map(Number)
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
}

function isAllowed (parsed) {
  // An explicit switch: '0' / 'false' must not turn the guard off.
  if (/^(1|true|yes|on)$/i.test(process.env.ALLOW_PRIVATE_IMAGE_URLS || '')) return true
  if (process.env.BOT_API_ROOT) {
    try {
      const root = new URL(process.env.BOT_API_ROOT)
      // pathname is already normalized, so ../ can't climb out of the prefix.
      const filePrefix = root.pathname.replace(/\/+$/, '') + '/file/bot'
      if (parsed.origin === root.origin && parsed.pathname.startsWith(filePrefix)) return true
    } catch (_) {}
  }
  const host = parsed.hostname.toLowerCase()
  return (process.env.IMAGE_HOST_ALLOWLIST || '').split(',')
    .some((h) => h.trim() && h.trim().toLowerCase() === host)
}

function guardedLookup (hostname, options, callback) {
  dns.lookup(hostname, options, (err, address, family) => {
    if (err) return callback(err)
    const list = Array.isArray(address) ? address : [{ address, family }]
    const blocked = list.find((a) => isPrivateIp(a.address))
    if (blocked) return callback(new Error(`Refusing private address ${blocked.address} for ${hostname}`))
    callback(null, address, family)
  })
}

function doRequest (url, filter, redirectCount) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const transport = parsed.protocol === 'https:' ? https : http

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return reject(new Error(`Unsupported protocol ${parsed.protocol} for ${redactToken(url)}`))
    }

    const options = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      headers: { 'User-Agent': 'curl/8.4.0' }
    }

    if (!isAllowed(parsed)) {
      // IP literals skip DNS lookup entirely, so check them up front.
      const literal = parsed.hostname.replace(/^\[|\]$/g, '')
      if (net.isIP(literal)) {
        if (isPrivateIp(literal)) return reject(new Error(`Refusing private address ${literal}`))
      } else {
        options.lookup = guardedLookup
      }
    }

    const req = transport.get(options, (res) => {
      // Follow redirects (301, 302, 307, 308)
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        if (redirectCount >= MAX_REDIRECTS) {
          return reject(new Error(`Too many redirects (${MAX_REDIRECTS}) for ${redactToken(url)}`))
        }
        // A malformed Location throws here, outside the Promise executor —
        // uncaught, that would take the whole process down.
        let redirectUrl
        try {
          redirectUrl = new URL(res.headers.location, url).href
        } catch (err) {
          return reject(new Error(`Invalid redirect location for ${redactToken(url)}`))
        }
        return resolve(doRequest(redirectUrl, filter, redirectCount + 1))
      }

      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume()
        return reject(new Error(`HTTP ${res.statusCode} for ${redactToken(url)}`))
      }

      if (filter && filter(res.headers)) {
        res.resume()
        return resolve(Buffer.concat([]))
      }

      const chunks = []
      let totalBytes = 0

      res.on('error', (err) => reject(err))
      res.on('data', (chunk) => {
        totalBytes += chunk.length
        if (totalBytes > MAX_RESPONSE_BYTES) {
          req.destroy()
          res.destroy()
          return reject(new Error(`Response exceeded ${MAX_RESPONSE_BYTES} bytes for ${redactToken(url)}`))
        }
        chunks.push(chunk)
      })
      res.on('end', () => resolve(Buffer.concat(chunks)))
    })

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy()
      reject(new Error(`Request timed out after ${REQUEST_TIMEOUT_MS}ms for ${redactToken(url)}`))
    })

    req.on('error', (err) => reject(err))
  })
}

/**
 * Returns the buffer as is, unless it's an image too large to decode safely —
 * then a downscaled PNG of it. Not an image sharp can read (video, Lottie…)?
 * Left untouched for the caller's own decoder.
 */
async function fitDecodedSize (buffer) {
  if (!buffer || buffer.length === 0) return buffer
  let meta
  try {
    meta = await sharp(buffer, { limitInputPixels: false }).metadata()
  } catch (_) {
    return buffer
  }
  const pixels = (meta.width || 0) * (meta.height || 0)
  if (pixels <= MAX_DECODED_PIXELS) return buffer
  if (pixels > MAX_INPUT_PIXELS) throw new Error(`Image too large to decode (${meta.width}x${meta.height})`)
  // Header-only read above; the resize below streams, so the full-size image is
  // never held in memory at once. The size policy is final: on failure nothing
  // is returned for another decoder to try.
  return sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    .resize(MAX_DECODED_SIDE, MAX_DECODED_SIDE, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer()
    .catch(() => { throw new Error(`Image too large to decode (${meta.width}x${meta.height})`) })
}

function decodeDataUrl (url) {
  const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/i.exec(url)
  if (!m) return null
  const buf = Buffer.from(m[1], 'base64')
  if (buf.length > MAX_RESPONSE_BYTES) {
    throw new Error(`Data URL exceeded ${MAX_RESPONSE_BYTES} bytes`)
  }
  return buf
}

module.exports = (url, filter = false) => {
  if (typeof url === 'string' && url.startsWith('data:')) {
    try {
      const buf = decodeDataUrl(url)
      if (!buf) return Promise.reject(new Error('Unsupported data URL'))
      return fitDecodedSize(buf)
    } catch (err) {
      return Promise.reject(err)
    }
  }
  return doRequest(url, filter, 0).then(fitDecodedSize)
}
module.exports.fitDecodedSize = fitDecodedSize
module.exports.isPrivateIp = isPrivateIp
