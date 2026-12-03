import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import type { LyricLine } from '../src/types/lyrics.ts'
import {
  analyzeLyricsImport,
  autoResolveCueTimings,
  parseLyricsJSON,
  readLyricsFile,
  removeImportedCue,
  updateImportedCue,
} from '../src/lib/lyricsImport.ts'

// Mirror backend services/lyrics.go validateLyricWords + UpsertLyrics checks
// so tests verify every imported payload will be accepted by PUT /api/v1/music/{id}/lyrics.
function assertMatchesSalemXBackend(payload: ReturnType<typeof parseLyricsJSON>) {
  assert.ok(['PLAIN', 'SYNCED', 'INSTRUMENTAL'].includes(payload.lyrics_type))
  assert.match(payload.language_code, /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/)
  if (payload.lyrics_type === 'PLAIN') {
    assert.ok(payload.plain_lyrics.trim().length > 0)
    assert.equal(payload.synced_lines.length, 0)
    return
  }

  assert.ok(payload.synced_lines.length > 0)
  let prevTime = -1
  let prevEnd = 0
  let totalWords = 0
  payload.synced_lines.forEach((line: LyricLine, idx: number) => {
    const text = line.text.trim()
    assert.ok(text.length > 0, `line ${idx + 1} text must not be empty`)
    assert.ok(line.time_ms >= 0)
    assert.ok(line.time_ms > prevTime, `line ${idx + 1} time_ms must strictly increase`)
    if (line.end_ms !== undefined && line.end_ms !== 0) {
      assert.ok(line.end_ms > line.time_ms, `line ${idx + 1} end_ms must exceed time_ms`)
      assert.ok(prevEnd <= line.time_ms, `line ${idx + 1} overlaps previous line`)
      prevEnd = line.end_ms
    } else {
      assert.ok(prevEnd <= line.time_ms, `line ${idx + 1} overlaps previous line`)
      prevEnd = 0
    }
    prevTime = line.time_ms

    if (line.words && line.words.length > 0) {
      totalWords += line.words.length
      assert.ok(totalWords <= 30000)
      assert.ok(line.words.length <= 1000)
      let prevWordEnd = line.time_ms
      for (const word of line.words) {
        assert.ok(word.start_ms >= prevWordEnd, `word "${word.text}" start < previous end`)
        assert.ok(word.end_ms >= word.start_ms, `word "${word.text}" end < start`)
        if (line.end_ms !== undefined && line.end_ms !== 0) {
          assert.ok(word.end_ms <= line.end_ms, `word "${word.text}" end > line.end_ms`)
        }
        if (idx + 1 < payload.synced_lines.length) {
          assert.ok(
            word.end_ms <= payload.synced_lines[idx + 1]!.time_ms,
            `word "${word.text}" end > next line start`,
          )
        }
        prevWordEnd = word.end_ms
      }
      assert.equal(
        line.words.map((w) => w.text).join(' '),
        text.replace(/\s+/g, ' '),
      )
    }
  })
}

// Mirror web LyricsPanel + Android NowPlayingLyrics active line & word timing checks.
function activeCueAt(lines: LyricLine[], timeMS: number): number {
  let active = -1
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.time_ms <= timeMS) active = i
    else break
  }
  if (active >= 0 && (lines[active]!.end_ms ?? 0) > 0 && timeMS >= lines[active]!.end_ms!) {
    return -1
  }
  return active
}

