const crypto = require('crypto')
const LRU = require('lru-cache')

const generate = require('./generate')

const methods = {
  generate
}

// Weighed by the encoded image: object-sizeof missed native Buffers (its
// polyfill checks _isBuffer) and walked every byte as a key — ~4.6 s of
// blocking work for a 2 MB result, weighed ~20x too heavy. With the real
// weight, the budget is per worker in actual bytes.
const cache = new LRU({
  max: 256 * 1024 * 1024,
  length: (n) => (n && n.image ? n.image.length : 0) + 1024,
  maxAge: 1000 * 60 * 45
})

module.exports = async (method, parm) => {
  // Own keys only: 'constructor', 'toString'… must not dispatch.
  if (Object.prototype.hasOwnProperty.call(methods, method)) {
    let methodResult = {}

    let cacheString = crypto.createHash('md5').update(JSON.stringify({ method, parm })).digest('hex')
    const methodResultCache = cache.get(cacheString)

    if (!methodResultCache) {
      methodResult = await methods[method](parm)

      if (!methodResult.error && !methodResult.degraded) cache.set(cacheString, methodResult)
    } else {
      methodResult = methodResultCache
    }

    return methodResult
  } else {
    return {
      error: 'method not found'
    }
  }
}
