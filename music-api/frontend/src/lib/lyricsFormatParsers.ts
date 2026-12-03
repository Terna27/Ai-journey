export type RawCueWord = {
  startMS: number
  endMS: number | null
  text: string
}

export type RawParsedCue = {
  sourceLine?: number
  startMS: number | null
  endMS: number | null
  hasExplicitEnd: boolean
  text: string
  words?: RawCueWord[]
  rawStart?: string
  rawEnd?: string
  parseError?: string
}

export type ParsedFormatResult = {
  cues: RawParsedCue[]
  languageCode: string
  offsetMS?: number
  parseErrors: Array<{ sourceLine?: number; message: string }>
}

const LANGUAGE_NAMES: Record<string, string> = {
  english: 'en',
  french: 'fr',
  spanish: 'es',
  portuguese: 'pt',
  german: 'de',
  italian: 'it',
  arabic: 'ar',
  chinese: 'zh',
  japanese: 'ja',
  korean: 'ko',
  hindi: 'hi',
  yoruba: 'yo',
  igbo: 'ig',
  hausa: 'ha',
  swahili: 'sw',
  tiv: 'tiv',
  undetermined: 'und',
}

export function normalizeLanguageCode(raw: unknown): string | null {
  if (raw === undefined || raw === null) return 'und'
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return 'und'
  const mapped = LANGUAGE_NAMES[trimmed.toLowerCase()] ?? trimmed
  if (mapped.length > 35 || !/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(mapped)) {
    return null
  }
  return mapped
    .split('-')
    .map((part) => part.toLowerCase())
    .join('-')
}

export function normalizeLineEndings(source: string): string {
  return source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function parseLrcTimestampMS(minutes: string, seconds: string, fraction: string): number | null {
  const m = Number.parseInt(minutes, 10)
  const s = Number.parseInt(seconds, 10)
  if (!Number.isSafeInteger(m) || !Number.isSafeInteger(s) || m < 0 || s < 0 || s >= 60) {
    return null
  }
  const fracClean = fraction.padEnd(3, '0').slice(0, 3)
  const ms = Number.parseInt(fracClean, 10)
  if (!Number.isSafeInteger(ms) || ms < 0) return null
  return m * 60_000 + s * 1000 + ms
}

function parseHmsTimestampMS(raw: string): number | null {
  const trimmed = raw.trim()
  const match = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/.exec(trimmed)
  if (!match) return null
  const hours = match[1] ? Number.parseInt(match[1], 10) : 0
  const minutes = Number.parseInt(match[2], 10)
  const seconds = Number.parseInt(match[3], 10)
  const frac = match[4] ? Number.parseInt(match[4].padEnd(3, '0').slice(0, 3), 10) : 0
  if (
    !Number.isSafeInteger(hours) ||
    !Number.isSafeInteger(minutes) ||
    !Number.isSafeInteger(seconds) ||
    !Number.isSafeInteger(frac) ||
    minutes >= 60 ||
    seconds >= 60
  ) {
    return null
  }
  return hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + frac
}

function splitWordTokensAcrossSpan(text: string, startMS: number, endMS: number | null): RawCueWord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return []
  if (tokens.length === 1 || endMS === null || endMS <= startMS) {
    return tokens.map((token, idx) => ({
      startMS: idx === 0 ? startMS : startMS,
      endMS: idx === tokens.length - 1 ? endMS : null,
      text: token,
    }))
  }
  const step = (endMS - startMS) / tokens.length
  return tokens.map((token, idx) => ({
    startMS: Math.round(startMS + idx * step),
    endMS: idx === tokens.length - 1 ? endMS : Math.round(startMS + (idx + 1) * step),
    text: token,
  }))
}