test('imports existing Salem-X JSON formats (milliseconds, seconds, flattened words, instrumental blank marker)', () => {
  const legacyJSON = JSON.stringify({
    lyrics_type: 'SYNCED',
    language: 'English',
    lines: [
      { start_ms: 1200, text: 'First line' },
      { start_ms: 4800, text: '' },
      { start_ms: 12000, end_ms: 16500, text: 'After instrumental break' },
    ],
  })
  const parsedLegacy = parseLyricsJSON(legacyJSON, 25000)
  assertMatchesSalemXBackend(parsedLegacy)
  assert.equal(parsedLegacy.language_code, 'en')
  assert.equal(parsedLegacy.synced_lines.length, 2)
  assert.equal(parsedLegacy.synced_lines[0]!.end_ms, 4800)
  assert.equal(activeCueAt(parsedLegacy.synced_lines, 7500), -1)

  const lrcSongsWordJSON = JSON.stringify({
    sync_type: 'word',
    language: 'en',
    lines: [
      { start: 1.5, end: 4.2, text: 'Grace holds me' },
      { start: 5.0, end: 7.4, text: 'Through the night' },
    ],
    words: [
      { start: 1.5, end: 2.3, text: 'Grace' },
      { start: 2.3, end: 3.1, text: 'holds' },
      { start: 3.1, end: 4.2, text: 'me' },
      { start: 5.0, end: 5.8, text: 'Through' },
      { start: 5.8, end: 6.4, text: 'the' },
      { start: 6.4, end: 7.4, text: 'night' },
    ],
  })
  const parsedWordJSON = parseLyricsJSON(lrcSongsWordJSON, 12000)
  assertMatchesSalemXBackend(parsedWordJSON)
  assert.equal(parsedWordJSON.synced_lines[0]!.words?.length, 3)
  assert.equal(parsedWordJSON.synced_lines[0]!.words?.[1]!.start_ms, 2300)

  // LRCSongs lrc-to-json camelCase format
  const lrcToJsonSample = JSON.stringify({
    metadata: { ti: 'Morning', ar: 'Salem Choir', la: 'en' },
    lines: [
      { timeMs: 2500, timestamp: '[00:02.50]', text: 'Sunrise over the hills' },
      { timeMs: 7200, timestamp: '[00:07.20]', text: 'Every heart awakes' },
    ],
  })
  const analysis = analyzeLyricsImport({
    source: lrcToJsonSample,
    filename: 'morning.json',
    durationMS: 18000,
  })
  assert.equal(analysis.issues.length, 0)
  assert.ok(analysis.payload)
  assertMatchesSalemXBackend(analysis.payload!)
  assert.equal(analysis.payload!.language_code, 'en')
  assert.equal(analysis.payload!.synced_lines[0]!.end_ms, 7200)
  assert.equal(analysis.payload!.synced_lines[1]!.end_ms, 18000)
})

test('reports both causes of JSON invalid-end error with failing line, start, end, and track duration', () => {
  // Cause 1: end <= start (before start and equal to start)
  const endBeforeStart = JSON.stringify({
    lines: [
      { start_ms: 1000, end_ms: 3000, text: 'Opening bar' },
      { start_ms: 8500, end_ms: 6000, text: 'Broken reversed line' },
    ],
  })
  assert.throws(
    () => parseLyricsJSON(endBeforeStart, 30000),
    (err: unknown) => {
      if (!(err instanceof Error)) return false
      assert.match(err.message, /Line 2/i)
      assert.match(err.message, /Broken reversed line/)
      assert.match(err.message, /00:08\.500/)
      assert.match(err.message, /00:06\.000/)
      assert.match(err.message, /before start/i)
      return true
    },
  )

  const endEqualStart = JSON.stringify({
    lines: [{ start_ms: 5000, end_ms: 5000, text: 'Zero length line' }],
  })
  assert.throws(
    () => parseLyricsJSON(endEqualStart, 30000),
    (err: unknown) => {
      if (!(err instanceof Error)) return false
      assert.match(err.message, /Line 1/i)
      assert.match(err.message, /00:05\.000/)
      assert.match(err.message, /equal to start/i)
      return true
    },
  )

  // Cause 2: end > track duration
  const endBeyondTrack = JSON.stringify({
    lines: [
      { start_ms: 1000, end_ms: 4000, text: 'First line' },
      { start_ms: 12000, end_ms: 25000, text: 'Runs past song end' },
    ],
  })
  assert.throws(
    () => parseLyricsJSON(endBeyondTrack, 20000),
    (err: unknown) => {
      if (!(err instanceof Error)) return false
      assert.match(err.message, /Line 2/i)
      assert.match(err.message, /Runs past song end/)
      assert.match(err.message, /00:12\.000/)
      assert.match(err.message, /00:25\.000/)
      assert.match(err.message, /00:20\.000/)
      assert.match(err.message, /beyond the detected track duration/i)
      return true
    },
  )
})

