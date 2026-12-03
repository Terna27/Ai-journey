import type { SaveTrackLyricsInput } from './api'
import type { LyricLine, LyricWord } from '../types/lyrics'
import {
  normalizeLanguageCode,
  normalizeLineEndings,
  parseASSCues,
  parseLRCCues,
  parseSRTCues,
  parseTTMLCues,
  parseVTTCues,
  type RawCueWord,
  type RawParsedCue,
} from './lyricsFormatParsers.ts'

export type LyricsImportFormat =
  | 'json'
  | 'lrc'
  | 'word-lrc'
  | 'srt'
  | 'vtt'
  | 'ass'
  | 'ttml'
  | 'txt'

export type ImportedCue = {
  id: string
  sourceLine?: number
  startMS: number | null
  endMS: number | null
  hasExplicitEnd: boolean
  lastWordHasExplicitEnd?: boolean
  text: string
  words?: LyricWord[]
  rawStart?: string
  rawEnd?: string
  parseError?: string
}

export type ImportTimingIssueCode =
  | 'INVALID_END_BEFORE_START'
  | 'INVALID_END_EQUAL_START'
  | 'INVALID_END_BEYOND_TRACK'
  | 'START_BEYOND_TRACK'
  | 'NON_INCREASING_START'
  | 'OVERLAPPING_CUES'
  | 'UNSUPPORTED_TIMING'
  | 'EMPTY_TEXT'
  | 'INVALID_WORD_TIMING'

export type ImportTimingIssue = {
  cueIndex: number | null
  cueID: string | null
  code: ImportTimingIssueCode
  message: string
  startMS?: number | null
  endMS?: number | null
  trackDurationMS?: number
  relatedCueIndex?: number
}

export type LyricsImportAnalysis = {
  format: LyricsImportFormat
  formatLabel: string
  lyricsType: 'PLAIN' | 'SYNCED'
  languageCode: string
  plainLyrics: string
  cues: ImportedCue[]
  issues: ImportTimingIssue[]
  payload: SaveTrackLyricsInput | null
  summaryError: string
  trackDurationMS?: number
  hasWordTiming: boolean
}

export const SUPPORTED_LYRICS_EXTENSIONS = [
  '.json',
  '.lrc',
  '.srt',
  '.vtt',
  '.ass',
  '.ssa',
  '.ttml',
  '.xml',
  '.txt',
]

export const SUPPORTED_LYRICS_ACCEPT =
  '.json,.lrc,.srt,.vtt,.ass,.ssa,.ttml,.xml,.txt,application/json,text/plain,text/vtt,application/ttml+xml,application/xml,text/xml'

const FORMAT_LABELS: Record<LyricsImportFormat, string> = {
  json: 'JSON',
  lrc: 'LRC',
  'word-lrc': 'Word LRC',
  srt: 'SRT',
  vtt: 'WebVTT',
  ass: 'ASS / SSA',
  ttml: 'TTML',
  txt: 'Plain Text',
}

const MAX_PLAIN_CHARACTERS = 100_000
const MAX_LINE_CHARACTERS = 1000
const MAX_SYNCED_LINES = 5000
const MAX_WORDS_TOTAL = 30_000
const MAX_WORDS_PER_LINE = 1000

const fail = (message: string): never => {
  throw new Error(message)
}

const characters = (text: string) => Array.from(text).length

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return fail('Lyrics must be a JSON object.')
  }
  return value as Record<string, unknown>
}

const milliseconds = (value: unknown, label: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    return fail(`${label} must be a nonnegative integer in milliseconds.`)
  }
  return value
}