export function parseLRCCues(source: string): ParsedFormatResult {
  const lines = normalizeLineEndings(source).split('\n')
  let languageCode = 'und'
  let offsetMS = 0
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []
  const collected: Array<RawParsedCue & { order: number }> = []
  let order = 0

  const lineTagRegex = /\[(\d{1,3}):(\d{2})[.:](\d{2,3})\]/g
  const metaTagRegex = /^\[([A-Za-z][A-Za-z0-9_-]*):(.*)\]$/
  const angleWordRegex = /<(\d{1,3}):(\d{2})[.:](\d{2,3})>/g

  lines.forEach((rawLine, lineIdx) => {
    const lineNo = lineIdx + 1
    const trimmed = rawLine.trim()
    if (!trimmed) return

    // Extract leading or line-level [mm:ss.xx] tags; inline [mm:ss.xx] after text
    // can appear in bracket-style Word LRC.
    const leadingTags: Array<{ ms: number | null; raw: string; endPos: number }> = []
    let cursor = 0
    while (cursor < trimmed.length) {
      const rest = trimmed.slice(cursor)
      const leadingWhitespace = /^\s*/.exec(rest)?.[0].length ?? 0
      cursor += leadingWhitespace
      const slice = trimmed.slice(cursor)
      const bracketMatch = /^\[([^\]]*)\]/.exec(slice)
      if (!bracketMatch) break
      const tagContent = bracketMatch[1]!
      const tsMatch = /^(\d{1,3}):(\d{2})[.:](\d{2,3})$/.exec(tagContent)
      if (tsMatch) {
        const ms = parseLrcTimestampMS(tsMatch[1]!, tsMatch[2]!, tsMatch[3]!)
        leadingTags.push({ ms, raw: bracketMatch[0], endPos: cursor + bracketMatch[0].length })
        cursor += bracketMatch[0].length
        continue
      }
      // Check if it looks like a malformed timestamp tag like [01:75.00] or [01:20.abc]
      if (/^\d+:\d*/.test(tagContent)) {
        leadingTags.push({ ms: null, raw: bracketMatch[0], endPos: cursor + bracketMatch[0].length })
        cursor += bracketMatch[0].length
        continue
      }
      break
    }

    if (leadingTags.length === 0) {
      const metaMatch = metaTagRegex.exec(trimmed)
      if (metaMatch) {
        const key = metaMatch[1]!.trim().toLowerCase()
        const value = metaMatch[2]!.trim()
        if ((key === 'la' || key === 'lang' || key === 'language') && value) {
          const normalizedLang = normalizeLanguageCode(value)
          if (normalizedLang) languageCode = normalizedLang
        } else if (key === 'offset') {
          const parsedOffset = Number.parseInt(value, 10)
          if (Number.isSafeInteger(parsedOffset)) offsetMS = parsedOffset
        }
        return
      }

      // Check for malformed timestamp anywhere at line start
      if (/^\[[^\]]*\]/.test(trimmed)) {
        parseErrors.push({
          sourceLine: lineNo,
          message: `Line ${lineNo}: unsupported or malformed LRC tag "${trimmed}".`,
        })
      } else {
        parseErrors.push({
          sourceLine: lineNo,
          message: `Line ${lineNo}: missing LRC timestamp ("[mm:ss.xx]") on "${trimmed.slice(0, 60)}".`,
        })
      }
      return
    }

    const bodyRaw = trimmed.slice(leadingTags.at(-1)!.endPos).trim()

    for (const tag of leadingTags) {
      if (tag.ms === null) {
        parseErrors.push({
          sourceLine: lineNo,
          message: `Line ${lineNo}: malformed LRC timestamp "${tag.raw}" (expected [mm:ss.xx]).`,
        })
        collected.push({
          order: order++,
          sourceLine: lineNo,
          startMS: null,
          endMS: null,
          hasExplicitEnd: false,
          text: bodyRaw.replace(angleWordRegex, '').replace(lineTagRegex, '').trim(),
          rawStart: tag.raw,
          parseError: `Malformed LRC timestamp "${tag.raw}"`,
        })
        return
      }
    }

    const shiftedLeadingStarts = leadingTags.map((tag) => Math.max(0, tag.ms! - offsetMS))

    // Parse inline word tags (<mm:ss.xx> or inline [mm:ss.xx]) inside bodyRaw
    const inlineTagPattern = /<(\d{1,3}):(\d{2})[.:](\d{2,3})>|\[(\d{1,3}):(\d{2})[.:](\d{2,3})\]/g
    const inlineMatches: Array<{ index: number; length: number; ms: number | null; raw: string }> = []
    let match: RegExpExecArray | null
    while ((match = inlineTagPattern.exec(bodyRaw)) !== null) {
      const m = match[1] ?? match[4]!
      const s = match[2] ?? match[5]!
      const f = match[3] ?? match[6]!
      inlineMatches.push({
        index: match.index,
        length: match[0].length,
        ms: parseLrcTimestampMS(m, s, f),
        raw: match[0],
      })
    }

    // Check malformed inline angle tags like <01:99.00>
    const badAngleTags = bodyRaw.match(/<\d+[^>]*>/g) ?? []
    for (const bad of badAngleTags) {
      if (!/^<\d{1,3}:[0-5]\d[.:]\d{2,3}>$/.test(bad)) {
        parseErrors.push({
          sourceLine: lineNo,
          message: `Line ${lineNo}: malformed word timestamp "${bad}".`,
        })
      }
    }

    if (inlineMatches.length > 0 && shiftedLeadingStarts.length === 1) {
      const lineStartMS = shiftedLeadingStarts[0]!
      const segments: Array<{ startMS: number; endMS: number | null; text: string }> = []

      const prefixText = bodyRaw.slice(0, inlineMatches[0]!.index).trim()
      if (prefixText) {
        const firstTagMS =
          inlineMatches[0]!.ms !== null ? Math.max(0, inlineMatches[0]!.ms - offsetMS) : null
        segments.push({ startMS: lineStartMS, endMS: firstTagMS, text: prefixText })
      }

      let explicitCueEndMS: number | null = null
      for (let i = 0; i < inlineMatches.length; i++) {
        const current = inlineMatches[i]!
        const next = inlineMatches[i + 1]
        if (current.ms === null) {
          parseErrors.push({
            sourceLine: lineNo,
            message: `Line ${lineNo}: malformed word timestamp "${current.raw}".`,
          })
          continue
        }
        const segStart = Math.max(0, current.ms - offsetMS)
        const segEnd =
          next && next.ms !== null ? Math.max(0, next.ms - offsetMS) : null
        const segText = bodyRaw
          .slice(current.index + current.length, next ? next.index : bodyRaw.length)
          .trim()
        if (!segText) {
          // A trailing tag with no text (e.g. <00:15.20> at line end) acts as the explicit end of the previous word/line.
          if (i === inlineMatches.length - 1) {
            explicitCueEndMS = segStart
            if (segments.length > 0 && segments.at(-1)!.endMS === null) {
              segments.at(-1)!.endMS = segStart
            }
          }
          continue
        }
        segments.push({ startMS: segStart, endMS: segEnd, text: segText })
      }

      const words: RawCueWord[] = []
      for (const seg of segments) {
        words.push(...splitWordTokensAcrossSpan(seg.text, seg.startMS, seg.endMS))
      }

      const normalizedText = words.map((w) => w.text).join(' ')
      collected.push({
        order: order++,
        sourceLine: lineNo,
        startMS: lineStartMS,
        endMS: explicitCueEndMS,
        hasExplicitEnd: explicitCueEndMS !== null,
        text: normalizedText,
        ...(words.length > 0 ? { words } : {}),
        rawStart: leadingTags[0]!.raw,
      })
      return
    }

    // Standard line LRC (supports multiple leading tags like [00:10.00][00:45.00]Chorus)
    const cleanText = bodyRaw.replace(/\s+/g, ' ').trim()
    for (let i = 0; i < shiftedLeadingStarts.length; i++) {
      collected.push({
        order: order++,
        sourceLine: lineNo,
        startMS: shiftedLeadingStarts[i]!,
        endMS: null,
        hasExplicitEnd: false,
        text: cleanText,
        rawStart: leadingTags[i]!.raw,
      })
    }
  })

  collected.sort((a, b) => {
    if (a.startMS === null && b.startMS === null) return a.order - b.order
    if (a.startMS === null) return 1
    if (b.startMS === null) return -1
    if (a.startMS !== b.startMS) return a.startMS - b.startMS
    return a.order - b.order
  })

  return {
    cues: collected.map(({ order: _order, ...cue }) => cue),
    languageCode,
    offsetMS,
    parseErrors,
  }
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseSRTCues(source: string): ParsedFormatResult {
  const normalized = normalizeLineEndings(source)
  const rawLines = normalized.split('\n')
  const cues: RawParsedCue[] = []
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []

  let idx = 0
  while (idx < rawLines.length) {
    while (idx < rawLines.length && !rawLines[idx]!.trim()) idx++
    if (idx >= rawLines.length) break

    const blockStartLine = idx + 1
    const block: string[] = []
    while (idx < rawLines.length && rawLines[idx]!.trim()) {
      block.push(rawLines[idx]!)
      idx++
    }

    const timingLineOffset = block.findIndex((line) => line.includes('-->'))
    if (timingLineOffset === -1) {
      parseErrors.push({
        sourceLine: blockStartLine,
        message: `Line ${blockStartLine}: SRT block is missing "start --> end" timing line.`,
      })
      continue
    }

    const timingLine = block[timingLineOffset]!.trim()
    const timingLineNo = blockStartLine + timingLineOffset
    const arrowParts = timingLine.split('-->')
    const rawStart = (arrowParts[0] ?? '').trim()
    const rawEnd = (arrowParts[1] ?? '').trim().split(/\s+/)[0] ?? ''
    const startMS = parseHmsTimestampMS(rawStart)
    const endMS = parseHmsTimestampMS(rawEnd)
    const text = stripSubtitleMarkup(block.slice(timingLineOffset + 1).join(' '))

    if (startMS === null || endMS === null) {
      parseErrors.push({
        sourceLine: timingLineNo,
        message: `Line ${timingLineNo}: malformed SRT timing "${timingLine}" (expected HH:MM:SS,mmm --> HH:MM:SS,mmm).`,
      })
      cues.push({
        sourceLine: timingLineNo,
        startMS,
        endMS,
        hasExplicitEnd: true,
        text,
        rawStart,
        rawEnd,
        parseError: `Malformed SRT timing "${timingLine}"`,
      })
      continue
    }

    cues.push({
      sourceLine: timingLineNo,
      startMS,
      endMS,
      hasExplicitEnd: true,
      text,
      rawStart,
      rawEnd,
    })
  }

  return { cues, languageCode: 'und', parseErrors }
}