test('imports LRCSongs LRC export with instrumental blank gap and track duration fallback', () => {
  const lrcSample = [
    '[ti:Marley Sample]',
    '[ar:Max McNown]',
    '[la:en]',
    '[00:15.72]Well, my car and I broke down',
    '[00:22.00]And she changed her mind',
    '[00:27.50]',
    '[01:20.46]Looks like I lost another day',
  ].join('\n')

  const result = analyzeLyricsImport({
    source: lrcSample,
    filename: 'marley.lrc',
    durationMS: 105_000,
  })
  assert.equal(result.format, 'lrc')
  assert.equal(result.issues.length, 0)
  assert.ok(result.payload)
  assertMatchesSalemXBackend(result.payload!)
  assert.equal(result.payload!.language_code, 'en')
  assert.equal(result.payload!.synced_lines.length, 3)
  assert.equal(result.payload!.synced_lines[0]!.end_ms, 22_000)
  // Blank marker [00:27.50] ends line 2 and leaves 27.5s..80.46s instrumental gap
  assert.equal(result.payload!.synced_lines[1]!.end_ms, 27_500)
  assert.equal(activeCueAt(result.payload!.synced_lines, 50_000), -1)
  // Final open-ended line ends at track duration
  assert.equal(result.payload!.synced_lines[2]!.end_ms, 105_000)
})

test('imports LRCSongs Word LRC export preserving supplied word timings and Now Playing behavior', () => {
  const wordLrcSample = [
    '[ti:Word Sync Song]',
    '[ar:Salem Artist]',
    '[00:05.00]<00:05.00>We <00:05.45>walk <00:06.10>by <00:06.60>faith',
    '[00:08.50]<00:08.50>Not <00:09.00>by <00:09.50>sight<00:10.40>',
  ].join('\n')

  const result = analyzeLyricsImport({
    source: wordLrcSample,
    filename: 'song-word.lrc',
    durationMS: 20_000,
  })
  assert.equal(result.format, 'word-lrc')
  assert.equal(result.hasWordTiming, true)
  assert.equal(result.issues.length, 0)
  assert.ok(result.payload)
  assertMatchesSalemXBackend(result.payload!)

  const lines = result.payload!.synced_lines
  assert.equal(lines.length, 2)
  assert.equal(lines[0]!.end_ms, 8500)
  assert.deepEqual(lines[0]!.words, [
    { start_ms: 5000, end_ms: 5450, text: 'We' },
    { start_ms: 5450, end_ms: 6100, text: 'walk' },
    { start_ms: 6100, end_ms: 6600, text: 'by' },
    { start_ms: 6600, end_ms: 8500, text: 'faith' },
  ])
  // Trailing closing tag <00:10.40> preserves explicit end of line 2 and word 3
  assert.equal(lines[1]!.end_ms, 10400)
  assert.deepEqual(lines[1]!.words, [
    { start_ms: 8500, end_ms: 9000, text: 'Not' },
    { start_ms: 9000, end_ms: 9500, text: 'by' },
    { start_ms: 9500, end_ms: 10400, text: 'sight' },
  ])
  // Verify Now Playing active cue & instrumental gap after 10.4s
  assert.equal(activeCueAt(lines, 5600), 0)
  assert.equal(activeCueAt(lines, 9200), 1)
  assert.equal(activeCueAt(lines, 11000), -1)
})

