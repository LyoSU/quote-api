// The live museum in a browser: Museum.play(el, { base, assets, labels, haptic, onEnd, signal }). Aborting the signal closes it at any moment, half loaded too.
// base is the folder pack.cjs made for one chat, assets the shared props; both end in a slash. gen/scene.js must be loaded first.
// One clock runs everything. The film is drawn for whatever moment the soundtrack has reached, so picture and sound cannot part,
// and because a frame is a pure function of that moment, a finger can drag it back and forth, jump between halls or stop it.
;(function () {
  const CSS = `.mz{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#0e0b18;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font:600 16px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#fff}
.mz-stage{position:relative;flex:none}.mz canvas{display:block;width:100%;height:100%}
.mz-stage::before{content:"";position:absolute;inset:0 0 auto;height:64px;background:linear-gradient(rgba(8,5,16,.42),rgba(8,5,16,0));pointer-events:none}
.mz-bar{position:absolute;left:10px;right:10px;top:9px;display:flex;gap:4px;height:3px;pointer-events:none}.mz-bar i{flex:1 1 0;background:rgba(255,255,255,.32);border-radius:2px;overflow:hidden}.mz-bar b{display:block;height:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0)}
.mz button{font:inherit;color:inherit;border:0;cursor:pointer;-webkit-appearance:none;appearance:none}
.mz-snd{position:absolute;right:10px;top:22px;width:36px;height:36px;border-radius:18px;background:rgba(8,5,16,.42);display:grid;place-items:center;padding:0}.mz-snd svg{width:20px;height:20px}.mz-snd .x{display:none}.mz-snd.off .x{display:block}.mz-snd.off .w{display:none}
.mz-veil{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:14px;padding:0 24px 13%;text-align:center;pointer-events:none;transition:opacity .35s}
.mz-stage[data-s=load] .mz-veil,.mz-stage[data-s=ready] .mz-veil{background:linear-gradient(rgba(8,5,16,0) 45%,rgba(8,5,16,.78))}
.mz-stage[data-s=play] .mz-veil,.mz-stage[data-s=pause] .mz-veil{opacity:0}
.mz-veil p{margin:0;font-size:17px;letter-spacing:.01em;text-shadow:0 1px 8px rgba(0,0,0,.5)}.mz-stage[data-s=ready] .mz-veil p{animation:mz-breath 2.2s ease-in-out infinite}
.mz-load{width:44%;height:3px;border-radius:2px;background:rgba(255,255,255,.28);overflow:hidden}.mz-load i{display:block;height:100%;width:0;background:#fff;transition:width .2s}.mz-stage:not([data-s=load]) .mz-load{display:none}
.mz-again{display:none;pointer-events:auto;padding:11px 22px;border-radius:22px;background:rgba(8,5,16,.6);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}.mz-stage[data-s=end] .mz-again{display:block}.mz-stage[data-s=end] .mz-veil{padding-bottom:5%}.mz-stage[data-s=end] .mz-veil p{display:none}
.mz-mark{position:absolute;right:54px;top:22px;width:36px;height:36px;border-radius:18px;background:rgba(8,5,16,.42);display:grid;place-items:center;opacity:0;transition:opacity .2s;pointer-events:none}.mz-mark::before{content:"";width:4px;height:13px;border:solid #fff;border-width:0 4px}.mz-stage[data-s=pause] .mz-mark{opacity:1}
.mz-box{position:absolute;inset:0;display:grid;place-items:center;padding:6%;background:rgba(8,5,16,.82);opacity:0;pointer-events:none;transition:opacity .2s}.mz-box.on{opacity:1;pointer-events:auto}.mz-box img{max-width:100%;max-height:100%;transform:scale(.92);transition:transform .25s cubic-bezier(.2,.9,.3,1.2);filter:drop-shadow(0 12px 28px rgba(0,0,0,.5))}.mz-box.on img{transform:none}
@keyframes mz-breath{50%{opacity:.55}}@media (prefers-reduced-motion:reduce){.mz-stage[data-s=ready] .mz-veil p{animation:none}.mz-box img{transition:none}}`
  const WORDS = { uk: ['Торкніться, щоб увійти', 'Ще раз', 'Звук'], ru: ['Нажмите, чтобы войти', 'Ещё раз', 'Звук'], en: ['Tap to enter', 'Once more', 'Sound'] }
  const WORK = /^(w\d+|h1f|h3[fq]|h4[ab]|h5f|[mosv]\d+)$/ // what swings when touched: the framed works and the stickers, not the lettering
  const FEEL = { letter: 'medium', rope_drop: 'medium', thump: 'medium', clunk: 'medium', stick: 'medium', register: 'medium', hang: 'light', stamp: 'light', unhook: 'light', chip: 'light' }
  const LEVEL = [720, 540, 432] // canvas width: a phone that keeps dropping frames steps down. The film's motion blur is left out: it hides the judder of 30 frames a second, and a screen shows 60
  Museum.play = async function (el, o = {}) {
    const gone = new AbortController(), quit = () => gone.abort() // what the museum holds outside its element is let go of when this fires: by close(), by the caller's signal, or because the museum could not open
    if (o.signal) { if (o.signal.aborted) quit(); else o.signal.addEventListener('abort', quit, { signal: gone.signal }) }
    try { return await open(el, o, gone) } catch (e) { quit(); throw e }
  }
  async function open (el, { base, assets, labels, haptic, onEnd }, gone) {
    const life = { signal: gone.signal }, dead = () => gone.signal.aborted, check = () => { if (dead()) throw new Error('closed') }, onGone = (f) => gone.signal.addEventListener('abort', f); check()
    if (!document.getElementById('mz-css')) document.head.appendChild(Object.assign(document.createElement('style'), { id: 'mz-css', textContent: CSS }))
    el.innerHTML = '<div class="mz"><div class="mz-stage" data-s="load"><canvas width="720" height="1280"></canvas><div class="mz-bar"></div><button class="mz-snd" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3l5-4v13l-5-4H4z" fill="#fff"/><path class="w" d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/><path class="x" d="M16.5 9.5l5 5m0-5l-5 5"/></svg></button><div class="mz-mark"></div><div class="mz-veil"><div class="mz-load"><i></i></div><p></p><button class="mz-again" type="button"></button></div><div class="mz-box"><img alt=""></div></div></div>'
    const root = el.firstElementChild, $ = (s) => root.querySelector(s), stage = $('.mz-stage'), cv = $('canvas'), c = cv.getContext('2d', { alpha: false }), bar = $('.mz-bar'), box = $('.mz-box'), snd = $('.mz-snd'), state = (s) => { stage.dataset.s = s }
    const fit = () => { const w = Math.floor(Math.min(el.clientWidth, el.clientHeight * 9 / 16)); if (!w) return; stage.style.width = w + 'px'; stage.style.height = Math.round(w * 16 / 9) + 'px' }; fit()
    const eye = new ResizeObserver(fit); eye.observe(el); onGone(() => eye.disconnect()) // Telegram moves its safe areas without resizing the window

    // everything is asked for at once; the scene then finds it already there
    const J = await (await fetch(base + 'museum.json', life)).json(), S = J.sheet, T = labels || WORDS[S.D.locale] || WORDS.en
    check(); $('.mz-again').textContent = T[1]; snd.setAttribute('aria-label', T[2])
    const got = new Map(), img = (src) => { if (!got.has(src)) got.set(src, new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error('cannot load ' + src)); i.src = src })); return got.get(src) }
    const asset = (n) => assets + n.replace(/\.\w+$/, '.webp'), file = (n) => base + (n === 'sheet.png' ? 'sheet.webp' : n)
    const want = [file('sheet.png'), ...[0, 1, 2, 3, 4, 5, 6, 7, 8].filter((n) => !n || n === 4 || S.D.halls.includes(n)).map((n) => file(`room_${n}.jpg`)), ...J.props.map(asset)]
    let n = 0; const done = $('.mz-load i'), all = Promise.all(want.map((u) => img(u).then(() => { done.style.width = ++n / want.length * 100 + '%' })))
    const AC = window.AudioContext || window.webkitAudioContext, ac = AC ? new AC() : null, vol = ac && ac.createGain(); if (vol) vol.connect(ac.destination); if (ac) onGone(() => ac.close().catch(() => {}))
    const track = ac ? fetch(base + 'sound.m4a', life).then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => ac.decodeAudioData(b, ok, no))).catch(() => null) : null
    await all; check()
    const bits = []; onGone(() => bits.forEach((b) => b.close())) // pictures live in the graphics card's memory, which a phone is slow to take back by itself
    const still = window.createImageBitmap && (async (c) => { check(); const b = await createImageBitmap(c); c.width = c.height = 0; bits.push(b); if (dead()) b.close(); return b })
    const m = await Museum(S, { createCanvas: (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), loadImage: img, asset, file, still: still || undefined }), buf = await track
    got.clear(); check()

    // the clock: the sound card's when there is sound, the system's when there is none
    let t0 = 0, at = 0, src = null, tick = null, playing = false, ended = false, begun = false, level = 0, slow = 0, beat = 34, last = 0, drawn = -1, swing = 0, raf = 0, ci = 0, drag = null, scrub = false, held = false, hold = 0, was = false, opened = 0
    const secs = () => performance.now() / 1000, now = () => (playing ? Math.min(m.DUR, t0 + tick() - at) : t0)
    const stop = () => { if (!playing) return; t0 = now(); playing = false; if (src) { try { src.stop() } catch (e) {} src = null } if (begun && !ended) state('pause') }
    const go = (t) => { stop(); t0 = Math.max(0, Math.min(m.DUR - .01, t)); ended = false; ci = J.cues.findIndex((q) => q[0] >= t0); if (ci < 0) ci = J.cues.length
      if (ac && buf && ac.state === 'running') { src = ac.createBufferSource(); src.buffer = buf; src.connect(vol); src.start(0, t0); tick = () => ac.currentTime } else tick = secs
      at = tick(); playing = true; last = 0; state('play'); kick(); if (!src) wake() }
    // A call or another app takes the sound card away: the film goes on by the system's clock, and the sound joins it once it is given back.
    const wake = () => { if (ac && buf && !dead()) ac.resume().then(() => { if (playing && !src && ac.state === 'running') go(now()) }, () => {}) }
    if (ac) ac.onstatechange = () => { if (playing && src && ac.state !== 'running') go(now()) }
    const seg = m.SEQ.map((h, k) => [k ? m.dep[m.SEQ[k - 1]] : 0, k < m.SEQ.length - 1 ? m.dep[h] : m.DUR]), hall = (t) => seg.reduce((r, s, k) => (t >= s[0] ? k : r), 0)
    bar.innerHTML = seg.map(([a, b]) => `<i style="flex-grow:${(b - a).toFixed(2)}"><b></b></i>`).join(''); const fills = [...bar.querySelectorAll('b')]
    const paint = (ts) => { raf = 0; const t = now(), sw = secs() < swing; m.tick(secs())
      if (t !== drawn || sw) { const w = LEVEL[level]; if (cv.width !== w) { cv.width = w; cv.height = w * 16 / 9 } m.frame(c, t, 0); drawn = t; seg.forEach(([a, b], k) => { fills[k].style.transform = `scaleX(${Math.max(0, Math.min(1, (t - a) / (b - a))).toFixed(4)})` }) }
      if (playing) { const d = ts - last; last = ts
        if (d > 0 && d < 250) { beat = Math.min(beat, d); if (d > Math.max(30, beat * 1.6)) { // a screen that only shows 30 frames a second (a phone saving its battery) is not a slow phone
           if (++slow > 18 && level < 2) { level++; slow = 0 } } else slow = Math.max(0, slow - 1) }
        while (ci < J.cues.length && J.cues[ci][0] <= t) { const f = FEEL[J.cues[ci][1]]; if (f && haptic && t - J.cues[ci][0] < .1) haptic(f); ci++ }
        if (t >= m.DUR - .02) { stop(); ended = true; t0 = m.DUR - .01; state('end'); if (onEnd) onEnd() } }
      if (playing || sw || scrub) kick() }
    const kick = () => { if (!raf && !dead()) raf = requestAnimationFrame(paint) }

    // a finger: the edges walk to the next hall or back, a work in the middle opens or swings, anywhere else stops the film; held, it waits; dragged, it winds the film
    const next = () => { const k = hall(now()); if (k < seg.length - 1) go(seg[k][1]) }
    const prev = () => { const t = now(), k = hall(t), a = (i) => (i ? m.arr[m.SEQ[i]] - .25 : 0); go(k && t - a(k) < 1.2 ? a(k - 1) : a(k)) }
    const shut = () => { if (!box.classList.contains('on') || performance.now() - opened < 350) return; box.classList.remove('on'); if (was) go(t0) } // not by the very tap that opened it
    const pic = box.firstChild; pic.onerror = () => { opened = 0; shut() } // the signed folder has expired or the network is gone: back to the film
    onGone(() => { cancelAnimationFrame(raf); clearTimeout(hold); drag = null; scrub = false })
    const touch = (e) => { const r = cv.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height
      if (fx < .18) return prev(); if (fx > .82) return ended ? 0 : next()
      const id = m.pick(c, now(), fx * cv.width, fy * cv.height); drawn = -1
      if (id && J.open[id] != null) { was = playing; stop(); pic.removeAttribute('src'); pic.src = `${base}q/${J.open[id]}.webp`; box.classList.add('on'); opened = performance.now(); if (haptic) haptic('light'); return }
      if (id && WORK.test(id)) { m.poke(id, secs()); swing = secs() + 2.4; if (haptic) haptic('light'); return kick() }
      if (ended) return; playing ? stop() : go(t0) }
    // the first touch is taken as a click: that is the one event every browser lets sound start from
    stage.addEventListener('click', async (e) => { if (begun || e.target.closest('button') || stage.dataset.s !== 'ready') return; begun = true; if (ac) await Promise.race([ac.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 400))]); go(0) }) // a sound card that does not answer must not keep the doors shut
    stage.addEventListener('pointerdown', (e) => { if (!begun || drag || e.target.closest('button') || box.classList.contains('on')) return
      stage.setPointerCapture(e.pointerId); drag = { id: e.pointerId, x: e.clientX, t: now() }; was = playing; held = scrub = false; hold = setTimeout(() => { held = true; stop() }, 260) })
    stage.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x
      if (!scrub && Math.abs(dx) > 12) { scrub = true; clearTimeout(hold); stop() }
      if (scrub) { t0 = Math.max(0, Math.min(m.DUR - .01, drag.t - dx / stage.clientWidth * 6)); ended = false; state('pause'); kick() } })
    const lift = (e) => { if (!drag || e.pointerId !== drag.id) return; clearTimeout(hold); drag = null; const cut = e.type === 'pointercancel' // the system took the finger away: nothing was touched
      if (scrub) { scrub = false; return go(t0) } if (held) { held = false; return was ? go(t0) : 0 } if (!cut) touch(e) }
    stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift); box.addEventListener('click', shut)
    $('.mz-again').addEventListener('click', () => go(0)); snd.addEventListener('click', () => { const off = snd.classList.toggle('off'); if (vol) vol.gain.value = off ? 0 : 1 })
    addEventListener('keydown', (e) => { if (!begun) return; if (e.key === 'Escape') shut(); else if (box.classList.contains('on')) return; else if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); else if (e.key === ' ') { e.preventDefault(); if (ended) go(0); else playing ? stop() : go(t0) } }, life)
    let away = false; document.addEventListener('visibilitychange', () => { if (document.hidden) { away = playing; stop() } else if (away) go(t0) }, life)

    // the doors: the entrance with its light on, waiting for the first touch (a browser lets sound start only then)
    for (const h of m.SEQ) m.frame(c, m.arr[h] + 1, 0) // every hall is drawn once behind the doors, so the first walk into it does not stop to hand its pictures to the graphics card
    m.frame(c, Math.min(2.2, m.marks.OPEN - .1), 0); $('.mz-veil p').textContent = T[0]; state('ready')
    return { go, stop, close () { stop(); gone.abort() }, museum: m, get time () { return now() }, get level () { return level } }
  }
})()