export function parseVTTCues(source: string): ParsedFormatResult {
  const normalized = normalizeLineEndings(source)
  const rawLines = normalized.split('\n')
  const cues: RawParsedCue[] = []
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []

  let languageCode = 'und'
  let idx = 0

  if (rawLines.length > 0 && /^WEBVTT(\s|$)/.test(rawLines[0]!.trim())) {
    idx = 1
    // Consume optional VTT header metadata lines up to the first blank line
    while (idx < rawLines.length && rawLines[idx]!.trim()) {
      const headerLine = rawLines[idx]!.trim()
      const langMatch = /^(?:Language|Lang)\s*:\s*(.+)$/i.exec(headerLine)
      if (langMatch) {
        const normalizedLang = normalizeLanguageCode(langMatch[1])
        if (normalizedLang) languageCode = normalizedLang
      }
      idx++
    }
  } else {
    parseErrors.push({
      sourceLine: 1,
      message: 'Line 1: WebVTT files must begin with a "WEBVTT" header.',
    })
  }

  const inlineVttTs = /<((?:\d{1,3}:)?\d{1,2}:\d{2}\.\d{1,3})>/g

  while (idx < rawLines.length) {
    while (idx < rawLines.length && !rawLines[idx]!.trim()) idx++
    if (idx >= rawLines.length) break

    const blockStartLine = idx + 1
    const block: string[] = []
    while (idx < rawLines.length && rawLines[idx]!.trim()) {
      block.push(rawLines[idx]!)
      idx++
    }

    const head = block[0]!.trim()
    if (/^(NOTE|STYLE|REGION)\b/.test(head)) continue

    const timingLineOffset = block.findIndex((line) => line.includes('-->'))
    if (timingLineOffset === -1) {
      parseErrors.push({
        sourceLine: blockStartLine,
        message: `Line ${blockStartLine}: VTT cue is missing "start --> end" timing line.`,
      })
      continue
    }

    const timingLine = block[timingLineOffset]!.trim()
    const timingLineNo = blockStartLine + timingLineOffset
    const arrowParts = timingLine.split('-->')
    const rawStart = (arrowParts[0] ?? '').trim()
    const rawEnd = (arrowParts[1] ?? '').trim().split(/\s+/)[0] ?? ''
    const startMS = parseHmsTimestampMS(rawStart)
    const endMS = parseHmsTimestampMS(rawEnd)

    const rawBody = block.slice(timingLineOffset + 1).join(' ')

    // Check for inline WebVTT karaoke timestamps (<00:12.340>)
    const tsMatches = [...rawBody.matchAll(inlineVttTs)]
    let words: RawCueWord[] | undefined
    let cleanText = stripSubtitleMarkup(rawBody)

    if (tsMatches.length > 0 && startMS !== null) {
      const segments: Array<{ startMS: number; endMS: number | null; text: string }> = []
      const prefix = stripSubtitleMarkup(rawBody.slice(0, tsMatches[0]!.index!))
      const firstTagMS = parseHmsTimestampMS(tsMatches[0]![1]!)
      if (prefix) {
        segments.push({ startMS, endMS: firstTagMS ?? endMS, text: prefix })
      }
      for (let i = 0; i < tsMatches.length; i++) {
        const cur = tsMatches[i]!
        const next = tsMatches[i + 1]
        const segStart = parseHmsTimestampMS(cur[1]!)
        const segEnd = next ? parseHmsTimestampMS(next[1]!) : endMS
        const segRaw = rawBody.slice(cur.index! + cur[0].length, next ? next.index : rawBody.length)
        const segText = stripSubtitleMarkup(segRaw)
        if (segStart !== null && segText) {
          segments.push({ startMS: segStart, endMS: segEnd, text: segText })
        }
      }
      const expanded: RawCueWord[] = []
      for (const seg of segments) {
        expanded.push(...splitWordTokensAcrossSpan(seg.text, seg.startMS, seg.endMS))
      }
      if (expanded.length > 0) {
        words = expanded
        cleanText = expanded.map((w) => w.text).join(' ')
      }
    }

    if (startMS === null || endMS === null) {
      parseErrors.push({
        sourceLine: timingLineNo,
        message: `Line ${timingLineNo}: malformed VTT timing "${timingLine}" (expected HH:MM:SS.mmm --> HH:MM:SS.mmm).`,
      })
      cues.push({
        sourceLine: timingLineNo,
        startMS,
        endMS,
        hasExplicitEnd: true,
        text: cleanText,
        rawStart,
        rawEnd,
        parseError: `Malformed VTT timing "${timingLine}"`,
      })
      continue
    }

    cues.push({
      sourceLine: timingLineNo,
      startMS,
      endMS,
      hasExplicitEnd: true,
      text: cleanText,
      ...(words ? { words } : {}),
      rawStart,
      rawEnd,
    })
  }

  return { cues, languageCode, parseErrors }
}