test('imports LRCSongs TTML exports (line-timed and Word-timed spans) cleanly', () => {
  const ttmlWordSample = `<?xml version="1.0" encoding="UTF-8"?>
<tt xml:lang="en" xmlns="http://www.w3.org/ns/ttml" xmlns:itunes="http://music.apple.com/lyric-ttml-internal" itunes:timing="Word">
  <body>
    <div>
      <p begin="00:00:10.000" end="00:00:13.500"><span begin="00:00:10.000" end="00:00:11.000">Lift</span> <span begin="00:00:11.000" end="00:00:12.100">your</span> <span begin="00:00:12.100" end="00:00:13.500">voice</span>,</p>
      <p begin="00:00:18.000" end="00:00:21.200"><span begin="00:00:18.000" end="00:00:19.200">Sing</span> <span begin="00:00:19.200" end="00:00:21.200">aloud</span></p>
    </div>
  </body>
</tt>`

  const wordResult = analyzeLyricsImport({
    source: ttmlWordSample,
    filename: 'song.ttml',
    durationMS: 30_000,
  })
  assert.equal(wordResult.format, 'ttml')
  assert.equal(wordResult.hasWordTiming, true)
  assert.equal(wordResult.issues.length, 0)
  assert.ok(wordResult.payload)
  assertMatchesSalemXBackend(wordResult.payload!)
  assert.equal(wordResult.payload!.language_code, 'en')
  assert.equal(wordResult.payload!.synced_lines[0]!.text, 'Lift your voice,')
  assert.equal(wordResult.payload!.synced_lines[0]!.end_ms, 13_500)
  assert.equal(activeCueAt(wordResult.payload!.synced_lines, 15_000), -1)
})

test('imports LRCSongs SRT, WebVTT, ASS, and plain .txt formats cleanly', () => {
  const srtSample = `1
00:00:12,340 --> 00:00:16,500
First subtitle line

2
00:00:20,000 --> 00:00:24,100
<i>Second</i> line`
  const srt = analyzeLyricsImport({ source: srtSample, filename: 'track.srt', durationMS: 30_000 })
  assert.equal(srt.format, 'srt')
  assert.equal(srt.issues.length, 0)
  assertMatchesSalemXBackend(srt.payload!)
  assert.equal(srt.payload!.synced_lines[0]!.end_ms, 16_500)
  assert.equal(srt.payload!.synced_lines[1]!.text, 'Second line')

  const vttSample = `WEBVTT
Language: en

NOTE Ignored comment block

00:00:03.200 --> 00:00:06.800 line:80%
First WebVTT line

00:00:09.000 --> 00:00:12.500
<00:09.000>Second <00:10.500>line`
  const vtt = analyzeLyricsImport({ source: vttSample, filename: 'track.vtt', durationMS: 20_000 })
  assert.equal(vtt.format, 'vtt')
  assert.equal(vtt.issues.length, 0)
  assertMatchesSalemXBackend(vtt.payload!)
  assert.equal(vtt.payload!.language_code, 'en')
  assert.equal(vtt.payload!.synced_lines[1]!.words?.length, 2)

  const assSample = `[Script Info]
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour
Style: Default,Arial,48,&H00FFFFFF

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:04.00,0:00:07.50,Default,,0,0,0,,{\\k100}Praise {\\k250}Him
Dialogue: 0,0:00:09.00,0:00:12.00,Default,,0,0,0,,Forever\\Namen`
  const ass = analyzeLyricsImport({ source: assSample, filename: 'track.ass', durationMS: 20_000 })
  assert.equal(ass.format, 'ass')
  assert.equal(ass.issues.length, 0)
  assertMatchesSalemXBackend(ass.payload!)
  assert.equal(ass.payload!.synced_lines[0]!.words?.length, 2)
  assert.equal(ass.payload!.synced_lines[1]!.text, 'Forever amen')

  const plainText = 'Verse 1\nStanding in the light\n\nChorus\nForever we sing'
  const txt = analyzeLyricsImport({ source: plainText, filename: 'lyrics.txt', durationMS: 20_000 })
  assert.equal(txt.format, 'txt')
  assert.equal(txt.lyricsType, 'PLAIN')
  assert.equal(txt.issues.length, 0)
  assertMatchesSalemXBackend(txt.payload!)

  const pastedPlain = analyzeLyricsImport({ source: plainText })
  assert.equal(pastedPlain.lyricsType, 'PLAIN')
  assert.equal(pastedPlain.issues.length, 0)
  assertMatchesSalemXBackend(pastedPlain.payload!)
})

