// utils/quote-generate/text-layout.js
// Layout phase: line breaking, positioning, shrink-wrap.
// Pure arithmetic — no canvas calls, no async. Can be called many times cheaply.

const { RTL_REGEX, LTR_STRONG_REGEX, NUMBER_REGEX, SEA_REGEX } = require('./constants')

/**
 * Paragraph direction: the first strong character of the paragraph that
 * starts at startIndex (the scan stops at the next hard break). Wrapped lines
 * inherit it — a line never picks its own direction.
 */
function getLineDirection (segments, startIndex) {
  for (let i = startIndex; i < segments.length; i++) {
    const seg = segments[i]
    if (seg.kind === 'break') break
    if (seg.kind !== 'text' || NUMBER_REGEX.test(seg.text)) continue
    const rtl = seg.text.search(RTL_REGEX)
    const ltr = seg.text.search(LTR_STRONG_REGEX)
    if (rtl === -1 && ltr === -1) continue
    if (rtl !== -1) return 'rtl' // \p{L} also matches RTL letters, so RTL wins
    return 'ltr'
  }
  return 'ltr'
}

const isInline = (seg) => seg && (seg.kind === 'text' || seg.kind === 'emoji')

// A line may break between two adjacent segments without a space when one of
// them is a CJK character (kinsoku-prohibited marks are already glued to
// their neighbour) or both are words of a spaceless script (Thai, Khmer…).
function canBreakBetween (a, b) {
  if (!isInline(a) || !isInline(b)) return false
  if (a.cjk || b.cjk) return true
  return a.kind === 'text' && b.kind === 'text' && SEA_REGEX.test(a.text) && SEA_REGEX.test(b.text)
}

// Simplified Unicode bidi (UAX #9) on whole segments: embedding levels for one
// line. base 0 = LTR paragraph, 1 = RTL. Numbers after a Latin word join it
// (so "iPhone 15 Pro" stays one left-to-right run inside Persian text);
// neutrals between two runs of the same direction join them, else they take
// the paragraph direction.
function resolveLevels (items, base) {
  const baseDir = base ? 'R' : 'L'
  const cls = items.map((sg) => {
    if (!sg || sg.kind !== 'text') return 'N'
    if (NUMBER_REGEX.test(sg.text)) return 'EN'
    if (RTL_REGEX.test(sg.text)) return 'R'
    if (LTR_STRONG_REGEX.test(sg.text)) return 'L'
    return 'N'
  })
  let lastStrong = baseDir
  for (let i = 0; i < cls.length; i++) {
    if (cls[i] === 'L' || cls[i] === 'R') lastStrong = cls[i]
    else if (cls[i] === 'EN' && lastStrong === 'L') cls[i] = 'L'
  }
  const dirOf = (c) => (c === 'EN' ? 'R' : c)
  for (let i = 0; i < cls.length; i++) {
    if (cls[i] !== 'N') continue
    let j = i
    while (j < cls.length && cls[j] === 'N') j++
    const prev = i > 0 ? dirOf(cls[i - 1]) : baseDir
    const next = j < cls.length ? dirOf(cls[j]) : baseDir
    const resolved = prev === next ? prev : baseDir
    for (let k = i; k < j; k++) cls[k] = resolved === 'L' ? 'NL' : 'NR'
    i = j - 1
  }
  return cls.map((c) => (c === 'L' || c === 'NL' ? (base ? 2 : 0) : c === 'EN' ? 2 : 1))
}

// Visual order of a line (UAX #9 rule L2), x positions left to right, and the
// line's own width. Trailing spaces hang: they take no room.
function positionLine (line, segments) {
  const segs = line.segments
  while (segs.length > 1 && segments[segs[segs.length - 1].index] && segments[segs[segs.length - 1].index].kind === 'space') segs.pop()
  const levels = resolveLevels(segs.map((ls) => segments[ls.index]), line.direction === 'rtl' ? 1 : 0)
  const order = segs.map((_, i) => i)
  for (let lv = Math.max(0, ...levels); lv >= 1; lv--) {
    let i = 0
    while (i < order.length) {
      if (levels[order[i]] < lv) { i++; continue }
      let j = i
      while (j < order.length && levels[order[j]] >= lv) j++
      for (let a = i, b = j - 1; a < b; a++, b--) { const t = order[a]; order[a] = order[b]; order[b] = t }
      i = j
    }
  }
  let x = 0
  for (const idx of order) {
    segs[idx].x = x
    segs[idx].level = levels[idx]
    x += segs[idx].width
  }
  line.contentWidth = x
  line.width = x + (line.truncated ? (line.ellipsisWidth || 0) : 0)
}