function parseASSKaraokeText(rawText: string, cueStartMS: number, cueEndMS: number | null): { text: string; words?: RawCueWord[] } {
  const normalized = rawText.replace(/\\N|\\n|\\h/g, ' ')
  // Check for ASS karaoke override tags: {\k50}, {\kf50}, {\ko50}, {\K50}
  const tagRegex = /\{([^}]*)\}/g
  const hasKaraoke = /\{[^}]*\\[kK][fo]?\d+[^}]*\}/.test(normalized)

  if (!hasKaraoke) {
    return {
      text: normalized.replace(tagRegex, '').replace(/\s+/g, ' ').trim(),
    }
  }

  const parts: Array<{ startMS: number; endMS: number; text: string }> = []
  let cursorTime = cueStartMS
  let lastIdx = 0
  let pendingDurMS = 0
  let match: RegExpExecArray | null

  while ((match = tagRegex.exec(normalized)) !== null) {
    const chunk = normalized.slice(lastIdx, match.index)
    if (chunk.trim()) {
      const end = cursorTime + pendingDurMS
      parts.push({ startMS: cursorTime, endMS: end, text: chunk })
      cursorTime = end
      pendingDurMS = 0
    } else if (pendingDurMS > 0) {
      cursorTime += pendingDurMS
      pendingDurMS = 0
    }

    const kMatch = /\\[kK][fo]?(\d+)/.exec(match[1]!)
    if (kMatch) {
      pendingDurMS = Number.parseInt(kMatch[1]!, 10) * 10
    }
    lastIdx = match.index + match[0].length
  }

  const tail = normalized.slice(lastIdx)
  if (tail.trim()) {
    const end = pendingDurMS > 0 ? cursorTime + pendingDurMS : (cueEndMS ?? cursorTime)
    parts.push({ startMS: cursorTime, endMS: end, text: tail })
  }

  // Group syllables that have no separating whitespace into whole words
  const words: RawCueWord[] = []
  let currentWord: { startMS: number; endMS: number; text: string } | null = null

  const flushCurrent = () => {
    if (currentWord && currentWord.text.trim()) {
      words.push({
        startMS: currentWord.startMS,
        endMS: currentWord.endMS,
        text: currentWord.text.trim(),
      })
    }
    currentWord = null
  }

  for (const part of parts) {
    const startsWithSpace = /^\s/.test(part.text)
    const endsWithSpace = /\s$/.test(part.text)
    const tokens = part.text.trim().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) {
      if (part.text.includes(' ')) flushCurrent()
      continue
    }
    if (startsWithSpace) flushCurrent()

    if (tokens.length === 1) {
      if (currentWord) {
        currentWord.text += tokens[0]!
        currentWord.endMS = Math.max(currentWord.endMS, part.endMS)
      } else {
        currentWord = { startMS: part.startMS, endMS: part.endMS, text: tokens[0]! }
      }
      if (endsWithSpace) flushCurrent()
    } else {
      const split = splitWordTokensAcrossSpan(tokens.join(' '), part.startMS, part.endMS)
      if (currentWord) {
        currentWord.text += split[0]!.text
        currentWord.endMS = split[0]!.endMS ?? currentWord.endMS
        flushCurrent()
        for (let i = 1; i < split.length; i++) {
          const item = split[i]!
          if (i === split.length - 1 && !endsWithSpace) {
            currentWord = { startMS: item.startMS, endMS: item.endMS ?? item.startMS, text: item.text }
          } else {
            words.push(item)
          }
        }
      } else {
        for (let i = 0; i < split.length; i++) {
          const item = split[i]!
          if (i === split.length - 1 && !endsWithSpace) {
            currentWord = { startMS: item.startMS, endMS: item.endMS ?? item.startMS, text: item.text }
          } else {
            words.push(item)
          }
        }
      }
    }
  }
  flushCurrent()

  if (words.length === 0) {
    return { text: normalized.replace(tagRegex, '').replace(/\s+/g, ' ').trim() }
  }
  const lastWord = words.at(-1)!
  if (cueEndMS !== null && lastWord.endMS !== null && lastWord.endMS > cueEndMS) {
    lastWord.endMS = cueEndMS
  }
  return {
    text: words.map((w) => w.text).join(' '),
    words,
  }
}