test('identifies overlapping / duplicate cues from real LRC export and allows correction before saving', async () => {
  // Mirrors real LRCSongs LRC duplicate-timestamp output pattern
  const duplicateLrc = [
    '[00:22.00]And on that same day she told me she loved me',
    '[00:26.78]She changed her mind',
    '[00:26.78]My application',
    '[00:29.72]My application got turned down',
  ].join('\n')

  const initial = analyzeLyricsImport({
    source: duplicateLrc,
    filename: 'marley.lrc',
    durationMS: 45_000,
  })
  assert.equal(initial.payload, null)
  assert.ok(initial.issues.some((i) => i.code === 'NON_INCREASING_START' && i.cueIndex === 2))

  // Artist can edit the affected cue directly or remove it before saving
  const fixedManually = updateImportedCue(initial, 2, { startMS: 27_500, endMS: null, hasExplicitEnd: false })
  assert.equal(fixedManually.issues.length, 0)
  assert.ok(fixedManually.payload)
  assertMatchesSalemXBackend(fixedManually.payload!)

  const fixedByRemoving = removeImportedCue(initial, 2)
  assert.equal(fixedByRemoving.issues.length, 0)
  assert.ok(fixedByRemoving.payload)
  assertMatchesSalemXBackend(fixedByRemoving.payload!)

  // Or auto-resolve overlaps & clamp to track duration
  const autoFixed = autoResolveCueTimings(initial)
  assert.equal(autoFixed.issues.length, 0)
  assert.ok(autoFixed.payload)
  assertMatchesSalemXBackend(autoFixed.payload!)

  // readLyricsFile supports all formats cleanly
  const file = new File([duplicateLrc], 'marley.lrc', { type: 'text/plain' })
  await assert.rejects(() => readLyricsFile(file, 45_000), /26\.780/)
})

test('wires multi-format importer, track preview, and replacement confirmation into Upload Song and Manage Lyrics', () => {
  const srcRoot = path.resolve(import.meta.dirname, '../src')
  const uploadPage = fs.readFileSync(path.join(srcRoot, 'pages/UploadPage.tsx'), 'utf8')
  const quickImport = fs.readFileSync(path.join(srcRoot, 'components/music/QuickLyricsImport.tsx'), 'utf8')
  const lyricsEditor = fs.readFileSync(path.join(srcRoot, 'components/music/LyricsEditor.tsx'), 'utf8')
  const importerPanel = fs.readFileSync(path.join(srcRoot, 'components/music/LyricsImporterPanel.tsx'), 'utf8')

  assert.ok(uploadPage.includes('LyricsImporterPanel'))
  assert.ok(uploadPage.includes('mode="upload"'))
  assert.ok(quickImport.includes('LyricsImporterPanel'))
  assert.ok(quickImport.includes('mode="manage"'))
  assert.ok(lyricsEditor.includes('hasExistingLyrics={hasExistingLyrics}'))
  // Preserve existing ownership/publishing lifecycle wording & controls
  assert.ok(lyricsEditor.includes('Artist changes are saved as drafts.'))
  assert.ok(importerPanel.includes('Confirm & replace lyrics'))
  assert.ok(importerPanel.includes('SUPPORTED_LYRICS_ACCEPT'))
})