/**
 * Layout text segments into lines within maxWidth/maxHeight constraints.
 *
 * Ported algorithms from pretext:
 * - Trailing space hanging (spaces at line end don't count for width)
 * - Pending-break tracking (rewind to last valid break point on overflow)
 * - Overflow-wrap at grapheme boundaries
 */
function layoutText (prepared, maxWidth, maxHeight) {
  const { segments, fontSize, lineHeight, emojiSize } = prepared
  // Font em-box metrics: line geometry must be a constant of the font, not
  // of the glyphs drawn (no ink-dependent heights). Fallback to the legacy
  // fontSize bounds when a caller passes a hand-built `prepared`.
  const ascent = Number.isFinite(prepared.ascent) ? prepared.ascent : fontSize
  const descent = Number.isFinite(prepared.descent) ? prepared.descent : fontSize
  if (segments.length === 0) {
    return { lines: [], width: 0, height: 0, lineCount: 0, truncated: false }
  }

  // Clamp max dimensions
  if (maxWidth > 10000) maxWidth = 10000
  if (maxHeight > 10000) maxHeight = 10000

  const lines = []
  let currentLine = { segments: [], width: 0, direction: 'ltr' }
  let lineY = ascent // First baseline sits at the font ascent
  let maxLineWidth = 0
  let truncated = false

  // Pending break tracking (from pretext)
  // lineWidth excludes trailing space — matches hanging-space semantics
  let pendingBreak = null // { segIndex, lineWidth, lineSegCount }

  currentLine.direction = getLineDirection(segments, 0)

  // Every line break obeys the height budget (0 = unlimited): hard breaks,
  // word wrap and grapheme splitting of an overlong word alike.
  const noRoomForLine = () => maxHeight > 0 && lineY + lineHeight > maxHeight

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]

    // Hard break
    if (seg.kind === 'break') {
      // Only truncate if there is actual content after this break
      const hasMoreContent = i + 1 < segments.length
      if (hasMoreContent && noRoomForLine()) {
        truncated = true
        applyTruncation(currentLine, prepared, maxWidth)
        break
      }

      // Finalize current line
      if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
      currentLine.y = lineY
      lines.push(currentLine)
      lineY += lineHeight
      pendingBreak = null

      // Start new line
      currentLine = { segments: [], width: 0, direction: getLineDirection(segments, i + 1) }
      continue
    }

    const segWidth = seg.kind === 'emoji' ? emojiSize : seg.width

    // Trailing space hanging (from pretext): spaces past the edge don't trigger wrap
    if (seg.kind === 'space' && currentLine.width + segWidth > maxWidth) {
      // Hang the space — add to line but don't count in width. It is still a
      // break opportunity: without this the next overflow rewound to an
      // EARLIER space and pushed a word that fitted down to the next line.
      pendingBreak = { segIndex: i, lineWidth: currentLine.width, lineSegCount: currentLine.segments.length }
      currentLine.segments.push({ index: i, width: segWidth })
      continue
    }

    // Handle overwide segment on an empty line — loop-split across lines
    if (currentLine.segments.length === 0 && segWidth > maxWidth && seg.kind === 'text' && prepared.computeGraphemeWidths) {
      var gData = prepared.computeGraphemeWidths(seg)
      if (gData && gData.widths.length > 1) {
        var cursor = 0
        while (cursor < gData.texts.length) {
          var fitCount = 0
          var fitWidth = 0
          for (var g = cursor; g < gData.widths.length; g++) {
            if (fitWidth + gData.widths[g] > maxWidth && fitCount > 0) break
            fitWidth += gData.widths[g]
            fitCount++
          }
          if (fitCount === 0) { fitCount = 1; fitWidth = gData.widths[cursor] }

          var isLast = cursor + fitCount >= gData.texts.length
          currentLine.segments.push({
            index: i,
            width: fitWidth,
            graphemeStart: cursor > 0 ? cursor : undefined,
            graphemeEnd: isLast ? undefined : cursor + fitCount
          })
          currentLine.width += fitWidth

          if (!isLast) {
            if (noRoomForLine()) {
              truncated = true
              applyTruncation(currentLine, prepared, maxWidth)
              break
            }
            if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
            currentLine.y = lineY
            lines.push(currentLine)
            lineY += lineHeight
            currentLine = { segments: [], width: 0, direction: currentLine.direction }
          }
          cursor += fitCount
        }
        if (truncated) break
        continue
      }
    }

    // Check if segment fits
    if (currentLine.width + segWidth > maxWidth && currentLine.segments.length > 0) {
      // Overflow — need to break

      // Check if next line would exceed maxHeight
      if (noRoomForLine()) {
        truncated = true
        applyTruncation(currentLine, prepared, maxWidth)
        break
      }

      if (pendingBreak) {
        // Rewind to last break opportunity (from pretext)
        const { segIndex, lineWidth, lineSegCount } = pendingBreak

        // Trim current line back to pending break point
        currentLine.segments.length = lineSegCount
        currentLine.width = lineWidth

        // Finalize line
        if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
        currentLine.y = lineY
        lines.push(currentLine)
        lineY += lineHeight
        pendingBreak = null

        // Start new line, replay from segment after the break
        const newDirection = currentLine.direction
        currentLine = { segments: [], width: 0, direction: newDirection }
        i = segIndex // loop will i++ to segIndex + 1
        continue
      }

      // No pending break — overflow-wrap at grapheme boundaries, but only for
      // a segment that cannot fit a line of its own. One that can simply
      // moves down whole (splitting it tore glued punctuation off its word:
      // "谢谢 / ！”").
      if (prepared.computeGraphemeWidths && segWidth > maxWidth) {
        const remainingWidth = currentLine.width === 0 ? maxWidth : maxWidth - currentLine.width
        const gData = prepared.computeGraphemeWidths(seg)
        if (gData && gData.widths.length > 1) {
          let fitCount = 0
          let fitWidth = 0

          for (let g = 0; g < gData.widths.length; g++) {
            if (fitWidth + gData.widths[g] > remainingWidth && fitCount > 0) break
            fitWidth += gData.widths[g]
            fitCount++
          }

          if (fitCount > 0 && fitCount < gData.texts.length) {
            // Split segment: put fitCount graphemes on current line
            currentLine.segments.push({ index: i, width: fitWidth, graphemeEnd: fitCount })
            currentLine.width += fitWidth

            // Finalize current line
            if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
            currentLine.y = lineY
            lines.push(currentLine)
            lineY += lineHeight

            // Loop-split remainder across as many lines as needed
            var remCursor = fitCount
            var remDirection = currentLine.direction
            currentLine = { segments: [], width: 0, direction: remDirection }

            while (remCursor < gData.texts.length) {
              var rFit = 0
              var rWidth = 0
              for (var rg = remCursor; rg < gData.widths.length; rg++) {
                if (rWidth + gData.widths[rg] > maxWidth && rFit > 0) break
                rWidth += gData.widths[rg]
                rFit++
              }
              if (rFit === 0) { rFit = 1; rWidth = gData.widths[remCursor] }

              var remIsLast = remCursor + rFit >= gData.texts.length
              currentLine.segments.push({
                index: i,
                width: rWidth,
                graphemeStart: remCursor > 0 ? remCursor : undefined,
                graphemeEnd: remIsLast ? undefined : remCursor + rFit
              })
              currentLine.width += rWidth

              if (!remIsLast) {
                if (noRoomForLine()) {
                  truncated = true
                  applyTruncation(currentLine, prepared, maxWidth)
                  break
                }
                if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
                currentLine.y = lineY
                lines.push(currentLine)
                lineY += lineHeight
                currentLine = { segments: [], width: 0, direction: remDirection }
              }
              remCursor += rFit
            }
            if (truncated) break
            continue
          }
        }
      }

      // Finalize current line (no split happened)
      if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
      currentLine.y = lineY
      lines.push(currentLine)
      lineY += lineHeight

      // Start new line with current segment
      const newDirection = currentLine.direction
      currentLine = { segments: [], width: 0, direction: newDirection }

      if (seg.kind !== 'space') {
        currentLine.segments.push({ index: i, width: segWidth })
        currentLine.width += segWidth
      }

      pendingBreak = null
      continue
    }

    // Track break opportunities (spaces)
    if (seg.kind === 'space') {
      pendingBreak = {
        segIndex: i,
        lineWidth: currentLine.width, // Exclude space width (hanging-space semantics)
        lineSegCount: currentLine.segments.length
      }
    }

    // Add segment to current line
    currentLine.segments.push({ index: i, width: segWidth })
    currentLine.width += segWidth

    // Spaceless break opportunity after this segment (CJK, Thai…)
    if (canBreakBetween(seg, segments[i + 1])) {
      pendingBreak = { segIndex: i, lineWidth: currentLine.width, lineSegCount: currentLine.segments.length }
    }
  }

  // Finalize last line
  if (currentLine.segments.length > 0) {
    if (currentLine.width > maxLineWidth) maxLineWidth = currentLine.width
    currentLine.y = lineY
    lines.push(currentLine)
  }

  // Visual (bidi) order + x positions; the block is as wide as its widest line
  maxLineWidth = 0
  for (const line of lines) {
    positionLine(line, segments)
    if (line.width > maxLineWidth) maxLineWidth = line.width
  }

  const totalHeight = lines.length > 0 ? lines[lines.length - 1].y + descent : 0

  return {
    lines,
    width: maxLineWidth,
    height: totalHeight,
    lineCount: lines.length,
    truncated
  }
}