export function parseASSCues(source: string): ParsedFormatResult {
  const lines = normalizeLineEndings(source).split('\n')
  const defaultFields = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text']
  let fields = defaultFields
  let inEvents = false
  let hasEvents = false
  let languageCode = 'und'
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []
  const collected: Array<RawParsedCue & { order: number }> = []
  let order = 0

  lines.forEach((rawLine, idx) => {
    const lineNo = idx + 1
    const trimmed = rawLine.trim()
    if (!trimmed) return

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const section = trimmed.toLowerCase()
      inEvents = section === '[events]'
      if (inEvents) {
        hasEvents = true
        fields = defaultFields
      }
      return
    }

    if (!inEvents) {
      const langMatch = /^(?:Language|Lang)\s*:\s*(.+)$/i.exec(trimmed)
      if (langMatch) {
        const normalizedLang = normalizeLanguageCode(langMatch[1])
        if (normalizedLang) languageCode = normalizedLang
      }
      return
    }

    if (/^Format:/i.test(trimmed)) {
      fields = trimmed.slice('Format:'.length).split(',').map((part) => part.trim())
      return
    }

    if (!/^Dialogue:/i.test(trimmed)) return

    const body = trimmed.slice('Dialogue:'.length)
    const values: string[] = []
    let pos = 0
    while (values.length < fields.length - 1) {
      const comma = body.indexOf(',', pos)
      if (comma < 0) break
      values.push(body.slice(pos, comma))
      pos = comma + 1
    }
    values.push(body.slice(pos))

    const getField = (name: string) => {
      const col = fields.findIndex((f) => f.toLowerCase() === name.toLowerCase())
      return col >= 0 ? (values[col] ?? '').trim() : ''
    }

    const rawStart = getField('Start')
    const rawEnd = getField('End')
    const startMS = parseHmsTimestampMS(rawStart)
    const endMS = parseHmsTimestampMS(rawEnd)
    const textCol = fields.findIndex((f) => f.toLowerCase() === 'text')
    const rawText = textCol >= 0 ? (values[textCol] ?? '').trim() : ''

    if (startMS === null || endMS === null) {
      parseErrors.push({
        sourceLine: lineNo,
        message: `Line ${lineNo}: malformed ASS Start/End timestamp ("${rawStart}" → "${rawEnd}", expected H:MM:SS.cc).`,
      })
      collected.push({
        order: order++,
        sourceLine: lineNo,
        startMS,
        endMS,
        hasExplicitEnd: true,
        text: rawText.replace(/\{[^}]*\}/g, '').replace(/\\N|\\n|\\h/g, ' ').trim(),
        rawStart,
        rawEnd,
        parseError: `Malformed ASS timestamp ("${rawStart}" → "${rawEnd}")`,
      })
      return
    }

    const parsedText = parseASSKaraokeText(rawText, startMS, endMS)
    collected.push({
      order: order++,
      sourceLine: lineNo,
      startMS,
      endMS,
      hasExplicitEnd: true,
      text: parsedText.text,
      ...(parsedText.words ? { words: parsedText.words } : {}),
      rawStart,
      rawEnd,
    })
  })

  if (!hasEvents) {
    parseErrors.push({ message: 'Missing [Events] section in ASS file.' })
  }

  collected.sort((a, b) => {
    if (a.startMS === null && b.startMS === null) return a.order - b.order
    if (a.startMS === null) return 1
    if (b.startMS === null) return -1
    if (a.startMS !== b.startMS) return a.startMS - b.startMS
    return a.order - b.order
  })

  return {
    cues: collected.map(({ order: _order, ...cue }) => cue),
    languageCode,
    parseErrors,
  }
}

