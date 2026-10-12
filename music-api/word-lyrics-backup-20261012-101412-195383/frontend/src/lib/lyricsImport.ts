import type { SaveTrackLyricsInput } from './api'

const fail = (message: string): never => { throw new Error(message) }
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('Lyrics must be a JSON object.')
  return value as Record<string, unknown>
}
const milliseconds = (value: unknown, label: string): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return fail(`${label} must be a nonnegative integer in milliseconds.`)
  return value
}
const characters = (text: string) => Array.from(text).length

export function parseLyricsJSON(source: string, durationMS?: number): SaveTrackLyricsInput {
  const data = object(JSON.parse(source.replace(/^\uFEFF/, '')))
  if (data.sync_type !== undefined && data.sync_type !== 'line') fail('This importer supports line synchronization only.')
  if (data.lyrics_type !== undefined && data.lyrics_type !== 'SYNCED') fail('Upload synchronized lyrics JSON.')
  if (data.lines !== undefined && data.synced_lines !== undefined) fail('Provide lines or synced_lines, not both.')
  const rows = data.lines ?? data.synced_lines
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 5000) return fail('Provide between 1 and 5000 lyric lines.')
  const rawLanguage = data.language ?? data.language_code ?? 'und'
  const languageNames: Record<string, string> = {
    english: 'en', french: 'fr', spanish: 'es', portuguese: 'pt',
    german: 'de', italian: 'it', arabic: 'ar', chinese: 'zh',
    japanese: 'ja', korean: 'ko', hindi: 'hi', yoruba: 'yo',
    igbo: 'ig', hausa: 'ha', swahili: 'sw', undetermined: 'und',
  }
  const language = typeof rawLanguage === 'string'
    ? languageNames[rawLanguage.trim().toLowerCase()] ?? rawLanguage.trim()
    : rawLanguage
  if (typeof language !== 'string' || language.length > 35 || !/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(language)) fail('Invalid lyrics language code.')
  const bounded = durationMS !== undefined && Number.isFinite(durationMS) && durationMS > 0
  let previous = -1
  const parsed = rows.map((value, index) => {
    const row = object(value)
    if (row.words !== undefined) fail(`Line ${index + 1}: word timing is not supported by this player yet.`)
    if (row.start_ms !== undefined && row.time_ms !== undefined && row.start_ms !== row.time_ms) fail(`Line ${index + 1}: conflicting timestamps.`)
    const secondsToMS = (value: unknown, label: string) => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fail(`${label} must be a nonnegative number in seconds.`)
      return milliseconds(Math.round(value * 1000), label)
    }
    const usesSeconds = row.start_ms === undefined && row.time_ms === undefined && row.start !== undefined
    if ((row.start_ms !== undefined || row.time_ms !== undefined) && row.start !== undefined) fail(`Line ${index + 1}: use either seconds or milliseconds, not both.`)
    if (usesSeconds && row.end_ms !== undefined) fail(`Line ${index + 1}: use end with start (seconds).`)
    if (!usesSeconds && row.end !== undefined) fail(`Line ${index + 1}: use end_ms with millisecond timestamps.`)
    const start = usesSeconds
      ? secondsToMS(row.start, `Line ${index + 1} timestamp`)
      : milliseconds(row.start_ms ?? row.time_ms, `Line ${index + 1} timestamp`)
    if (start <= previous) fail(`Line ${index + 1}: timestamps must be strictly increasing.`)
    previous = start
    if (bounded && start >= durationMS!) fail(`Line ${index + 1}: timestamp falls outside the audio.`)
    if (typeof row.text !== 'string') fail(`Line ${index + 1}: text must be a string.`)
    const text = (row.text as string).trim()
    if (characters(text) > 1000) fail(`Line ${index + 1}: text exceeds 1000 characters.`)
    const end = usesSeconds
      ? row.end === undefined ? undefined : secondsToMS(row.end, `Line ${index + 1} end`)
      : row.end_ms === undefined || row.end_ms === 0 ? undefined : milliseconds(row.end_ms, `Line ${index + 1} end`)
    if (end !== undefined && (end <= start || (bounded && end > durationMS!))) fail(`Line ${index + 1}: invalid end timestamp.`)
    return { time_ms: start, text, ...(end === undefined ? {} : { end_ms: end }) }
  })
  for (let i = 0; i < parsed.length - 1; i++) {
    if ((parsed[i]!.end_ms ?? 0) > parsed[i + 1]!.time_ms) fail(`Line ${i + 1}: timing overlaps the following line.`)
  }
  // Existing backend rejects blank lines. Use their timestamps to end the
  // preceding vocal line, preserving instrumental gaps without fake text.
  const synced_lines: SaveTrackLyricsInput['synced_lines'] = []
  for (const row of parsed) {
    if (!row.text) {
      const last = synced_lines.at(-1)
      if (last && last.end_ms === undefined) last.end_ms = row.time_ms
    } else synced_lines.push({ ...row })
  }
  if (!synced_lines.length) fail('The lyrics file contains no sung lines.')
  const last = synced_lines.at(-1)!
  if (bounded && last.end_ms === undefined) last.end_ms = durationMS
  const plain_lyrics = synced_lines.map(row => row.text).join('\n')
  if (characters(plain_lyrics) > 100000) fail('Lyrics exceed 100000 characters.')
  return { lyrics_type: 'SYNCED', language_code: language as string, plain_lyrics, synced_lines }
}

export async function readLyricsFile(file: File, durationMS?: number) {
  if (!/\.json$/i.test(file.name)) fail('Choose a .json lyrics file.')
  // Leave space inside the existing API's 1 MiB request limit.
  if (file.size > 750 * 1024) fail('Lyrics JSON must be smaller than 750 KB.')
  const payload = parseLyricsJSON(await file.text(), durationMS)
  if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 950 * 1024) fail('Converted lyrics are too large.')
  return payload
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
    audio.onerror = () => { cleanup(); reject(new Error('Unable to read the audio duration.')) }
    timer = setTimeout(() => { cleanup(); reject(new Error('Audio metadata timed out. Try again.')) }, 20000)
    audio.preload = 'metadata'
    audio.src = url
  })
}