/**
 * Trim segments from line to fit within maxWidth and mark as truncated.
 */
function applyTruncation (line, prepared, maxWidth) {
  // Empty line (e.g. truncation hit at a \n\n boundary) — nothing to trim
  if (line.segments.length === 0) {
    line.width = 0
    line.ellipsisWidth = 0
    line.truncated = true
    return
  }

  const ctx = require('./text-prepare').getMeasureCtx()
  const ellipsis = '\u2026'
  // Set font to last segment's font so ellipsis is measured at the correct size
  const lastLayoutSeg = line.segments[line.segments.length - 1]
  if (lastLayoutSeg) {
    const lastSeg = prepared.segments[lastLayoutSeg.index]
    if (lastSeg) ctx.font = lastSeg.font
  }
  const ellipsisWidth = ctx.measureText(ellipsis).width
  const targetWidth = maxWidth - ellipsisWidth

  // Trim segments until total width fits within targetWidth
  let totalWidth = 0
  let trimIndex = line.segments.length
  for (let s = 0; s < line.segments.length; s++) {
    if (totalWidth + line.segments[s].width > targetWidth) {
      trimIndex = s
      break
    }
    totalWidth += line.segments[s].width
  }

  line.segments.length = Math.max(1, trimIndex)
  // No dangling space before the ellipsis
  while (line.segments.length > 1 && prepared.segments[line.segments[line.segments.length - 1].index].kind === 'space') {
    totalWidth -= line.segments[line.segments.length - 1].width
    line.segments.length--
  }
  if (totalWidth <= 0) {
    totalWidth = line.segments[0].width
    // A piece of a split long word keeps only the graphemes that leave room
    // for the ellipsis (at least one).
    const piece = line.segments[0]
    const seg = prepared.segments[piece.index]
    const gData = totalWidth > targetWidth && seg.kind === 'text' && prepared.computeGraphemeWidths && prepared.computeGraphemeWidths(seg)
    if (gData) {
      const start = piece.graphemeStart || 0
      const end = piece.graphemeEnd !== undefined ? piece.graphemeEnd : gData.widths.length
      let g = start + 1
      let w = gData.widths[start]
      while (g < end && w + gData.widths[g] <= targetWidth) w += gData.widths[g++]
      piece.graphemeEnd = g
      piece.width = totalWidth = w
    }
  }
  // The ellipsis is part of the line: the canvas must be wide enough for it
  line.width = totalWidth + ellipsisWidth
  line.ellipsisWidth = ellipsisWidth
  line.truncated = true
}