type XmlNode =
  | { kind: 'text'; text: string }
  | { kind: 'element'; tag: string; attrs: Record<string, string>; children: XmlNode[] }

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseXmlAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const attrRegex = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m: RegExpExecArray | null
  while ((m = attrRegex.exec(rawAttrs)) !== null) {
    const key = m[1]!
    const val = decodeXmlEntities(m[2] ?? m[3] ?? '')
    attrs[key] = val
    const local = key.includes(':') ? key.split(':').pop()! : key
    if (!(local in attrs)) attrs[local] = val
  }
  return attrs
}

function parseXmlTree(source: string): XmlNode[] {
  const cleaned = normalizeLineEndings(source)
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')

  const root: { children: XmlNode[] } = { children: [] }
  const stack: Array<{ tag: string; attrs: Record<string, string>; children: XmlNode[] }> = []

  const tokenRegex = /<([^>]+)>|([^<]+)/g
  let m: RegExpExecArray | null
  while ((m = tokenRegex.exec(cleaned)) !== null) {
    const parent = stack.at(-1) ?? root
    if (m[2] !== undefined) {
      parent.children.push({ kind: 'text', text: decodeXmlEntities(m[2]) })
      continue
    }

    const rawTag = m[1]!.trim()
    if (!rawTag) continue

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().split(/\s+/)[0]!.toLowerCase()
      const closeLocal = closeName.includes(':') ? closeName.split(':').pop()! : closeName
      for (let i = stack.length - 1; i >= 0; i--) {
        const entryTag = stack[i]!.tag.toLowerCase()
        const entryLocal = entryTag.includes(':') ? entryTag.split(':').pop()! : entryTag
        if (entryTag === closeName || entryLocal === closeLocal) {
          stack.length = i
          break
        }
      }
      continue
    }

    const selfClosing = rawTag.endsWith('/')
    const body = selfClosing ? rawTag.slice(0, -1).trim() : rawTag
    const spaceIdx = body.search(/\s/)
    const tag = (spaceIdx === -1 ? body : body.slice(0, spaceIdx)).trim()
    const rawAttrs = spaceIdx === -1 ? '' : body.slice(spaceIdx + 1)
    const elem: XmlNode & { kind: 'element' } = {
      kind: 'element',
      tag,
      attrs: parseXmlAttrs(rawAttrs),
      children: [],
    }
    parent.children.push(elem)
    if (!selfClosing) {
      stack.push(elem)
    }
  }

  return root.children
}

function localName(tag: string): string {
  const idx = tag.indexOf(':')
  return (idx >= 0 ? tag.slice(idx + 1) : tag).toLowerCase()
}

function collectElements(nodes: XmlNode[], name: string, out: Array<XmlNode & { kind: 'element' }> = []) {
  for (const node of nodes) {
    if (node.kind !== 'element') continue
    if (localName(node.tag) === name) out.push(node)
    collectElements(node.children, name, out)
  }
  return out
}

