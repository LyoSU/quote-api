// utils/quote-generate/avatar.js

const { createCanvas, loadImage } = require('canvas')
const LRU = require('lru-cache')
const runes = require('runes')
const loadImageFromUrl = require('../image-load-url')
const { AVATAR_COLORS } = require('./constants')
const { peerColorIndex } = require('./accent-colors')

const avatarCache = new LRU({
  // Bounded by decoded bytes, not entries: Telegram photos range 160–640px
  // (100KB–1.6MB decoded). 64MB per worker keeps hundreds of the avatars
  // that repeat in a chat without risking the container memory cap.
  max: 64 * 1024 * 1024,
  length: (img) => (img.width || 1) * (img.height || 1) * 4,
  maxAge: 1000 * 60 * 5
})

// "This peer has no photo" memo. Without it every quote of a photo-less user
// repeated getChat (and the userpic fallback fetch) per message. Short TTL: a
// transient failure or a freshly set photo recovers within a minute.
const noPhotoCache = new LRU({ max: 5000, maxAge: 1000 * 60 })
// Concurrent lookups of one peer (the same sender several times in a quote)
// share a single download.
const inFlight = new Map()

// First letter, digit or emoji of a word — quotes, brackets and other
// punctuation around a name ("Maddyson", «Name», [tag]) are skipped.
function initial (word) {
  return runes(String(word || '')).find((r) => /[\p{L}\p{N}\p{So}]/u.test(r)) || ''
}

function avatarImageLetters (letters, color) {
  const size = 500
  const canvas = createCanvas(size, size)
  const context = canvas.getContext('2d')

  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height)
  gradient.addColorStop(0, color[0])
  gradient.addColorStop(1, color[1])

  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)

  const letterCount = runes(letters).length
  const fontSize = letterCount > 1 ? size * 0.38 : size * 0.48
  context.font = `600 ${fontSize}px NotoSans`
  context.fillStyle = '#FFF'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(letters, size / 2, size / 2)

  return canvas
}

function photoVersion (user) {
  return user.photo && (user.photo.big_file_unique_id || user.photo.big_file_id || user.photo.url)
}