/**
 * Find the tightest container width without increasing line count.
 * Binary search over maxWidth (from pretext's walkLineRanges concept).
 */
function shrinkWrap (prepared, maxWidth, maxHeight) {
  const initial = layoutText(prepared, maxWidth, maxHeight)

  // Single line, empty, or already truncated — don't shrink further
  if (initial.lineCount <= 1 || initial.truncated) return initial

  // Find the widest segment (absolute minimum width)
  let maxSegWidth = 0
  for (const seg of prepared.segments) {
    if (seg.width > maxSegWidth) maxSegWidth = seg.width
  }

  // Binary search for tightest width
  let lo = Math.max(maxSegWidth, initial.width / initial.lineCount * 0.7)
  let hi = initial.width
  const targetLineCount = initial.lineCount

  // ~10 iterations for 2px precision on typical widths
  while (hi - lo > 2) {
    const mid = (lo + hi) / 2
    const trial = layoutText(prepared, mid, maxHeight)

    if (trial.lineCount <= targetLineCount && !trial.truncated) {
      hi = mid // fits — try narrower
    } else {
      lo = mid // too narrow — widen
    }
  }

  return layoutText(prepared, Math.ceil(hi), maxHeight)
}

module.exports = { layoutText, shrinkWrap, getLineDirection }
