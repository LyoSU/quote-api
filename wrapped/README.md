# Wrapped: the museum of a chat

Thirty seconds built from a group's quotes of the year: one camera pans through the halls of "the museum of this chat". The same scene plays live in a browser, where it can be touched, and renders to a vertical video. It runs from the command line, and as a small internal service (`server.cjs`) that the bot's `/wrapped` and the web app's museum page call.

## Run

Needs `ffmpeg`, Google Chrome, Python 3 with `numpy` and `pillow`, and read access to the bot's database.

```bash
export WRAPPED_ENV=/path/to/env-file-with-MONGO_URI     # or MONGO_URI itself
export MONGODB_PATH=/path/to/node_modules/mongodb       # or: npm i --no-save mongodb

node recap.cjs <chat id> data/<name>   # quotes of the year           -> slim.json
node curate.cjs data/<name>            # what hangs in which hall     -> data.json, pay.json, ava/
node draw.cjs data/<name>              # stickers via this renderer   -> q/*.png
python3 paint.py data/<name>           # walls in the chat's colours  -> room_N.jpg
node gen/sheet.js data/<name>          # all sprites on one sheet     -> sheet.png, sheet.json
node gen/museum.js data/<name> poster cues  # what the bot posts, what is heard and when -> poster.jpg (1280x853), cues.json
python3 sound.py data/<name>           # the soundtrack               -> sound.wav
node pack.cjs data/<name>              # what a phone downloads       -> web/
node gen/museum.js data/<name>         # only if a file is wanted     -> museum.mp4
```

`./build.sh data/<name>` runs everything after `recap.cjs` except the video; `./build.sh data/<name> film` renders the video too. The stickers and the walls are made side by side, and the poster comes before the sound and the packing: `./build.sh <dir> first` stops at the poster, `./build.sh <dir> rest` goes on from there. `gen/museum.js <dir> halls` writes one still per hall (`node strip.cjs <dir>` joins them into `strip.jpg`), `stills t…` and `big t…` write frames at the given seconds, `times` prints the schedule.

`data/` and `base.json` are git-ignored: they hold chat content or numbers derived from private chats. `node char.cjs` rebuilds `base.json` (the baseline a chat is compared against) from a random sample of groups. `node pick.cjs` lists random chats with enough quotes. `node anon.cjs <src> <dst> <title>` makes a copy with invented names and no photos, the only form that may be shown outside.

## In a browser

`gen/scene.js` is the museum: one pure function of time on a 2D canvas, with no dependency of its own. `gen/museum.js` feeds it node-canvas and writes frames; `web/player.js` feeds it a browser canvas and plays it. The film's frames are checked to stay byte-identical when the scene is touched for the browser's sake.

```bash
node pack.cjs assets                   # once: the shared props as WebP -> web/assets/ (0.4 MB, the same for every chat)
python3 -m http.server 8765            # then open http://localhost:8765/web/index.html?d=../data/<name>/web/
```

A chat's `web/` folder is about 1.4 MB: `sheet.webp` (every sprite), the walls of its halls at 720x1280, `sound.m4a`, `museum.json` (the sheet's map and the cues), `poster.jpg`, and `q/` with the quotes that open large, fetched only when touched. Building it costs about 20 CPU-seconds, and the poster is there after the first half; the video costs about 60, most of it frames and encoding, which here the phone does instead.

The player (`Museum.play(el, { base, assets, haptic })`) waits behind the doors for the first tap, since a browser lets sound start only from one. The soundtrack is its clock and the picture is drawn for whatever moment the sound has reached, so the two cannot part. A tap on the right or left edge walks to the next hall or back, a tap elsewhere stops the film, holding a finger down makes it wait, dragging winds it. A tap on a framed quote of the wall or of the main exhibit opens it large; any other work swings on its nail. The bar on top has a segment per hall. Heavy cues (the rope dropping, a sticker landing, the till) reach `haptic`, which the page wires to Telegram's `HapticFeedback`.