export function formatLyricsTimestampMS(ms: number): string {
  const safe = Math.max(0, Math.round(ms))
  const hours = Math.floor(safe / 3_600_000)
  const minutes = Math.floor((safe % 3_600_000) / 60_000)
  const seconds = Math.floor((safe % 60_000) / 1000)
  const millis = safe % 1000
  const base = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`
  return hours > 0 ? `${hours}:${base}` : base
}

export function parseLyricsTimestampInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) {
    const ms = Number.parseInt(trimmed, 10)
    return Number.isSafeInteger(ms) && ms >= 0 ? ms : null
  }
  const hmsMatch = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})(?:[.:,](\d{1,3}))?$/.exec(trimmed)
  if (!hmsMatch) return null
  const hasHours = hmsMatch[1] !== undefined
  const hours = hasHours ? Number.parseInt(hmsMatch[1]!, 10) : 0
  const minutes = Number.parseInt(hmsMatch[2]!, 10)
  const seconds = Number.parseInt(hmsMatch[3]!, 10)
  const frac = hmsMatch[4] ? Number.parseInt(hmsMatch[4]!.padEnd(3, '0').slice(0, 3), 10) : 0
  if (
    !Number.isSafeInteger(hours) ||
    !Number.isSafeInteger(minutes) ||
    !Number.isSafeInteger(seconds) ||
    !Number.isSafeInteger(frac) ||
    (hasHours && minutes >= 60) ||
    seconds >= 60
  ) {
    return null
  }
  return hours * 3_600_000 + minutes * 60_000 + seconds * 1000 + frac
}

function snippet(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return '(blank)'
  return clean.length > 42 ? `${clean.slice(0, 39)}...` : clean
}

function formatCueInvalidEndMessage(params: {
  lineNumber: number
  text: string
  startMS: number
  endMS: number
  trackDurationMS?: number
}): { code: ImportTimingIssueCode; message: string } {
  const { lineNumber, text, startMS, endMS, trackDurationMS } = params
  const bounded = trackDurationMS !== undefined && Number.isFinite(trackDurationMS) && trackDurationMS > 0
  const label = `Line ${lineNumber} ("${snippet(text)}")`
  if (endMS <= startMS) {
    const relation = endMS === startMS ? 'equal to' : 'before'
    return {
      code: endMS === startMS ? 'INVALID_END_EQUAL_START' : 'INVALID_END_BEFORE_START',
      message: `${label}: invalid end timestamp — end ${formatLyricsTimestampMS(endMS)} (${endMS} ms) is ${relation} start ${formatLyricsTimestampMS(startMS)} (${startMS} ms).`,
    }
  }
  if (bounded && endMS > trackDurationMS!) {
    return {
      code: 'INVALID_END_BEYOND_TRACK',
      message: `${label}: invalid end timestamp — end ${formatLyricsTimestampMS(endMS)} (${endMS} ms) is beyond the detected track duration ${formatLyricsTimestampMS(trackDurationMS!)} (${trackDurationMS} ms) (start: ${formatLyricsTimestampMS(startMS)}, ${startMS} ms).`,
    }
  }
  return {
    code: 'INVALID_END_BEFORE_START',
    message: `${label}: invalid end timestamp (${formatLyricsTimestampMS(endMS)}).`,
  }
}

function normalizeWordsForLine(
  rawWords: RawCueWord[] | undefined,
  lineStartMS: number,
  lineEndMS: number | null,
  nextLineStartMS: number | null,
  trackDurationMS: number | undefined,
): LyricWord[] | undefined {
  if (!rawWords || rawWords.length === 0) return undefined
  const bounded = trackDurationMS !== undefined && Number.isFinite(trackDurationMS) && trackDurationMS > 0
  const fallbackLineEnd =
    lineEndMS ??
    (nextLineStartMS !== null && nextLineStartMS > lineStartMS
      ? nextLineStartMS
      : bounded && trackDurationMS! > lineStartMS
        ? trackDurationMS!
        : null)

  return rawWords.map((word, index) => {
    const nextWord = rawWords[index + 1]
    const inferredEnd =
      word.endMS ??
      (nextWord ? Math.max(word.startMS, nextWord.startMS) : fallbackLineEnd ?? word.startMS + 400)
    return {
      start_ms: word.startMS,
      end_ms: inferredEnd,
      text: word.text.trim(),
    }
  })
}

export function detectLyricsFormat(source: string, filename?: string): LyricsImportFormat {
  const cleaned = normalizeLineEndings(source).trim()
  const ext = filename?.split('.').pop()?.toLowerCase() ?? ''

  if (ext === 'json') return 'json'
  if (ext === 'vtt') return 'vtt'
  if (ext === 'ass' || ext === 'ssa') return 'ass'
  if (ext === 'ttml' || ext === 'xml') return 'ttml'
  if (ext === 'srt') return 'srt'
  if (ext === 'txt') return 'txt'

  if (!cleaned) return 'txt'
  if (/^WEBVTT(\s|$)/m.test(cleaned.slice(0, 512))) return 'vtt'
  if (
    /\[Script Info\]/i.test(cleaned) ||
    /\[V4\+? Styles\]/i.test(cleaned) ||
    /\[Events\]/i.test(cleaned) ||
    /^Dialogue:/m.test(cleaned)
  ) {
    return 'ass'
  }
  if (/^<\?xml\b/i.test(cleaned) || /<tt[\s>]/i.test(cleaned.slice(0, 1024))) return 'ttml'
  if (/\d{1,2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{3}/.test(cleaned)) {
    return 'srt'
  }
  if (/\[\d{1,3}:\d{2}[.:]\d{2,3}\]/.test(cleaned)) {
    const hasInlineAngle = /<\d{1,3}:\d{2}[.:]\d{2,3}>/.test(cleaned)
    const hasInlineBracketAfterText = /\[\d{1,3}:\d{2}[.:]\d{2,3}\][^\n]*\S[^\n]*\[\d{1,3}:\d{2}[.:]\d{2,3}\]/.test(cleaned)
    return hasInlineAngle || hasInlineBracketAfterText ? 'word-lrc' : 'lrc'
  }
  if (ext === 'lrc') return 'lrc'
  if (cleaned.startsWith('{') || /^\[\s*[{}"0-9tfn-]/.test(cleaned)) return 'json'
  return 'txt'
}

// Match flattened converter words by text order, preserving punctuation.
function attachImportedWords(data: Record<string, unknown>, rows: unknown): unknown {
  if (!Array.isArray(rows) || data.words === undefined) return rows
  if (!Array.isArray(data.words) || data.words.length > MAX_WORDS_TOTAL) {
    return fail('Invalid word list (maximum 30000 words).')
  }
  if (data.words.length === 0) return rows
  if (rows.some((value) => object(value).words !== undefined)) {
    return fail('Provide flattened words or per-line words, not both.')
  }
  const normal = (text: string) =>
    text.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}']/gu, '')
  const flatWords = data.words
  let cursor = 0
  const result = rows.map((value) => {
    const row = object(value)
    if (typeof row.text !== 'string') return fail('Each lyric line needs text.')
    const tokens = row.text.trim().split(/\s+/).filter(Boolean)
    if (!tokens.length) return row
    const words = tokens.map((token) => {
      const raw = object(flatWords[cursor++])
      if (typeof raw.text !== 'string' || normal(raw.text) !== normal(token)) {
        return fail('Word text does not match the lyric lines. Check the exported file.')
      }
      const seconds = raw.start_ms === undefined && raw.time_ms === undefined && raw.startMs === undefined
      const start = seconds
        ? secondsMilliseconds(raw.start)
        : milliseconds(raw.start_ms ?? raw.time_ms ?? raw.startMs, 'Word start')
      const end = seconds
        ? secondsMilliseconds(raw.end)
        : milliseconds(raw.end_ms ?? raw.endMs, 'Word end')
      return { start_ms: start, end_ms: end, text: token }
    })
    const first = words[0]!
    const last = words.at(-1)!
    // Use supplied word timing as the authoritative line envelope.
    return { text: row.text, start_ms: first.start_ms, end_ms: last.end_ms, words }
  })
  if (cursor !== data.words.length) return fail('Some exported words do not belong to a lyric line.')
  return result
}

function secondsMilliseconds(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return fail('Word timestamps must be nonnegative seconds.')
  }
  return milliseconds(Math.round(value * 1000), 'Word timestamp')
}

function validateWordsStrict(
  value: unknown,
  start: number,
  end: number | undefined,
  text: string,
  lineNumber: number,
): LyricWord[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_WORDS_PER_LINE) {
    return fail(`Line ${lineNumber}: invalid per-line words (maximum 1000).`)
  }
  let previous = start
  const words = value.map((raw, wordIdx) => {
    const word = object(raw)
    const from =
      word.start_ms !== undefined
        ? milliseconds(word.start_ms, `Line ${lineNumber} word ${wordIdx + 1} start`)
        : word.startMs !== undefined
          ? milliseconds(word.startMs, `Line ${lineNumber} word ${wordIdx + 1} start`)
          : secondsMilliseconds(word.start)
    const to =
      word.end_ms !== undefined
        ? milliseconds(word.end_ms, `Line ${lineNumber} word ${wordIdx + 1} end`)
        : word.endMs !== undefined
          ? milliseconds(word.endMs, `Line ${lineNumber} word ${wordIdx + 1} end`)
          : secondsMilliseconds(word.end)

    if (from < previous || to < from || (end !== undefined && to > end)) {
      return fail(
        `Line ${lineNumber} ("${snippet(text)}"): word ${wordIdx + 1} ("${String(word.text ?? '')}") timing (${formatLyricsTimestampMS(from)}–${formatLyricsTimestampMS(to)}) is out of order or outside line bounds (${formatLyricsTimestampMS(start)}–${end !== undefined ? formatLyricsTimestampMS(end) : 'open'}).`,
      )
    }
    previous = to
    if (typeof word.text !== 'string' || !word.text.trim() || characters(word.text) > MAX_LINE_CHARACTERS) {
      return fail(`Line ${lineNumber}: each timed word needs non-empty text.`)
    }
    return { start_ms: from, end_ms: to, text: word.text.trim() }
  })
  if (words.length && words.map((word) => word.text).join(' ') !== text.replace(/\s+/g, ' ')) {
    return fail(`Line ${lineNumber} ("${snippet(text)}"): timed words must match the lyric line text.`)
  }
  return words
}

function extractJsonLanguage(data: Record<string, unknown>): string {
  const metadata =
    data.metadata && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : undefined
  const rawLanguage = data.language ?? data.language_code ?? metadata?.la ?? metadata?.lang ?? 'und'
  const normalized = normalizeLanguageCode(rawLanguage)
  if (!normalized) fail('Invalid lyrics language code.')
  return normalized!
}

export function parseLyricsJSON(source: string, durationMS?: number): SaveTrackLyricsInput {
  const data = object(JSON.parse(source.replace(/^\uFEFF/, '')))
  if (data.sync_type !== undefined && !['line', 'word'].includes(String(data.sync_type))) {
    fail('Unsupported synchronization type.')
  }
  if (data.lyrics_type !== undefined && data.lyrics_type !== 'SYNCED') {
    fail('Upload synchronized lyrics JSON.')
  }
  if (data.lines !== undefined && data.synced_lines !== undefined) {
    fail('Provide lines or synced_lines, not both.')
  }
  let rows = data.lines ?? data.synced_lines
  rows = attachImportedWords(data, rows)
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_SYNCED_LINES) {
    return fail('Provide between 1 and 5000 lyric lines.')
  }
  const language = extractJsonLanguage(data)
  const bounded = durationMS !== undefined && Number.isFinite(durationMS) && durationMS > 0
  let previous = -1
  const parsed = rows.map((value, index) => {
    const lineNo = index + 1
    const row = object(value)
    const startMsField = row.start_ms ?? row.time_ms ?? row.timeMs ?? row.startMs
    if (row.start_ms !== undefined && row.time_ms !== undefined && row.start_ms !== row.time_ms) {
      fail(`Line ${lineNo}: conflicting timestamps.`)
    }
    const secondsToMS = (val: unknown, label: string) => {
      if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
        return fail(`${label} must be a nonnegative number in seconds.`)
      }
      return milliseconds(Math.round(val * 1000), label)
    }
    const usesSeconds = startMsField === undefined && row.start !== undefined
    if (startMsField !== undefined && row.start !== undefined) {
      fail(`Line ${lineNo}: use either seconds or milliseconds, not both.`)
    }
    if (usesSeconds && (row.end_ms !== undefined || row.endMs !== undefined)) {
      fail(`Line ${lineNo}: use end with start (seconds).`)
    }
    if (!usesSeconds && row.end !== undefined) {
      fail(`Line ${lineNo}: use end_ms with millisecond timestamps.`)
    }
    const start = usesSeconds
      ? secondsToMS(row.start, `Line ${lineNo} timestamp`)
      : milliseconds(startMsField, `Line ${lineNo} timestamp`)
    if (typeof row.text !== 'string') fail(`Line ${lineNo}: text must be a string.`)
    const text = (row.text as string).trim()
    if (start <= previous) {
      fail(
        `Line ${lineNo} ("${snippet(text)}"): start timestamp ${formatLyricsTimestampMS(start)} (${start} ms) must be strictly greater than the previous line's start ${formatLyricsTimestampMS(previous)} (${previous} ms).`,
      )
    }
    previous = start
    if (bounded && start >= durationMS!) {
      fail(
        `Line ${lineNo} ("${snippet(text)}"): start timestamp ${formatLyricsTimestampMS(start)} (${start} ms) falls at or beyond the detected track duration ${formatLyricsTimestampMS(durationMS!)} (${durationMS} ms).`,
      )
    }
    if (characters(text) > MAX_LINE_CHARACTERS) {
      fail(`Line ${lineNo}: text exceeds 1000 characters.`)
    }
    const endMsField = row.end_ms ?? row.endMs
    const end = usesSeconds
      ? row.end === undefined
        ? undefined
        : secondsToMS(row.end, `Line ${lineNo} end`)
      : endMsField === undefined || endMsField === 0
        ? undefined
        : milliseconds(endMsField, `Line ${lineNo} end`)

    if (end !== undefined && (end <= start || (bounded && end > durationMS!))) {
      fail(
        formatCueInvalidEndMessage({
          lineNumber: lineNo,
          text,
          startMS: start,
          endMS: end,
          trackDurationMS: durationMS,
        }).message,
      )
    }
    const words = validateWordsStrict(row.words, start, end, text, lineNo)
    return {
      time_ms: start,
      text,
      ...(end === undefined ? {} : { end_ms: end }),
      ...(words.length ? { words } : {}),
    }
  })

  for (let i = 0; i < parsed.length - 1; i++) {
    const current = parsed[i]!
    const next = parsed[i + 1]!
    if ((current.end_ms ?? 0) > next.time_ms) {
      fail(
        `Line ${i + 1} ("${snippet(current.text)}"): end ${formatLyricsTimestampMS(current.end_ms!)} overlaps Line ${i + 2} ("${snippet(next.text)}") starting at ${formatLyricsTimestampMS(next.time_ms)}.`,
      )
    }
  }

  // Existing backend rejects blank lines. Use their timestamps to end the
  // preceding vocal line, preserving instrumental gaps without fake text.
  const synced_lines: SaveTrackLyricsInput['synced_lines'] = []
  for (const row of parsed) {
    if (!row.text) {
      const last = synced_lines.at(-1)
      if (last && last.end_ms === undefined) last.end_ms = row.time_ms
    } else {
      synced_lines.push({ ...row })
    }
  }
  if (!synced_lines.length) fail('The lyrics file contains no sung lines.')
  const last = synced_lines.at(-1)!
  if (bounded && last.end_ms === undefined) last.end_ms = durationMS
  const plain_lyrics = synced_lines.map((row) => row.text).join('\n')
  if (characters(plain_lyrics) > MAX_PLAIN_CHARACTERS) fail('Lyrics exceed 100000 characters.')
  return { lyrics_type: 'SYNCED', language_code: language, plain_lyrics, synced_lines }
}