function parseTTMLTimeMS(raw: string | undefined, frameRate: number, tickRate: number): number | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Offset times: 12.34s, 12340ms, 1.5m, 0.5h, 100t
  const offsetMatch = /^(\d+(?:\.\d+)?)(ms|s|m|h|t)$/i.exec(trimmed)
  if (offsetMatch) {
    const val = Number.parseFloat(offsetMatch[1]!)
    if (!Number.isFinite(val) || val < 0) return null
    const unit = offsetMatch[2]!.toLowerCase()
    if (unit === 'ms') return Math.round(val)
    if (unit === 's') return Math.round(val * 1000)
    if (unit === 'm') return Math.round(val * 60_000)
    if (unit === 'h') return Math.round(val * 3_600_000)
    if (unit === 't') return tickRate > 0 ? Math.round((val / tickRate) * 1000) : null
  }

  // Clock time with frames: HH:MM:SS:ff
  const frameMatch = /^(\d{1,3}):(\d{2}):(\d{2}):(\d{1,3})$/.exec(trimmed)
  if (frameMatch) {
    const h = Number.parseInt(frameMatch[1]!, 10)
    const m = Number.parseInt(frameMatch[2]!, 10)
    const s = Number.parseInt(frameMatch[3]!, 10)
    const f = Number.parseInt(frameMatch[4]!, 10)
    if (m >= 60 || s >= 60 || frameRate <= 0) return null
    return Math.round(h * 3_600_000 + m * 60_000 + s * 1000 + (f / frameRate) * 1000)
  }

  return parseHmsTimestampMS(trimmed)
}

function extractTTMLParagraph(
  pElem: XmlNode & { kind: 'element' },
  frameRate: number,
  tickRate: number,
): { text: string; words: RawCueWord[]; hasTimedSpans: boolean; wordErrors: string[] } {
  const pieces: Array<
    | { kind: 'text'; text: string }
    | { kind: 'space' }
    | { kind: 'word'; text: string; startMS: number | null; endMS: number | null }
  > = []
  const wordErrors: string[] = []
  let hasTimedSpans = false

  const flattenPlain = (nodes: XmlNode[]): string => {
    let acc = ''
    for (const child of nodes) {
      if (child.kind === 'text') {
        acc += child.text
      } else if (localName(child.tag) === 'br') {
        acc += ' '
      } else {
        const role = (child.attrs['ttm:role'] ?? child.attrs.role ?? '').toLowerCase()
        if (role === 'x-translation' || role === 'x-roman') continue
        acc += flattenPlain(child.children)
      }
    }
    return acc
  }

  const walk = (nodes: XmlNode[]) => {
    for (const child of nodes) {
      if (child.kind === 'text') {
        const raw = child.text.replace(/\s+/g, ' ')
        if (!raw) continue
        if (raw === ' ') {
          pieces.push({ kind: 'space' })
          continue
        }
        if (/^\s/.test(raw)) pieces.push({ kind: 'space' })
        const trimmed = raw.trim()
        if (trimmed) pieces.push({ kind: 'text', text: trimmed })
        if (/\s$/.test(raw)) pieces.push({ kind: 'space' })
        continue
      }

      const name = localName(child.tag)
      const role = (child.attrs['ttm:role'] ?? child.attrs.role ?? '').toLowerCase()
      if (role === 'x-translation' || role === 'x-roman') continue

      if (name === 'br') {
        pieces.push({ kind: 'space' })
        continue
      }

      if (name === 'span' && (child.attrs.begin !== undefined || child.attrs.end !== undefined || child.attrs.dur !== undefined)) {
        hasTimedSpans = true
        const spanText = flattenPlain(child.children).replace(/\s+/g, ' ').trim()
        if (!spanText) continue
        const sStart = parseTTMLTimeMS(child.attrs.begin, frameRate, tickRate)
        const sDur = parseTTMLTimeMS(child.attrs.dur, frameRate, tickRate)
        let sEnd = parseTTMLTimeMS(child.attrs.end, frameRate, tickRate)
        if (sEnd === null && sStart !== null && sDur !== null) {
          sEnd = sStart + sDur
        }
        if (sStart === null) {
          wordErrors.push(`Malformed TTML span begin "${child.attrs.begin ?? ''}" on "${spanText}".`)
        }
        // Preserve leading/trailing space outside span text
        const rawSpan = flattenPlain(child.children)
        if (/^\s/.test(rawSpan)) pieces.push({ kind: 'space' })
        pieces.push({ kind: 'word', text: spanText, startMS: sStart, endMS: sEnd })
        if (/\s$/.test(rawSpan)) pieces.push({ kind: 'space' })
        continue
      }

      walk(child.children)
    }
  }

  walk(pElem.children)

  // Collapse pieces into final line text and word timings when timed spans exist
  if (!hasTimedSpans) {
    let text = ''
    for (const piece of pieces) {
      if (piece.kind === 'space') {
        if (text && !text.endsWith(' ')) text += ' '
      } else {
        text += piece.text
      }
    }
    return { text: text.trim(), words: [], hasTimedSpans: false, wordErrors }
  }

  // Merge punctuation / adjacent pieces around timed spans without spaces into word tokens
  const words: RawCueWord[] = []
  let activeToken: { text: string; startMS: number | null; endMS: number | null } | null = null

  const flushToken = () => {
    if (!activeToken || !activeToken.text.trim()) {
      activeToken = null
      return
    }
    if (activeToken.startMS !== null) {
      words.push(...splitWordTokensAcrossSpan(activeToken.text, activeToken.startMS, activeToken.endMS))
    }
    activeToken = null
  }

  for (const piece of pieces) {
    if (piece.kind === 'space') {
      flushToken()
      continue
    }
    if (piece.kind === 'word') {
      if (!activeToken) {
        activeToken = { text: piece.text, startMS: piece.startMS, endMS: piece.endMS }
      } else if (activeToken.startMS === null) {
        activeToken.text += piece.text
        activeToken.startMS = piece.startMS
        activeToken.endMS = piece.endMS
      } else {
        // Two timed spans without space (e.g., syllables or sub-words): keep separate or merge if punctuation
        flushToken()
        activeToken = { text: piece.text, startMS: piece.startMS, endMS: piece.endMS }
      }
      continue
    }
    // Untimed text (e.g. punctuation "," right after </span> or background "(" before <span>)
    if (activeToken) {
      activeToken.text += piece.text
    } else {
      activeToken = { text: piece.text, startMS: null, endMS: null }
    }
  }
  flushToken()

  if (words.length === 0) {
    return {
      text: flattenPlain(pElem.children).replace(/\s+/g, ' ').trim(),
      words: [],
      hasTimedSpans: false,
      wordErrors,
    }
  }

  return {
    text: words.map((w) => w.text).join(' '),
    words,
    hasTimedSpans: true,
    wordErrors,
  }
}