For the phone's sake: sprites and props become `ImageBitmap`s (a browser draws a small canvas as a source some forty times slower), every hall is drawn once before the doors open, the film's motion blur is left out (it hides the judder of 30 frames a second; a screen shows 60), and a phone that keeps dropping frames steps the canvas down from 720 to 540 to 432 pixels wide.

## As a service

`node server.cjs` builds a chat's museum on request and serves what a phone downloads. It reads the bot's database and holds chat content, so it is internal: its port is never published, and it is not part of the public renderer (`app.js` knows nothing about it).

| | |
|---|---|
| `POST /museums/<chat id>` | builds, unless a build younger than `WRAPPED_TTL_H` (24) exists; answers `{ v, builtAt }`, or `404 no_group`, `422 too_little`, `503 busy` |
| `POST /museums/<chat id>?wait=poster` | the same build, answered with `{ v }` as soon as its `poster.jpg` can be fetched; the other files of `<v>` follow |
| `GET /museums/<chat id>/<v>/<file>` | a file of that build |
| `GET /static/<file>` | `scene.js`, `player.js`, `assets/*.webp`: the player always comes from the builder that made the files |
| `GET /health` | |

One build runs at a time and `WRAPPED_QUEUE` (20) more may wait; a caller that hangs up does not stop its build, the next request for that chat joins it. A build that fails leaves the previous one in place and takes its own poster back. A script that runs over five minutes is killed with everything it started. Only `web/` is kept (about 1.5 MB a chat) under `WRAPPED_DATA`; nothing the scripts print reaches the log, since they print names and quotes. With `WRAPPED_KEY` set, every request must carry it in `x-wrapped-key`.

Who may see a museum is decided by the callers. The bot (`/wrapped` in a group) asks for a build, posts `poster.jpg` as soon as it exists, with a button into the web app, and the halls are finished meanwhile. The web app checks that the visitor is a member of the chat, then hands the player a folder URL signed for two hours and passes the files through.

`Dockerfile.wrapped` (in the repository root) is the renderer's image plus Chromium, Python with numpy and pillow, and the MongoDB driver; `docker-compose.wrapped.yml` runs it on the bot's network with a volume for `/data`; `MONGO_URI` and `WRAPPED_KEY` come from the environment. The baseline (`base.json`) is not in the repository: the first start makes it (`char.cjs`, a sample of groups) and keeps it on the volume. The sprite sheet's page runs in Chromium without a sandbox there; its text is escaped and its content policy allows no script but its own.

## What adapts to the chat