async function downloadAvatarImage (user, telegram) {
  // `photo: false` — the caller says there is no photo to show (e.g. the user
  // asked for privacy): initials only, never looked up, never shared via cache.
  // Keyed by the photo version too, like the image cache: concurrent quotes
  // with the old and the new picture must not share one download.
  const key = !user.synthetic && user.photo !== false && user.id != null ? `id:${user.id}|${photoVersion(user) || ''}` : null
  if (key === null) return resolveAvatarImage(user, telegram)
  if (inFlight.has(key)) return inFlight.get(key)
  const p = resolveAvatarImage(user, telegram).finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

async function resolveAvatarImage (user, telegram) {
  let avatarImage

  let nameLetters
  if (user.first_name && user.last_name) {
    nameLetters = (initial(user.first_name) + initial(user.last_name)) || runes(user.first_name)[0]
  } else {
    let name = user.first_name || (user.name && user.name !== false && user.name) || user.title || '?'
    if (typeof name !== 'string') name = String(name)
    name = name.toUpperCase()
    // Words that are only punctuation ("—", "|") carry no initial.
    const letters = name.split(/\s+/).map(initial).filter(Boolean)

    if (letters.length > 1) nameLetters = letters[0] + letters[letters.length - 1]
    else nameLetters = letters[0] || runes(name)[0] || '?'
  }

  const cacheKey = user.synthetic ? `syn:${user.id}:${nameLetters}` : user.id != null ? user.id : `noId:${user.username || nameLetters}`
  // The decoded image is keyed by the photo too: a new profile picture (a new
  // file id from the caller) must miss at once instead of showing the old one
  // until the entry expires.
  const photoId = photoVersion(user)
  const imageKey = photoId ? `${cacheKey}|${photoId}` : cacheKey
  const avatarImageCached = avatarCache.get(imageKey)
  const nameIndex = user.id != null ? peerColorIndex(user.id) : 0
  const avatarColor = AVATAR_COLORS[nameIndex]

  if (user.photo === false) return avatarImageLetters(nameLetters, avatarColor)

  if (avatarImageCached) {
    return avatarImageCached
  }

  const knownNoPhoto = noPhotoCache.get(cacheKey)
  if (knownNoPhoto && !(user.photo && (user.photo.url || user.photo.big_file_id))) {
    // The stored letters only stand in when this request carries no name.
    return avatarImageLetters(nameLetters && nameLetters !== '?' ? nameLetters : knownNoPhoto, avatarColor)
  }

  if (user.photo && user.photo.url) {
    // Through our loader (SSRF guard, size/time limits) — canvas's own
    // loadImage(url) would fetch any address unchecked.
    avatarImage = await loadImageFromUrl(user.photo.url)
      .then((buffer) => loadImage(buffer))
      .catch(() => null)
    if (avatarImage) avatarCache.set(imageKey, avatarImage)
  }

  if (!avatarImage) {
    try {
      let userPhoto, userPhotoUrl

      if (telegram && user.photo && user.photo.big_file_id) {
        userPhotoUrl = await telegram.getFileLink(user.photo.big_file_id).catch(() => {})
      }

      if (!userPhotoUrl) {
        // Synthetic ids (hidden senders) are made up — never ask Telegram about them.
        const getChat = telegram && user.id != null && !user.synthetic
          ? await telegram.getChat(user.id).catch(() => {})
          : null

        if (getChat) {
          // Use chat data to fix missing initials
          if (nameLetters === '?') {
            const chatName = getChat.first_name || getChat.title
            if (chatName) {
              const upper = chatName.toUpperCase()
              const words = upper.split(' ')
              if (words.length > 1) nameLetters = runes(words[0])[0] + runes(words[words.length - 1])[0]
              else nameLetters = runes(words[0])[0]
            }
          }

          if (getChat.photo && getChat.photo.big_file_id) {
            userPhoto = getChat.photo.big_file_id
          }
        }

        if (userPhoto) {
          userPhotoUrl = await telegram.getFileLink(userPhoto).catch(() => {})
        } else if (user.username && !user.synthetic) {
          userPhotoUrl = `https://telega.one/i/userpic/320/${user.username}.jpg`
        }
      }

      if (userPhotoUrl) {
        const imageBuffer = await loadImageFromUrl(userPhotoUrl).catch((error) => {
          console.warn('Failed to load user photo from URL:', error.message)
          return null
        })

        if (imageBuffer) {
          avatarImage = await loadImage(imageBuffer).catch((error) => {
            console.warn('Failed to process user photo buffer:', error.message)
            return null
          })
        }
      }

      if (avatarImage) {
        avatarCache.set(imageKey, avatarImage)
      }
    } catch (error) {
      console.warn('Error getting user photo:', error.message)
      avatarImage = null
    }
  }

  // Final fallback — initials avatar
  if (!avatarImage) {
    try {
      // The image is not cached (a transient failure must not pin letters for
      // 5 minutes) — only the fact, briefly, so the lookups aren't repeated.
      noPhotoCache.set(cacheKey, nameLetters)
      avatarImage = avatarImageLetters(nameLetters, avatarColor)
      // The caller named a photo that could not be loaded (maybe transiently).
      if (user.photo && (user.photo.url || user.photo.big_file_id)) avatarImage.photoFailed = true
    } catch (error) {
      console.warn('Failed to create letters avatar:', error.message)
      avatarImage = null
    }
  }

  return avatarImage
}

// `square` keeps the whole picture at a higher resolution, for skins that use
// the avatar as a photo rather than a badge.
async function drawAvatar (user, telegram, { square = false } = {}) {
  try {
    const avatarImage = await downloadAvatarImage(user, telegram)

    if (avatarImage) {
      // Square cover crop (a non-square picture used to be squashed), capped:
      // the avatar is drawn ~100px, a 640px source only costs time.
      const srcW = avatarImage.naturalWidth || avatarImage.width
      const srcH = avatarImage.naturalHeight || avatarImage.height
      const side = Math.min(srcW, srcH)
      const avatarSize = Math.min(side, square ? 640 : 320)

      const canvas = createCanvas(avatarSize, avatarSize)
      const canvasCtx = canvas.getContext('2d')

      canvasCtx.beginPath()
      if (square) canvasCtx.rect(0, 0, avatarSize, avatarSize)
      else canvasCtx.arc(avatarSize / 2, avatarSize / 2, avatarSize / 2, 0, Math.PI * 2, true)
      canvasCtx.save()
      canvasCtx.clip()
      canvasCtx.closePath()
      canvasCtx.imageSmoothingEnabled = true
      canvasCtx.imageSmoothingQuality = 'high'
      canvasCtx.drawImage(avatarImage, (srcW - side) / 2, (srcH - side) / 2, side, side, 0, 0, avatarSize, avatarSize)
      canvasCtx.restore()

      canvas.photoFailed = !!avatarImage.photoFailed
      return canvas
    }
    console.warn('No avatar image available for user')
    return null
  } catch (error) {
    console.warn('Error drawing avatar:', error.message)
    return null
  }
}

module.exports = { drawAvatar, downloadAvatarImage, avatarImageLetters }