export function parseTTMLCues(source: string): ParsedFormatResult {
  const tree = parseXmlTree(source)
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []
  const ttElems = collectElements(tree, 'tt')
  const ttRoot = ttElems[0]
  if (!ttRoot) {
    return {
      cues: [],
      languageCode: 'und',
      parseErrors: [{ message: 'Invalid TTML document: missing <tt> root element.' }],
    }
  }

  const rawLang =
    ttRoot.attrs['xml:lang'] ??
    ttRoot.attrs.lang ??
    collectElements(tree, 'body')[0]?.attrs['xml:lang'] ??
    collectElements(tree, 'div')[0]?.attrs['xml:lang']
  const languageCode = normalizeLanguageCode(rawLang) ?? 'und'

  const frameRate = Number.parseFloat(ttRoot.attrs['ttp:frameRate'] ?? ttRoot.attrs.frameRate ?? '30') || 30
  const tickRate = Number.parseFloat(ttRoot.attrs['ttp:tickRate'] ?? ttRoot.attrs.tickRate ?? '1000') || 1000

  const paragraphs = collectElements(tree, 'p')
  const cues: RawParsedCue[] = []

  paragraphs.forEach((pElem, index) => {
    const cueNo = index + 1
    const extracted = extractTTMLParagraph(pElem, frameRate, tickRate)
    for (const wErr of extracted.wordErrors) {
      parseErrors.push({ sourceLine: cueNo, message: `TTML cue ${cueNo}: ${wErr}` })
    }

    if (!extracted.text) return

    const hasBeginAttr = pElem.attrs.begin !== undefined
    const hasEndAttr = pElem.attrs.end !== undefined
    const hasDurAttr = pElem.attrs.dur !== undefined

    let startMS = parseTTMLTimeMS(pElem.attrs.begin, frameRate, tickRate)
    let endMS = parseTTMLTimeMS(pElem.attrs.end, frameRate, tickRate)
    const durMS = parseTTMLTimeMS(pElem.attrs.dur, frameRate, tickRate)

    if (endMS === null && startMS !== null && durMS !== null) {
      endMS = startMS + durMS
    }

    if (!hasBeginAttr && extracted.words.length > 0) {
      startMS = extracted.words[0]!.startMS
    }
    if (!hasEndAttr && !hasDurAttr && extracted.words.length > 0) {
      const lastWord = extracted.words.at(-1)!
      endMS = lastWord.endMS ?? lastWord.startMS
    }

    if (hasBeginAttr && startMS === null) {
      parseErrors.push({
        sourceLine: cueNo,
        message: `TTML cue ${cueNo}: unsupported begin timestamp "${pElem.attrs.begin}".`,
      })
    }
    if ((hasEndAttr && endMS === null) || (hasDurAttr && durMS === null)) {
      parseErrors.push({
        sourceLine: cueNo,
        message: `TTML cue ${cueNo}: unsupported end/dur timestamp "${pElem.attrs.end ?? pElem.attrs.dur}".`,
      })
    }
    if (!hasBeginAttr && startMS === null) {
      parseErrors.push({
        sourceLine: cueNo,
        message: `TTML cue ${cueNo}: missing begin timestamp on "${extracted.text.slice(0, 50)}".`,
      })
    }

    cues.push({
      sourceLine: cueNo,
      startMS,
      endMS,
      hasExplicitEnd: hasEndAttr || hasDurAttr || (extracted.words.length > 0 && endMS !== null),
      text: extracted.text,
      ...(extracted.words.length > 0 ? { words: extracted.words } : {}),
      rawStart: pElem.attrs.begin,
      rawEnd: pElem.attrs.end ?? pElem.attrs.dur,
    })
  })

  return { cues, languageCode, parseErrors }
}