| | Decided by | Force with |
|---|---|---|
| Captions language | the group's locale; if unset or `en`, the language the chat writes in | `LOCALE=uk` |
| Museum name | where the chat stands out against the baseline | |
| Wall: `burst` (a pile-up with a counter), `calendar` (six months, one frame each), `chamber` (three works) | one mad day / quotes in 6+ months / the rest | `WALL=` |
| Optional halls (two of: 2 portrait, 3 series, 6 word of the year, 7 miniature, 8 the argued work) | the ones that say most about this chat | `HALLS=7,6` |
| Portrait as a self-portrait (a frame in a frame; one frame in a darkroom) | a quarter or more of the hero's quotes are their own words | |
| Series as a correspondence (the count becomes a score) | the other one quotes back at least 60% as often | |
| Building: `classic` (gilded frames, velvet rope, red curtains), `cube` (white walls in every hall, carved frames lacquered in the chat's colour, a photographed concrete floor), `flat` (wallpaper, walnut frames, dark skirting, a carpet runner), `lab` (a darkroom: red safelight, frames cut from a photo of negative film, prints drying on a line) | under 100 quotes -> `flat`, many media quotes -> `lab`, short quotes -> `cube` | `STYLE=` |
| Light: `night` (one cone of light per hall, the exit sign glows), `office` (cold light), `weekend` (warm, sun through a window) | when the chat is quoted; night and office for uk/ru chats only, the hour is counted in Kyiv time; office is an absolute rule (half of all quotes on weekdays 10-18), not a comparison with the baseline | `LIGHT=`, `NIGHT=1` |
| Emblem (an enamel seal on the corner of the entrance frame, the emoji in its own colours) | the emoji the chat uses most | `EMBLEM=` |
| Wall colours | the chat photo | |

## Props

Everything that stands in a hall is a cut-out photo from `assets/`, like the frames and the rope; the code only moves it and feeds it the chat's numbers. Between halls: a plaster pilaster (`classic`), a walnut door case (`flat`). Along the top of `classic` and `flat`: a cornice. The shop has a pegboard, a counter with a till and an exit sign. The miniature hall wheels in a magnifying glass on a stand: its view is drawn apart, magnified 4.2 times, bent towards the rim and covered with the reflections of a photographed lens. The argued work stands over a pair of scales: a poker chip per vote, the heavier side goes down. The vote count is written on the label only. The threads of the series are a photographed strand of wool (`yarn.png`) laid along each curve piece by piece. A label is a photographed card: the edge comes from `label*.png` (nine-sliced: a thin brass frame, foam board in `cube`), the card itself is one photographed sheet of paper (`paper.jpg`, only its grain; the colour is what the hall's light gives it), lit from above and sunk a little behind its frame. A missing photo is a small oil painting: the colour tile takes the relief of photographed impasto (`impasto.jpg`) and the letter is white paint. `flat` has a photographed damask wallpaper (only its pattern is kept, the colour is the chat's) and an oriental runner whose tile is half the step between halls; between the halls of `lab` hangs a heavy curtain. The main exhibit waits behind curtains: red velvet, or in `cube` the undyed linen a gallery hangs across a doorway (`curtain_linen.jpg`).

New props are generated on a flat green (or blue, or white for film) background and cut out; drawing them with canvas primitives looked cheap next to the photos and was dropped. node-canvas misplaces the shadow of a scaled image, so shadows of cut-outs are baked at their final size (`baked` in `gen/scene.js`).

Captions live in `gen/i18n.js` (uk, ru, en), one key per line, ready to become Fluent `wrapped-*` keys.

## Sound

`node gen/museum.js <dir> cues` writes `cues.json`: every event that should be heard and its moment (a frame hitting the wall, each tick of the counter, each thread, each vote dropped on the scales, the till in the shop), taken from the same numbers that drive the picture. `python3 sound.py <dir>` synthesizes each cue with `gen/sfx.py` (34 foley sounds, numpy only, modal and filtered-noise synthesis; written by Gemini through `agy`), places it, pans it towards its side of the screen, sends it to one room reverb (longer at night and in a darkroom), writes `sound.wav` and, if there is a `museum.mp4`, puts the mix into it. No music, no recordings, nothing to license.

## Not done

- Sprites are rendered by headless Chrome and walls by Python; both have to move to node-canvas before this can run in the container.
- No endpoint, no `/wrapped` command, no route in the web app. Choosing the content (`recap`, `curate`, `character`, `i18n`) belongs in quote-bot, drawing (`sheet`, `museum`, `paint`, `pack`) here, the player in quotly-webapp.
- The web folder of a private chat must be served only to its members: check `initData` and `getChatMember` before handing out its address, or a link leaks the chat's quotes.
- The live museum was tried in desktop Chrome only (phone-sized, CPU slowed four times: 60 frames a second in all five styles). Not tried on a real phone, in Safari, or inside Telegram's webview.
- 16 of the bot's 19 locales have no captions. The word of the year exists only for uk, ru and en chats.
- The baseline is 27 chats. The word filter still lets rough quotes through.
- Never watched inside Telegram; motion was judged on sampled frames.
- The images in `assets/` are generated (the props of December 2026 with Gemini through `agy` and with Codex); check the licence terms of those tools before publishing them.
- Still drawn by code: the return of the wall between the halls of `cube` and the line on its floor, the month tags of the calendar wall, the mat inside a frame. Light (cones, flashes, dust) is drawn by code on purpose.