function parseJSONIntoCues(source: string): {
  lyricsType: 'PLAIN' | 'SYNCED'
  languageCode: string
  plainLyrics: string
  cues: RawParsedCue[]
  parseErrors: Array<{ sourceLine?: number; message: string }>
} {
  let rawParsed: unknown
  try {
    rawParsed = JSON.parse(source.replace(/^\uFEFF/, ''))
  } catch (err) {
    return {
      lyricsType: 'SYNCED',
      languageCode: 'und',
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'parse error'}.` }],
    }
  }

  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      lyricsType: 'SYNCED',
      languageCode: 'und',
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: 'Lyrics JSON must be an object.' }],
    }
  }

  const data = rawParsed as Record<string, unknown>
  let languageCode = 'und'
  try {
    languageCode = extractJsonLanguage(data)
  } catch (err) {
    return {
      lyricsType: 'SYNCED',
      languageCode: 'und',
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: err instanceof Error ? err.message : 'Invalid language code.' }],
    }
  }

  if (data.lyrics_type === 'PLAIN') {
    const plain = typeof data.plain_lyrics === 'string' ? data.plain_lyrics.trim() : ''
    if (!plain) {
      return {
        lyricsType: 'PLAIN',
        languageCode,
        plainLyrics: '',
        cues: [],
        parseErrors: [{ message: 'PLAIN lyrics JSON must include non-empty plain_lyrics.' }],
      }
    }
    return {
      lyricsType: 'PLAIN',
      languageCode,
      plainLyrics: plain,
      cues: [],
      parseErrors: [],
    }
  }

  if (data.sync_type !== undefined && !['line', 'word'].includes(String(data.sync_type))) {
    return {
      lyricsType: 'SYNCED',
      languageCode,
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: `Unsupported synchronization type "${String(data.sync_type)}".` }],
    }
  }
  if (data.lyrics_type !== undefined && data.lyrics_type !== 'SYNCED') {
    return {
      lyricsType: 'SYNCED',
      languageCode,
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: `Unsupported lyrics_type "${String(data.lyrics_type)}".` }],
    }
  }
  if (data.lines !== undefined && data.synced_lines !== undefined) {
    return {
      lyricsType: 'SYNCED',
      languageCode,
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: 'Provide lines or synced_lines, not both.' }],
    }
  }

  let rows: unknown
  try {
    rows = attachImportedWords(data, data.lines ?? data.synced_lines)
  } catch (err) {
    return {
      lyricsType: 'SYNCED',
      languageCode,
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: err instanceof Error ? err.message : 'Invalid word mapping in JSON.' }],
    }
  }

  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_SYNCED_LINES) {
    return {
      lyricsType: 'SYNCED',
      languageCode,
      plainLyrics: '',
      cues: [],
      parseErrors: [{ message: 'Provide between 1 and 5000 lyric lines.' }],
    }
  }

  const cues: RawParsedCue[] = []
  const parseErrors: Array<{ sourceLine?: number; message: string }> = []

  rows.forEach((rawValue, index) => {
    const lineNo = index + 1
    if (!rawValue || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
      parseErrors.push({ sourceLine: lineNo, message: `Line ${lineNo}: cue entry must be an object.` })
      cues.push({
        sourceLine: lineNo,
        startMS: null,
        endMS: null,
        hasExplicitEnd: false,
        text: '',
        parseError: 'Cue entry must be an object.',
      })
      return
    }
    const row = rawValue as Record<string, unknown>
    const startMsField = row.start_ms ?? row.time_ms ?? row.timeMs ?? row.startMs
    const endMsField = row.end_ms ?? row.endMs
    const usesSeconds = startMsField === undefined && row.start !== undefined
    const text = typeof row.text === 'string' ? row.text.trim() : ''
    let cueErr = ''

    if (row.start_ms !== undefined && row.time_ms !== undefined && row.start_ms !== row.time_ms) {
      cueErr = 'Conflicting start_ms and time_ms timestamps.'
    } else if (startMsField !== undefined && row.start !== undefined) {
      cueErr = 'Use either seconds (start) or milliseconds (start_ms/time_ms), not both.'
    } else if (usesSeconds && endMsField !== undefined) {
      cueErr = 'Use end (seconds) with start (seconds).'
    } else if (!usesSeconds && row.end !== undefined) {
      cueErr = 'Use end_ms with millisecond timestamps.'
    } else if (typeof row.text !== 'string') {
      cueErr = 'Text must be a string.'
    }

    let startMS: number | null = null
    let endMS: number | null = null
    if (!cueErr) {
      if (usesSeconds) {
        if (typeof row.start === 'number' && Number.isFinite(row.start) && row.start >= 0) {
          startMS = Math.round(row.start * 1000)
        } else {
          cueErr = 'Start timestamp must be a nonnegative number in seconds.'
        }
        if (row.end !== undefined) {
          if (typeof row.end === 'number' && Number.isFinite(row.end) && row.end >= 0) {
            endMS = Math.round(row.end * 1000)
          } else {
            cueErr = 'End timestamp must be a nonnegative number in seconds.'
          }
        }
      } else {
        if (typeof startMsField === 'number' && Number.isSafeInteger(startMsField) && startMsField >= 0) {
          startMS = startMsField
        } else {
          cueErr = 'Start timestamp must be a nonnegative integer in milliseconds.'
        }
        if (endMsField !== undefined && endMsField !== 0) {
          if (typeof endMsField === 'number' && Number.isSafeInteger(endMsField) && endMsField >= 0) {
            endMS = endMsField
          } else {
            cueErr = 'End timestamp must be a nonnegative integer in milliseconds.'
          }
        }
      }
    }

    let words: RawCueWord[] | undefined
    if (!cueErr && row.words !== undefined) {
      if (!Array.isArray(row.words)) {
        cueErr = 'Words must be an array.'
      } else {
        words = []
        for (const wRaw of row.words) {
          if (!wRaw || typeof wRaw !== 'object' || Array.isArray(wRaw)) {
            cueErr = 'Each word entry must be an object.'
            break
          }
          const wObj = wRaw as Record<string, unknown>
          const wText = typeof wObj.text === 'string' ? wObj.text.trim() : ''
          const wStart =
            typeof wObj.start_ms === 'number'
              ? wObj.start_ms
              : typeof wObj.startMs === 'number'
                ? wObj.startMs
                : typeof wObj.start === 'number'
                  ? Math.round(wObj.start * 1000)
                  : NaN
          const wEnd =
            typeof wObj.end_ms === 'number'
              ? wObj.end_ms
              : typeof wObj.endMs === 'number'
                ? wObj.endMs
                : typeof wObj.end === 'number'
                  ? Math.round(wObj.end * 1000)
                  : NaN
          if (!Number.isSafeInteger(wStart) || wStart < 0 || !Number.isSafeInteger(wEnd) || wEnd < 0 || !wText) {
            cueErr = `Invalid word timing or text on "${wText || '(empty)'}".`
            break
          }
          words.push({ startMS: wStart, endMS: wEnd, text: wText })
        }
      }
    }

    if (cueErr) {
      parseErrors.push({ sourceLine: lineNo, message: `Line ${lineNo}: ${cueErr}` })
    }

    cues.push({
      sourceLine: lineNo,
      startMS,
      endMS,
      hasExplicitEnd: endMS !== null,
      text,
      ...(words ? { words } : {}),
      ...(cueErr ? { parseError: cueErr } : {}),
    })
  })

  return { lyricsType: 'SYNCED', languageCode, plainLyrics: '', cues, parseErrors }
}

function collapseBlankInstrumentalMarkers(rawCues: RawParsedCue[]): ImportedCue[] {
  const result: ImportedCue[] = []
  for (let i = 0; i < rawCues.length; i++) {
    const raw = rawCues[i]!
    // Blank vocal cue with a valid start timestamp acts as an instrumental gap marker ending the previous vocal cue.
    if (!raw.text.trim() && !raw.parseError && raw.startMS !== null && result.length > 0) {
      const prev = result.at(-1)!
      if (prev.endMS === null && prev.startMS !== null && raw.startMS > prev.startMS) {
        prev.endMS = raw.startMS
        prev.hasExplicitEnd = true
      }
      continue
    }
    result.push({
      id: `cue-${i + 1}`,
      sourceLine: raw.sourceLine,
      startMS: raw.startMS,
      endMS: raw.endMS,
      hasExplicitEnd: raw.hasExplicitEnd,
      text: raw.text.trim(),
      ...(raw.words
        ? {
            lastWordHasExplicitEnd: raw.words.at(-1)?.endMS !== null,
            words: normalizeWordsForLine(
              raw.words,
              raw.startMS ?? 0,
              raw.endMS,
              null,
              undefined,
            ),
          }
        : {}),
      rawStart: raw.rawStart,
      rawEnd: raw.rawEnd,
      parseError: raw.parseError,
    })
  }
  return result
}

function inferOpenEndedCues(cues: ImportedCue[], durationMS?: number): ImportedCue[] {
  const bounded = durationMS !== undefined && Number.isFinite(durationMS) && durationMS > 0
  return cues.map((cue, index) => {
    const next = cues[index + 1]
    let nextStart = next?.startMS ?? null
    if (cue.startMS !== null && nextStart !== null && nextStart <= cue.startMS) {
      nextStart = null
    }

    let endMS = cue.endMS
    if (!cue.hasExplicitEnd && cue.startMS !== null) {
      if (nextStart !== null && nextStart > cue.startMS) {
        endMS = nextStart
      } else if (index === cues.length - 1 && bounded && durationMS! > cue.startMS) {
        endMS = durationMS!
      } else {
        endMS = null
      }
    }

    let words = cue.words
    if (words && words.length > 0 && cue.startMS !== null) {
      const targetLastEnd = endMS ?? nextStart ?? (bounded && durationMS! > cue.startMS ? durationMS! : null)
      words = words.map((w, wIdx) => {
        if (wIdx < words!.length - 1) {
          const nextWord = words![wIdx + 1]!
          return {
            ...w,
            end_ms: w.end_ms >= w.start_ms ? w.end_ms : Math.max(w.start_ms, nextWord.start_ms),
          }
        }
        if (!cue.lastWordHasExplicitEnd && targetLastEnd !== null && targetLastEnd >= w.start_ms) {
          return {
            ...w,
            end_ms: targetLastEnd,
          }
        }
        const safeLastEnd =
          targetLastEnd !== null && targetLastEnd >= w.start_ms
            ? Math.min(w.end_ms, targetLastEnd)
            : w.end_ms
        return {
          ...w,
          end_ms: safeLastEnd >= w.start_ms ? safeLastEnd : w.start_ms,
        }
      })
    }

    return {
      ...cue,
      endMS,
      ...(words ? { words } : {}),
    }
  })
}

export function evaluateImportedCues(params: {
  format: LyricsImportFormat
  formatLabel?: string
  languageCode: string
  cues: ImportedCue[]
  durationMS?: number
  extraParseErrors?: Array<{ sourceLine?: number; message: string }>
}): LyricsImportAnalysis {
  const {
    format,
    formatLabel = FORMAT_LABELS[format],
    languageCode,
    durationMS,
    extraParseErrors = [],
  } = params

  const normalizedLang = normalizeLanguageCode(languageCode) ?? 'und'
  const bounded = durationMS !== undefined && Number.isFinite(durationMS) && durationMS > 0
  const cues = inferOpenEndedCues(params.cues, durationMS)
  const issues: ImportTimingIssue[] = []

  for (const err of extraParseErrors) {
    issues.push({
      cueIndex: null,
      cueID: null,
      code: 'UNSUPPORTED_TIMING',
      message: err.message,
      trackDurationMS: durationMS,
    })
  }

  if (cues.length === 0 && issues.length === 0) {
    issues.push({
      cueIndex: null,
      cueID: null,
      code: 'EMPTY_TEXT',
      message: 'The lyrics file contains no sung lines.',
      trackDurationMS: durationMS,
    })
  }

  if (cues.length > MAX_SYNCED_LINES) {
    issues.push({
      cueIndex: null,
      cueID: null,
      code: 'UNSUPPORTED_TIMING',
      message: `Too many lyric lines (${cues.length}; maximum ${MAX_SYNCED_LINES}).`,
      trackDurationMS: durationMS,
    })
  }

  let totalWords = 0
  let prevStart: number | null = null
  let prevEnd: number | null = null

  cues.forEach((cue, index) => {
    const lineNo = index + 1
    if (cue.parseError) {
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        code: 'UNSUPPORTED_TIMING',
        message: `Cue ${lineNo}: ${cue.parseError}`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    }

    if (!cue.text.trim()) {
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        code: 'EMPTY_TEXT',
        message: `Cue ${lineNo}: lyric text is empty.`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    } else if (characters(cue.text.trim()) > MAX_LINE_CHARACTERS) {
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        code: 'UNSUPPORTED_TIMING',
        message: `Cue ${lineNo} ("${snippet(cue.text)}"): text exceeds ${MAX_LINE_CHARACTERS} characters.`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    }

    if (cue.startMS === null || cue.startMS < 0) {
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        code: 'UNSUPPORTED_TIMING',
        message: `Cue ${lineNo} ("${snippet(cue.text)}"): missing or invalid start timestamp.`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
      return
    }

    if (prevStart !== null && cue.startMS <= prevStart) {
      const prevCue = cues[index - 1]!
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        relatedCueIndex: index - 1,
        code: 'NON_INCREASING_START',
        message: `Cue ${lineNo} ("${snippet(cue.text)}"): start ${formatLyricsTimestampMS(cue.startMS)} (${cue.startMS} ms) is not after Cue ${lineNo - 1} ("${snippet(prevCue.text)}") start ${formatLyricsTimestampMS(prevStart)} (${prevStart} ms).`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    }

    if (prevEnd !== null && prevEnd > cue.startMS) {
      const prevCue = cues[index - 1]!
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        relatedCueIndex: index - 1,
        code: 'OVERLAPPING_CUES',
        message: `Cue ${lineNo - 1} ("${snippet(prevCue.text)}") ends at ${formatLyricsTimestampMS(prevEnd)} and overlaps Cue ${lineNo} ("${snippet(cue.text)}") starting at ${formatLyricsTimestampMS(cue.startMS)}.`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    }

    if (bounded && cue.startMS >= durationMS!) {
      issues.push({
        cueIndex: index,
        cueID: cue.id,
        code: 'START_BEYOND_TRACK',
        message: `Cue ${lineNo} ("${snippet(cue.text)}"): start ${formatLyricsTimestampMS(cue.startMS)} (${cue.startMS} ms) falls at or beyond the detected track duration ${formatLyricsTimestampMS(durationMS!)} (${durationMS} ms).`,
        startMS: cue.startMS,
        endMS: cue.endMS,
        trackDurationMS: durationMS,
      })
    }

    if (cue.endMS !== null) {
      if (cue.endMS <= cue.startMS || (bounded && cue.endMS > durationMS!)) {
        const endIssue = formatCueInvalidEndMessage({
          lineNumber: lineNo,
          text: cue.text,
          startMS: cue.startMS,
          endMS: cue.endMS,
          trackDurationMS: durationMS,
        })
        issues.push({
          cueIndex: index,
          cueID: cue.id,
          code: endIssue.code,
          message: endIssue.message,
          startMS: cue.startMS,
          endMS: cue.endMS,
          trackDurationMS: durationMS,
        })
      }
    }

    if (cue.words && cue.words.length > 0) {
      totalWords += cue.words.length
      if (cue.words.length > MAX_WORDS_PER_LINE || totalWords > MAX_WORDS_TOTAL) {
        issues.push({
          cueIndex: index,
          cueID: cue.id,
          code: 'INVALID_WORD_TIMING',
          message: `Cue ${lineNo}: too many word timings.`,
          startMS: cue.startMS,
          endMS: cue.endMS,
          trackDurationMS: durationMS,
        })
      } else {
        let prevWordEnd = cue.startMS
        const nextCueStart = cues[index + 1]?.startMS ?? null
        for (let wIdx = 0; wIdx < cue.words.length; wIdx++) {
          const w = cue.words[wIdx]!
          if (w.start_ms < prevWordEnd || w.end_ms < w.start_ms) {
            issues.push({
              cueIndex: index,
              cueID: cue.id,
              code: 'INVALID_WORD_TIMING',
              message: `Cue ${lineNo} ("${snippet(cue.text)}"): word ${wIdx + 1} ("${w.text}") timing (${formatLyricsTimestampMS(w.start_ms)}–${formatLyricsTimestampMS(w.end_ms)}) is out of order.`,
              startMS: cue.startMS,
              endMS: cue.endMS,
              trackDurationMS: durationMS,
            })
            break
          }
          if (cue.endMS !== null && w.end_ms > cue.endMS) {
            issues.push({
              cueIndex: index,
              cueID: cue.id,
              code: 'INVALID_WORD_TIMING',
              message: `Cue ${lineNo} ("${snippet(cue.text)}"): word "${w.text}" ends at ${formatLyricsTimestampMS(w.end_ms)} after line end ${formatLyricsTimestampMS(cue.endMS)}.`,
              startMS: cue.startMS,
              endMS: cue.endMS,
              trackDurationMS: durationMS,
            })
            break
          }
          if (nextCueStart !== null && w.end_ms > nextCueStart) {
            issues.push({
              cueIndex: index,
              cueID: cue.id,
              code: 'INVALID_WORD_TIMING',
              message: `Cue ${lineNo} ("${snippet(cue.text)}"): word "${w.text}" ends at ${formatLyricsTimestampMS(w.end_ms)} and overlaps Cue ${lineNo + 1} starting at ${formatLyricsTimestampMS(nextCueStart)}.`,
              startMS: cue.startMS,
              endMS: cue.endMS,
              trackDurationMS: durationMS,
            })
            break
          }
          prevWordEnd = w.end_ms
        }
        const joinedWords = cue.words.map((w) => w.text.trim()).join(' ')
        const collapsedLine = cue.text.trim().replace(/\s+/g, ' ')
        if (joinedWords !== collapsedLine) {
          issues.push({
            cueIndex: index,
            cueID: cue.id,
            code: 'INVALID_WORD_TIMING',
            message: `Cue ${lineNo} ("${snippet(cue.text)}"): timed words do not match line text.`,
            startMS: cue.startMS,
            endMS: cue.endMS,
            trackDurationMS: durationMS,
          })
        }
      }
    }

    prevStart = cue.startMS
    prevEnd = cue.endMS
  })

  const plainLyrics = cues.map((cue) => cue.text.trim()).filter(Boolean).join('\n')
  if (characters(plainLyrics) > MAX_PLAIN_CHARACTERS) {
    issues.push({
      cueIndex: null,
      cueID: null,
      code: 'UNSUPPORTED_TIMING',
      message: `Lyrics exceed ${MAX_PLAIN_CHARACTERS} characters.`,
      trackDurationMS: durationMS,
    })
  }

  let payload: SaveTrackLyricsInput | null = null
  if (issues.length === 0 && cues.length > 0) {
    const synced_lines: LyricLine[] = cues.map((cue) => ({
      time_ms: cue.startMS!,
      text: cue.text.trim(),
      ...(cue.endMS !== null ? { end_ms: cue.endMS } : {}),
      ...(cue.words && cue.words.length > 0 ? { words: cue.words } : {}),
    }))
    payload = {
      lyrics_type: 'SYNCED',
      language_code: normalizedLang,
      plain_lyrics: plainLyrics,
      synced_lines,
    }
  }

  const summaryError =
    issues.length === 0
      ? ''
      : issues.length === 1
        ? issues[0]!.message
        : `${issues.length} timing issues found (first: ${issues[0]!.message})`

  return {
    format,
    formatLabel,
    lyricsType: 'SYNCED',
    languageCode: normalizedLang,
    plainLyrics,
    cues,
    issues,
    payload,
    summaryError,
    trackDurationMS: durationMS,
    hasWordTiming: cues.some((cue) => Boolean(cue.words?.length)),
  }
}

export function analyzeLyricsImport(params: {
  source: string
  filename?: string
  durationMS?: number
  languageOverride?: string
}): LyricsImportAnalysis {
  const { source, filename, durationMS, languageOverride } = params
  const normalizedSource = normalizeLineEndings(source)
  if (!normalizedSource.trim()) {
    return {
      format: 'txt',
      formatLabel: FORMAT_LABELS.txt,
      lyricsType: 'PLAIN',
      languageCode: normalizeLanguageCode(languageOverride) ?? 'und',
      plainLyrics: '',
      cues: [],
      issues: [{ cueIndex: null, cueID: null, code: 'EMPTY_TEXT', message: 'Enter or select lyrics before importing.' }],
      payload: null,
      summaryError: 'Enter or select lyrics before importing.',
      trackDurationMS: durationMS,
      hasWordTiming: false,
    }
  }

  const format = detectLyricsFormat(normalizedSource, filename)
  const formatLabel = FORMAT_LABELS[format]

  if (format === 'txt') {
    const plainLyrics = normalizedSource.trim()
    const languageCode = normalizeLanguageCode(languageOverride) ?? 'und'
    const tooLong = characters(plainLyrics) > MAX_PLAIN_CHARACTERS
    const issues: ImportTimingIssue[] = tooLong
      ? [{ cueIndex: null, cueID: null, code: 'UNSUPPORTED_TIMING', message: `Plain lyrics exceed ${MAX_PLAIN_CHARACTERS} characters.` }]
      : []
    return {
      format,
      formatLabel,
      lyricsType: 'PLAIN',
      languageCode,
      plainLyrics,
      cues: [],
      issues,
      payload: tooLong
        ? null
        : {
            lyrics_type: 'PLAIN',
            language_code: languageCode,
            plain_lyrics: plainLyrics,
            synced_lines: [],
          },
      summaryError: tooLong ? issues[0]!.message : '',
      trackDurationMS: durationMS,
      hasWordTiming: false,
    }
  }

  if (format === 'json') {
    const jsonResult = parseJSONIntoCues(normalizedSource)
    const languageCode =
      languageOverride && languageOverride.trim() && languageOverride.trim().toLowerCase() !== 'und'
        ? normalizeLanguageCode(languageOverride) ?? jsonResult.languageCode
        : jsonResult.languageCode
    if (jsonResult.lyricsType === 'PLAIN') {
      const plain = jsonResult.plainLyrics
      const issues: ImportTimingIssue[] = jsonResult.parseErrors.map((e) => ({
        cueIndex: null,
        cueID: null,
        code: 'UNSUPPORTED_TIMING',
        message: e.message,
      }))
      return {
        format,
        formatLabel,
        lyricsType: 'PLAIN',
        languageCode,
        plainLyrics: plain,
        cues: [],
        issues,
        payload:
          issues.length === 0
            ? { lyrics_type: 'PLAIN', language_code: languageCode, plain_lyrics: plain, synced_lines: [] }
            : null,
        summaryError: issues[0]?.message ?? '',
        trackDurationMS: durationMS,
        hasWordTiming: false,
      }
    }

    const cues = collapseBlankInstrumentalMarkers(jsonResult.cues)
    // Filter out parseErrors already mirrored onto individual cues via cue.parseError
    const globalErrors = jsonResult.parseErrors.filter(
      (err) => !cues.some((cue) => cue.parseError && cue.sourceLine === err.sourceLine),
    )
    return evaluateImportedCues({
      format,
      formatLabel,
      languageCode,
      cues,
      durationMS,
      extraParseErrors: globalErrors,
    })
  }

  const parsed =
    format === 'lrc' || format === 'word-lrc'
      ? parseLRCCues(normalizedSource)
      : format === 'srt'
        ? parseSRTCues(normalizedSource)
        : format === 'vtt'
          ? parseVTTCues(normalizedSource)
          : format === 'ass'
            ? parseASSCues(normalizedSource)
            : parseTTMLCues(normalizedSource)

  const languageCode =
    languageOverride && languageOverride.trim() && languageOverride.trim().toLowerCase() !== 'und'
      ? normalizeLanguageCode(languageOverride) ?? parsed.languageCode
      : parsed.languageCode

  const cues = collapseBlankInstrumentalMarkers(parsed.cues)
  const globalErrors = parsed.parseErrors.filter(
    (err) => !cues.some((cue) => cue.parseError && cue.sourceLine === err.sourceLine),
  )

  return evaluateImportedCues({
    format,
    formatLabel,
    languageCode,
    cues,
    durationMS,
    extraParseErrors: globalErrors,
  })
}

export function updateImportedCue(
  analysis: LyricsImportAnalysis,
  cueIndex: number,
  patch: { startMS?: number | null; endMS?: number | null; text?: string; hasExplicitEnd?: boolean },
): LyricsImportAnalysis {
  const nextCues = analysis.cues.map((cue, idx) => {
    if (idx !== cueIndex) return cue
    const nextStart = patch.startMS !== undefined ? patch.startMS : cue.startMS
    const nextEnd = patch.endMS !== undefined ? patch.endMS : cue.endMS
    const nextText = patch.text !== undefined ? patch.text : cue.text
    const nextExplicitEnd = patch.hasExplicitEnd !== undefined ? patch.hasExplicitEnd : nextEnd !== null

    let nextWords = cue.words
    if (nextWords && nextWords.length > 0) {
      if (patch.text !== undefined && patch.text.trim().replace(/\s+/g, ' ') !== cue.text.trim().replace(/\s+/g, ' ')) {
        // Text was manually edited, so stale word timestamps no longer align to words.
        nextWords = undefined
      } else if (nextStart !== null) {
        const delta = cue.startMS !== null ? nextStart - cue.startMS : 0
        nextWords = nextWords.map((w, wIdx) => {
          const shiftedStart = Math.max(nextStart, w.start_ms + delta)
          let shiftedEnd = Math.max(shiftedStart, w.end_ms + delta)
          if (nextEnd !== null && nextEnd > nextStart) {
            shiftedEnd = Math.min(shiftedEnd, nextEnd)
          }
          return {
            ...w,
            start_ms: wIdx === 0 ? Math.max(nextStart, shiftedStart) : shiftedStart,
            end_ms: Math.max(shiftedStart, shiftedEnd),
          }
        })
      }
    }

    return {
      ...cue,
      startMS: nextStart,
      endMS: nextEnd,
      hasExplicitEnd: nextExplicitEnd,
      text: nextText,
      words: nextWords,
      parseError: nextStart !== null ? undefined : cue.parseError,
    }
  })

  return evaluateImportedCues({
    format: analysis.format,
    formatLabel: analysis.formatLabel,
    languageCode: analysis.languageCode,
    cues: nextCues,
    durationMS: analysis.trackDurationMS,
  })
}

export function removeImportedCue(analysis: LyricsImportAnalysis, cueIndex: number): LyricsImportAnalysis {
  const nextCues = analysis.cues.filter((_, idx) => idx !== cueIndex)
  return evaluateImportedCues({
    format: analysis.format,
    formatLabel: analysis.formatLabel,
    languageCode: analysis.languageCode,
    cues: nextCues,
    durationMS: analysis.trackDurationMS,
  })
}

export function autoResolveCueTimings(analysis: LyricsImportAnalysis): LyricsImportAnalysis {
  const durationMS = analysis.trackDurationMS
  const bounded = durationMS !== undefined && Number.isFinite(durationMS) && durationMS > 0
  const cues = analysis.cues.map((cue) => ({ ...cue }))

  // Drop cues with completely empty text or unrecoverable missing start time
  const valid = cues.filter((cue) => cue.text.trim() !== '' && cue.startMS !== null)
  valid.sort((a, b) => a.startMS! - b.startMS!)

  // Ensure strictly increasing starts and clamp within track duration
  for (let i = 0; i < valid.length; i++) {
    const cue = valid[i]!
    const prev = valid[i - 1]
    if (prev && cue.startMS! <= prev.startMS!) {
      cue.startMS = prev.startMS! + 250
    }
    if (bounded && cue.startMS! >= durationMS!) {
      if (durationMS! > 500 && (!prev || prev.startMS! < durationMS! - 250)) {
        cue.startMS = Math.max((prev?.startMS ?? -250) + 250, durationMS! - 250)
      }
    }
  }

  // Trim ends so they stay within [start + 1, next.start] and track duration
  for (let i = 0; i < valid.length; i++) {
    const cue = valid[i]!
    const next = valid[i + 1]
    if (cue.endMS !== null) {
      if (bounded && cue.endMS > durationMS!) {
        cue.endMS = durationMS!
      }
      if (next && cue.endMS > next.startMS!) {
        cue.endMS = next.startMS!
      }
      if (cue.endMS <= cue.startMS!) {
        cue.endMS = next && next.startMS! > cue.startMS! ? next.startMS! : null
        if (cue.endMS === null) cue.hasExplicitEnd = false
      }
    }
    if (cue.words && cue.words.length > 0) {
      const cap = cue.endMS ?? next?.startMS ?? (bounded ? durationMS! : null)
      let prevW = cue.startMS!
      cue.words = cue.words.map((w) => {
        const s = Math.max(prevW, w.start_ms)
        let e = Math.max(s, w.end_ms)
        if (cap !== null) {
          e = Math.min(e, cap)
        }
        const safeS = Math.min(s, e)
        prevW = e
        return { ...w, start_ms: safeS, end_ms: e }
      })
    }
    cue.parseError = undefined
  }

  return evaluateImportedCues({
    format: analysis.format,
    formatLabel: analysis.formatLabel,
    languageCode: analysis.languageCode,
    cues: valid,
    durationMS,
  })
}

export async function readLyricsFile(file: File, durationMS?: number): Promise<SaveTrackLyricsInput> {
  const lower = file.name.toLowerCase()
  const supported = SUPPORTED_LYRICS_EXTENSIONS.some((ext) => lower.endsWith(ext))
  if (!supported) {
    fail(
      `Unsupported file "${file.name}". Choose a ${SUPPORTED_LYRICS_EXTENSIONS.join(', ')} lyrics file.`,
    )
  }
  // Leave space inside the existing API's 1 MiB request limit.
  if (file.size > 750 * 1024) fail('Lyrics file must be smaller than 750 KB.')

  const text = await file.text()
  const format = detectLyricsFormat(text, file.name)
  if (format === 'json') {
    const payload = parseLyricsJSON(text, durationMS)
    if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 950 * 1024) {
      fail('Converted lyrics are too large.')
    }
    return payload
  }

  const analysis = analyzeLyricsImport({ source: text, filename: file.name, durationMS })
  if (analysis.issues.length > 0 || !analysis.payload) {
    fail(analysis.summaryError || 'Lyrics timing validation failed.')
  }
  if (new TextEncoder().encode(JSON.stringify(analysis.payload)).byteLength > 950 * 1024) {
    fail('Converted lyrics are too large.')
  }
  return analysis.payload!
}

export function getAudioDurationMS(source: File | string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio')
    const url = typeof source === 'string' ? source : URL.createObjectURL(source)
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => {
      clearTimeout(timer)
      audio.onloadedmetadata = null
      audio.onerror = null
      audio.removeAttribute('src')
      audio.load()
      if (typeof source !== 'string') URL.revokeObjectURL(url)
    }
    audio.onloadedmetadata = () => {
      const duration = Math.round(audio.duration * 1000)
      cleanup()
      if (Number.isSafeInteger(duration) && duration > 0) resolve(duration)
      else reject(new Error('Unable to determine the audio duration.'))
    }
    audio.onerror = () => {
      cleanup()
      reject(new Error('Unable to read the audio duration.'))
    }
    timer = setTimeout(() => {
      cleanup()
      reject(new Error('Audio metadata timed out. Try again.'))
    }, 20000)
    audio.preload = 'metadata'
    audio.src = url
  })
}
