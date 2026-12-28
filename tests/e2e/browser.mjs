import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import midi from 'midi-file'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4181 } })
const url = server.resolvedUrls.local[0]

// Reuse the editor's 44.1 kHz stereo WAV header for deterministic audio input.
function tones(header, frequencies) {
  const rate = 44100
  const frames = rate * 1.5
  const buffer = Buffer.alloc(44 + frames * 4)
  header.copy(buffer, 0, 0, 44)
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.writeUInt32LE(buffer.length - 44, 40)
  for (let i = 0; i < frames; i++) {
    const sample = frequencies.reduce((v, hz) => v + 6553 * Math.sin((2 * Math.PI * hz * i) / rate), 0)
    buffer.writeInt16LE(sample, 44 + i * 4)
    buffer.writeInt16LE(sample, 46 + i * 4)
  }
  return { name: 'tones.wav', mimeType: 'audio/wav', buffer }
}

// Inspect a black key away from the ruler and the octave labels.
async function checkPianoKeys(page) {
  const canvas = page.locator('canvas')
  // Switching projects mounts a new canvas. Wait for its first ResizeObserver paint.
  await page.waitForFunction(() => {
    const el = document.querySelector('canvas')
    return el && el.height > 240 && el.width === Math.floor(el.getBoundingClientRect().width)
  })
  const key = await canvas.evaluate((el) => {
    const { data } = el.getContext('2d').getImageData(0, 0, 60, 240)
    const red = (x, y) => data[(60 * y + x) * 4]
    let y = 50
    while (y < 200 && red(10, y) < 100) y++
    while (y < 200 && red(10, y) > 100) y++
    const start = y
    while (y < 225 && red(10, y) < 100) y++
    const middle = Math.floor((start + y) / 2)
    let x = 10
    while (x < 55 && red(x, middle) < 100) x++
    x += 4
    const lines = []
    for (let i = start - 3; i < y + 3; i++) {
      if (red(x, i) < 200) lines.push(i)
    }
    return { x, middle, lines }
  })
  assert.deepEqual(key.lines, [key.middle], 'Only one divider should meet the black key')
}

let browser
try {
  browser = await chromium.launch(
    process.env.MIDIPAD_BROWSER === 'chromium' ? {} : { channel: 'chrome' },
  )
  const errors = []
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
  const optional = /\/assets\/(polyphony\.worker-.*\.js|group1-shard1of1-.*\.bin|model-.*\.json)$/
  const modelRequests = []
  context.on('request', (request) => {
    if (optional.test(request.url())) modelRequests.push(request.url())
  })
  const cachedAI = () =>
    page
      .evaluate(async () => {
        const keys = await caches.keys()
        const requests = await Promise.all(keys.map(async (name) => (await caches.open(name)).keys()))
        return requests.flat().map((request) => request.url)
      })
      .then((urls) => urls.filter((url) => optional.test(url)))
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => errors.push(e))
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const key = (s) => page.keyboard.press(s)
  const click = (name) => button(name).click()
  const fileMenu = () => page.locator('.project').click()
  const count = async (n) => assert.equal(await page.locator('.count').innerText(), n + ' notes')
  const download = async (label) => {
    await click('내보내기')
    const pending = page.waitForEvent('download')
    await page.locator('.menu button').filter({ hasText: label }).first().click()
    const file = await pending
    return {
      name: file.suggestedFilename(),
      buffer: await readFile(await file.path()),
      mimeType: 'application/octet-stream',
    }
  }
  await page.goto(url)
  await page.waitForSelector('canvas')
  console.log('Production build loaded at', url)
  const identity = await page.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector('link[rel="manifest"]').href)).json()
    const worker = await navigator.serviceWorker.ready
    return [manifest.id, manifest.start_url, manifest.scope, new URL(worker.scope).pathname]
  })
  assert.deepEqual(identity, Array(4).fill('/midipad/'))
  assert.deepEqual(await cachedAI(), [])
  await click('재생 (Space)')
  await page.waitForFunction(() => !document.querySelector('.time').textContent.includes('01:01:000'))
  await click('정지')
  await fileMenu()
  await page.locator('dialog').getByText('새 프로젝트', { exact: true }).click()
  await count(0)
  const canvas = page.locator('canvas')
  await checkPianoKeys(page)
  await canvas.click({ position: { x: 91, y: 144 } })
  await key('Escape')
  await count(1)
  await key('Control+z')
  await count(0)
  await key('Control+Shift+z')
  await count(1)
  await key('Control+a')
  await key('ArrowUp')
  await key('Control+d')
  await key('Escape')
  await count(2)
  await click('빠른 입력 (T)')
  const phrase = page.locator('textarea')
  await phrase.fill('[도 미 솔]:4@128')
  assert(await button('삽입').isDisabled())
  await click('동시음')
  assert.equal(await page.locator('dialog svg[viewBox="0 0 420 72"] rect').count(), 6)
  await click('반복')
  assert.equal(await page.locator('dialog svg[viewBox="0 0 420 72"] rect').count(), 8)
  await phrase.fill('([C3:4 E3:8@72]@90 R:8 G3:8@105)*2')
  await click('미리 듣기')
  await page.locator('dialog').getByRole('button', { name: '정지' }).click()
  await click('삽입')
  const selection = await download('현재 트랙의 선택 노트만')
  const selectedNotes = midi
    .parseMidi(selection.buffer)
    .tracks.flat()
    .filter((event) => event.type === 'noteOn')
  assert.equal(selectedNotes.length, 6)
  await key('Escape')
  await count(8)
  await click('가상 건반 (K)')
  await click('스텝')
  await key('a')
  await click('건반 닫기')
  await count(9)
  await click('녹음 (R)')
  await page.keyboard.down('s')
  await page.waitForTimeout(180)
  await page.keyboard.up('s')
  await click('정지')
  await click('건반 닫기')
  await count(10)
  await key('Control+z')
  await count(9)
  await click('MIDI 이벤트')
  await click('이벤트 추가')
  await page.getByRole('button', { name: /tick 삭제/ }).waitFor()
  await click('닫기')
  const file = await download('표준 MIDI')
  let tick = 0
  const events = []
  for (const event of midi.parseMidi(file.buffer).tracks.at(-1)) {
    tick += event.deltaTime
    if (event.noteNumber < 60 && ['noteOn', 'noteOff'].includes(event.type)) {
      events.push([tick, event.noteNumber, event.type === 'noteOn' ? event.velocity : 0])
    }
  }
  assert.deepEqual(
    events,
    [0, 960].flatMap((start) => [
      [start, 48, 90],
      [start, 52, 72],
      [start + 240, 52, 0],
      [start + 480, 48, 0],
      [start + 720, 55, 105],
      [start + 960, 55, 0],
    ]),
  )
  assert.equal(
    midi
      .parseMidi(file.buffer)
      .tracks.flat()
      .filter((n) => n.type === 'controller' && n.controllerType === 64).length,
    1,
  )
  assert.equal(
    midi
      .parseMidi(file.buffer)
      .tracks.flat()
      .filter((n) => n.type === 'noteOn').length,
    9,
  )
  const project = await download('MidiPad 프로젝트')
  assert.equal(JSON.parse(project.buffer).tracks[0].notes.length, 9)
  const wav = await download('오디오 파일')
  assert.equal(wav.buffer.subarray(0, 4).toString(), 'RIFF')
  assert(wav.buffer.length > 44100)
  await page.locator('input[type=file]').setInputFiles({ ...file, name: 'roundtrip.mid' })
  await page.locator('.project').filter({ hasText: 'roundtrip' }).waitFor()
  await count(9)
  assert.equal(await page.locator('.toast').count(), 0)
  await page.locator('input[type=file]').setInputFiles(project)
  await page.locator('.project').filter({ hasText: 'Untitled' }).waitFor()
  assert.equal(await page.locator('.toast').count(), 0)
  await click('트랙 추가')
  await click('Drum Kit')
  await click('빠른 입력 (T)')
  await click('House')
  await click('삽입')
  await page.waitForFunction(() => document.querySelector('.saved').textContent.includes('기기에'))
  assert.equal(await page.locator('.track').count(), 2)
  await click('Velocity')
  await context.setOffline(true)
  await page.reload()
  await page.waitForSelector('canvas')
  assert.equal(await page.locator('.track').count(), 2)
  assert.equal(await page.locator('.project').innerText(), 'Untitled')
  assert.equal(await button('Velocity').getAttribute('aria-pressed'), 'false')
  // Load a new dialog chunk and start a fresh conversion worker while offline.
  await click('환경 설정')
  await page.getByText(/미설치 · 약 2.7 MB/).waitFor()
  await page.getByRole('button', { name: /다른 트랙 노트 표시/ }).waitFor()
  await click('닫기')
  await key('Control+k')
  await page.getByRole('textbox', { name: '명령 검색' }).fill('bpm 105')
  await key('Enter')
  await page.locator('.tempo').filter({ hasText: '105' }).waitFor()
  const offline = await download('표준 MIDI')
  const tracks = midi.parseMidi(offline.buffer).tracks
  assert.equal(tracks.filter((track) => track.some((event) => event.type === 'noteOn')).length, 2)
  const dialog = page.locator('dialog')
  const offlineProject = await download('MidiPad 프로젝트')
  await page.locator('.trackName').first().click()
  await key('Control+a')
  await click('작곡 도우미')
  const chords = dialog.getByLabel('코드 진행', { exact: true })
  const addBacking = dialog.getByRole('button', { name: '트랙 추가', exact: true })
  assert.equal(await dialog.getByRole('combobox', { name: '멜로디' }).inputValue(), 'selection')
  await chords.fill('C | Xyz')
  assert(await addBacking.isDisabled())
  await dialog.getByRole('alert').waitFor()
  await chords.fill('Cmaj9 | Am7 | Dm9 | G13')
  await dialog.getByLabel('장르').selectOption('jazz')
  assert.equal(await chords.inputValue(), 'Cmaj9 | Am7 | Dm9 | G13')
  await dialog
    .getByRole('button', { name: /다음 코드 .+ 추가/ })
    .first()
    .click()
  assert.equal(await dialog.getByLabel('마디 수').inputValue(), '5')
  await click('코드 추천')
  const recommended = await chords.inputValue()
  await click('코드 고정')
  await dialog.getByLabel('장르').selectOption('lofi')
  assert.equal(await chords.inputValue(), recommended)
  await dialog.getByLabel('장르').selectOption('jazz')
  const roll = dialog.locator('svg[viewBox] path[stroke]').first()
  const pattern = await roll.getAttribute('d')
  await click('반주 변주')
  assert.equal(await chords.inputValue(), recommended)
  assert.notEqual(await roll.getAttribute('d'), pattern)
  await click('미리 듣기')
  await dialog.locator('[aria-current=step]').waitFor()
  await click('기타')
  assert(await dialog.getByRole('button', { name: '미리 듣기' }).isVisible())
  await addBacking.click()
  assert.equal(await page.locator('.track').count(), 6)
  const arranged = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  assert.deepEqual(arranged.tracks.slice(0, 2), JSON.parse(offlineProject.buffer).tracks)
  assert.deepEqual(
    arranged.tracks.slice(-4).map((t) => t.channel),
    [1, 2, 9, 3],
  )
  await key('Control+z')
  assert.equal(await page.locator('.track').count(), 2)
  console.log('Offline chord suggestion, variations, playback, track addition and undo passed.')
  // Use a virtual microphone while exercising the browser's own encoder and decoder.
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      const output = ctx.createMediaStreamDestination()
      const tone = ctx.createOscillator()
      tone.connect(output)
      tone.start()
      await ctx.resume()
      window.testMic = { ctx, track: output.stream.getAudioTracks()[0] }
      return output.stream
    }
  })
  await click('오디오 → MIDI')
  await click('마이크 녹음')
  await dialog.getByText(/녹음 중 00:01/).waitFor()
  await click('녹음 종료')
  await click('MIDI로 변환')
  await dialog.getByText('음표 1개', { exact: true }).waitFor()
  await click('닫기')
  assert.equal(
    await page.evaluate(async () => {
      const { ctx, track } = window.testMic
      const state = track.readyState
      await ctx.close()
      return state
    }),
    'ended',
  )
  await page.locator('input[type=file]').setInputFiles(tones(wav.buffer, [440]))
  const startTime = dialog.getByLabel('시작', { exact: true })
  const endTime = dialog.getByLabel('끝', { exact: true })
  await startTime.fill('00:00.3')
  await endTime.fill('1.1')
  await endTime.blur()
  await dialog.getByText(/선택 00:00.8/).waitFor()
  await click('MIDI로 변환')
  await click('원본 듣기')
  await click('MIDI 미리 듣기')
  await dialog.getByRole('combobox', { name: '악기', exact: true }).selectOption('73')
  await dialog.getByRole('button', { name: '트랙 추가', exact: true }).click()
  assert.equal(await page.locator('.track').count(), 3)
  const melody = midi.parseMidi((await download('표준 MIDI')).buffer).tracks.at(-1)
  assert.deepEqual(
    melody.filter((n) => n.type === 'noteOn').map((n) => n.noteNumber),
    [69],
  )
  assert.equal(melody.find((n) => n.type === 'programChange').programNumber, 73)
  const lengthTicks = melody.find((n) => n.type === 'noteOff').deltaTime
  assert.ok(Math.abs(lengthTicks - (0.8 * 105 * 480) / 60) < 12)
  await key('Control+z')
  await click('오디오 → MIDI')
  await dialog.locator('input[type=file]').setInputFiles(tones(wav.buffer, [261.63, 329.63, 392]))
  await click('AI 화음')
  await dialog.getByText(/다운로드할까요/).waitFor()
  assert(await button('MIDI로 변환').isDisabled())
  await click('단일 멜로디로 돌아가기')
  assert.equal(await button('단일 멜로디').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(modelRequests, [])
  assert.deepEqual(await cachedAI(), [])
  await click('AI 화음')
  await click('모델 설치')
  await dialog.getByRole('alert').filter({ hasText: '설치하지 못했습니다' }).waitFor()
  assert.deepEqual(await cachedAI(), [])
  await context.setOffline(false)
  await click('모델 설치')
  await button('모델 설치').waitFor({ state: 'hidden' })
  await dialog.getByText(/Basic Pitch로 동시에/).waitFor()
  assert.equal((await cachedAI()).length, 3)
  await click('닫기')
  await context.setOffline(true)
  await page.reload()
  await click('환경 설정')
  await dialog.getByText(/설치됨 · 2.7 MB/).waitFor()
  await click('닫기')
  await click('오디오 → MIDI')
  await dialog.locator('input[type=file]').setInputFiles(tones(wav.buffer, [261.63, 329.63, 392]))
  await click('AI 화음')
  await click('MIDI로 변환')
  await click('취소')
  await click('MIDI로 변환')
  await dialog.getByLabel('적용 방법').waitFor({ timeout: 30000 })
  await dialog.getByLabel('적용 방법').selectOption('new')
  await click('새 프로젝트로 열기')
  const chord = midi.parseMidi((await download('표준 MIDI')).buffer).tracks.flat()
  const keys = chord.filter((n) => n.type === 'noteOn').map((n) => n.noteNumber)
  assert.deepEqual([...new Set(keys)].sort(), [60, 64, 67])
  await click('환경 설정')
  await click('모델 삭제')
  await click('삭제 확인')
  await dialog.getByText(/미설치 · 약 2.7 MB/).waitFor()
  assert.deepEqual(await cachedAI(), [])
  await context.setOffline(false)
  await click('모델 설치')
  await dialog.getByText(/설치됨 · 2.7 MB/).waitFor()
  await click('닫기')
  // Simulate eviction of one file. A stale installation remains removable.
  await page.evaluate(async () => {
    const cache = await caches.open('midipad-audio-ai')
    await cache.delete((await cache.keys())[0])
  })
  const before = modelRequests.length
  await click('환경 설정')
  await dialog.getByText(/재설치 필요/).waitFor()
  assert.equal(modelRequests.length, before)
  await click('모델 삭제')
  await click('삭제 확인')
  await dialog.getByText(/미설치 · 약 2.7 MB/).waitFor()
  assert.deepEqual(await cachedAI(), [])
  await click('닫기')
  await context.setOffline(true)
  console.log('Optional AI opt-in, installation, offline reload and deletion passed.')
  await key('Control+z')
  assert.equal(await page.locator('.track').count(), 2)
  console.log('Offline melody, AI chord, cancellation, preview and MIDI round trip passed.')
  // Keep test data off the system clipboard and exercise both copy and paste offline.
  await page.evaluate(() => {
    let buffer = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          buffer = text
        },
        readText: async () => buffer,
      },
    })
  })
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  await page.locator('.trackName').nth(1).click()
  await key('Control+a')
  await click('AI 작곡')
  await dialog.getByLabel('작곡 유형').selectOption({ label: '변주' })
  await dialog.getByLabel('어떤 곡을 만들까요?').fill('비 오는 밤')
  await click('몽환적인')
  await click('피아노')
  await click('프리셋 저장')
  await dialog.getByLabel('프리셋 이름').fill('Rain')
  await click('저장')
  await click('초기화')
  await dialog.getByLabel('프리셋', { exact: true }).selectOption({ label: 'Rain' })
  await click('지침 미리보기')
  const generated = await dialog.getByLabel('생성된 지침').inputValue()
  assert.match(generated, /비 오는 밤/)
  assert.match(generated, /<reference>[\s\S]*@track Drum Kit/)
  await click('AI 지침 복사')
  assert.equal(await clipboard(), generated)
  await click('사용법')
  const doc = page.waitForEvent('download')
  await click('문법 설명서 다운로드')
  assert.match(await readFile(await (await doc).path(), 'utf8'), /@track Grand Piano/)
  await click('결과 가져오기')
  const response = dialog.getByLabel('AI 응답')
  await response.fill('@track Piano\nC4:1 G4:4')
  await dialog.getByText(/초과했어요/).waitFor()
  assert.equal(await button('가져오기').count(), 0)
  await click('AI 수정 요청 복사')
  assert.match(await clipboard(), /초과했어요/)
  const score =
    '@title Rain\n@time 4/4\n@bpm 85\n@key F Minor\n@track Grand Piano\n[C4 E4 G4]:2@80\n@track Drum Kit\n(C2:8 R:8)*4'
  await page.evaluate((text) => navigator.clipboard.writeText('~~~midipad\n' + text + '\n~~~'), score)
  await click('붙여넣기')
  await click('쉼표로 자동 보정')
  assert.match(await response.inputValue(), /R:2/)
  assert.equal(await dialog.getByRole('alert').count(), 0)
  await click('미리 듣기')
  await page.waitForFunction(() => document.querySelector('dialog progress')?.value > 0)
  await dialog.getByRole('button', { name: '정지', exact: true }).click()
  await dialog.getByLabel('적용 방법').selectOption('add')
  await click('가져오기')
  assert.equal(await page.locator('.track').count(), 4)
  await key('Control+z')
  assert.equal(await page.locator('.track').count(), 2)
  await page.locator('.trackName').nth(1).click()
  await key('Control+a')
  await click('AI 작곡')
  await click('결과 가져오기')
  await response.fill('@track Drum Kit\nC2:1')
  await dialog.getByLabel('적용 방법').selectOption('replace')
  await click('가져오기')
  await key('Escape')
  await count(10)
  await key('Control+z')
  await click('빠른 입력 (T)')
  await click('텍스트')
  await phrase.evaluate((el, text) => {
    const transfer = new DataTransfer()
    transfer.setData('text/plain', text)
    el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
    )
  }, score)
  await response.waitFor()
  await click('가져오기')
  assert.equal(await page.locator('.project').innerText(), 'Rain')
  await count(7)
  const exported = await download('멀티트랙 텍스트')
  assert.match(exported.buffer.toString(), /@bpm 85/)
  assert.match(exported.buffer.toString(), /@key F Minor/)
  await page.locator('input[type=file]').setInputFiles(exported)
  await response.waitFor()
  assert.equal(await dialog.getByRole('alert').count(), 0)
  await click('닫기')
  await key('Control+z')
  assert.equal(await page.locator('.project').innerText(), 'Untitled')
  console.log(
    'Offline AI instructions, presets, reference, repair, preview, add, replace, import, undo and text round trip passed.',
  )
  await click('재생 (Space)')
  await click('정지')
  console.log(
    'Transport, edits, history, step, text, drums, MIDI, WAV, project, offline restore, settings and worker passed.',
  )
  // Working without a map remains the default, even after changing projects.
  await click('새 프로젝트')
  assert.equal(await page.getByLabel('곡 구성 타임라인').count(), 0)
  await click('곡 구성')
  await click('구간 추가')
  await dialog.getByLabel('구간 이름').fill('첫 구절')
  await dialog.getByLabel('마디 수').fill('1')
  await click('추가')
  await click('빠른 입력 (T)')
  await phrase.fill('C4:1 | G4:1')
  assert(await button('삽입').isDisabled())
  await phrase.fill('C4:1')
  await click('삽입')
  await click('구간 복제')
  await count(2)
  assert.match(await page.locator('.time').textContent(), /^02:/)
  await click('구간 편집')
  await dialog.getByLabel('구간 이름').fill('후렴')
  await click('저장')
  await click('구간 반복')
  assert.equal(await button('선택 구간 반복 재생').getAttribute('aria-pressed'), 'true')
  await click('재생 (Space)')
  await page.waitForFunction(() => document.querySelector('.time').textContent.startsWith('02:04:'))
  await page.waitForFunction(() => document.querySelector('.time').textContent.startsWith('02:01:'))
  await click('정지')
  await click('녹음 (R)')
  await page.getByText('녹음 중', { exact: true }).waitFor()
  await page.keyboard.down('a')
  await page.getByText('녹음 중', { exact: true }).waitFor({ state: 'hidden' })
  await page.keyboard.up('a')
  await click('가상 건반 (K)')
  const take = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  const held = take.tracks[0].notes.at(-1)
  assert.equal(take.tracks[0].notes.length, 3)
  assert(held.start >= 1920)
  assert.equal(held.start + held.duration, 3840)
  await key('Control+z')
  await count(2)
  await click('구간 메뉴')
  await click('구간 믹서')
  await dialog.getByLabel('Piano 구간 볼륨').fill('70')
  await click('전체 악기 구성')
  await click('첫 구절 1마디 Piano 음소거')
  await click('구간 볼륨')
  await click('미리 듣기')
  await dialog.getByRole('button', { name: '정지' }).click()
  await click('적용')
  await click('작곡 도우미')
  await dialog.getByLabel('코드 진행', { exact: true }).fill('Cmaj7')
  await click('구간 적용')
  const sectionSong = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  assert.equal(sectionSong.sections[1].mix[sectionSong.tracks[0].id].volume, 0.7)
  assert(sectionSong.sections[0].mix[sectionSong.tracks[0].id].muted)
  assert.deepEqual(sectionSong.sections[1].arrangement.symbols, ['Cmaj7'])
  assert.equal(sectionSong.tracks.length, 4)
  await click('작곡 도우미')
  assert.equal(await dialog.getByLabel('코드 진행', { exact: true }).inputValue(), 'Cmaj7')
  await click('반주 변주')
  await click('구간 적용')
  assert.equal(await page.locator('.track').count(), 4)
  await click('AI 작곡')
  await click('지침 생성')
  await click('지침 미리보기')
  assert.match(await dialog.getByLabel('생성된 지침').inputValue(), /후렴/)
  await click('결과 가져오기')
  await response.fill('@track Grand Piano\nG4:1 | A4:1')
  assert(await button('가져오기').isDisabled())
  await response.fill('@track Grand Piano\nG4:1')
  await click('가져오기')
  const excerpt = await download('선택 구간 MIDI')
  assert.match(excerpt.name, /후렴/)
  const exportedNotes = midi
    .parseMidi(excerpt.buffer)
    .tracks.flat()
    .filter((e) => e.type === 'noteOn')
  assert(exportedNotes.length > 1)
  assert.equal(exportedNotes.filter((e) => e.noteNumber === 60 && e.channel === 0).length, 1)
  await click('곡 구성 닫기')
  assert(await button('반복 재생').isVisible())
  await page.reload()
  await click('곡 구성')
  await click('후렴 · 2마디')
  await click('구간 메뉴')
  await click('구간만 해제')
  const remaining = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  assert.equal(remaining.sections.length, 1)
  assert.equal(remaining.tracks[0].notes.length, 2)
  await key('Control+z')
  await click('후렴 · 2마디')
  await click('자동 구성')
  await click('모든 구간 해제')
  await click('모두 해제')
  const freeSong = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  assert.equal(freeSong.sections, undefined)
  assert.deepEqual(freeSong.tracks, remaining.tracks)
  await click('구간 추가')
  await dialog.getByLabel('구간 이름').fill('도입')
  await dialog.getByLabel('시작 마디').fill('1')
  await dialog.getByLabel('마디 수').fill('2')
  await click('추가')
  const range = await button('도입 · 1–2마디').boundingBox()
  await page.mouse.move(range.x + range.width - 4, range.y + 15)
  await page.mouse.down()
  await page.mouse.move(range.x + range.width / 2, range.y + 15, { steps: 4 })
  await page.mouse.up()
  await button('도입 · 1마디').waitFor()
  await button('도입 · 1마디').click({ button: 'right' })
  await click('구간 및 내용 삭제')
  await click('내용까지 삭제')
  const cut = JSON.parse((await download('MidiPad 프로젝트')).buffer)
  assert.equal(cut.tracks[0].notes.length, 1)
  assert.equal(cut.tracks[0].notes[0].start, 0)
  await key('Control+z')
  await button('도입 · 1마디').waitFor()
  console.log('Offline sections, looping, arranging, AI import, mix, export and undo passed.')
  const mobile = await browser.newPage({
    viewport: { width: 375, height: 750 },
    hasTouch: true,
    isMobile: true,
  })
  mobile.on('pageerror', (e) => errors.push(e))
  mobile.setDefaultTimeout(5000)
  await mobile.goto(url)
  await mobile.locator('.project').tap()
  await mobile.getByText('새 프로젝트', { exact: true }).tap()
  await mobile.locator('canvas').tap({ position: { x: 100, y: 110 } })
  await checkPianoKeys(mobile)
  await mobile.getByRole('button', { name: '실행 취소 (Ctrl Z)' }).tap()
  await mobile.getByRole('button', { name: '다시 실행 (Ctrl Shift Z)' }).tap()
  await mobile.getByRole('button', { name: '트랙 목록' }).tap()
  assert.equal(await mobile.locator('.track').count(), 1)
  await mobile.locator('.trackName').tap()
  await mobile.getByRole('button', { name: '빠른 입력 (T)' }).tap()
  await mobile.locator('textarea').waitFor()
  await mobile.getByRole('button', { name: '반복', exact: true }).tap()
  await mobile.locator('dialog summary').tap()
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mobile.getByRole('button', { name: '삽입', exact: true }).tap()
  assert((await mobile.locator('dialog').count()) === 0)
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), 375)
  const tapButton = (name) => mobile.getByRole('button', { name, exact: true }).tap()
  await tapButton('추가 도구')
  await tapButton('곡 구성 · 섹션 편집기')
  await tapButton('자동 구성')
  await mobile.getByLabel('구성 방식').selectOption('팝')
  await tapButton('적용')
  await tapButton('벌스 · 5–8마디')
  await tapButton('구간 메뉴')
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await tapButton('화면에 맞추기')
  await tapButton('곡 구성 닫기')
  await mobile.getByRole('button', { name: 'AI 작곡' }).tap()
  await mobile.getByRole('button', { name: '지침 미리보기' }).waitFor()
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mobile.getByRole('button', { name: '결과 가져오기' }).tap()
  await mobile.getByRole('button', { name: '예시 넣기' }).tap()
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mobile.getByRole('button', { name: '닫기', exact: true }).tap()
  await mobile.getByRole('button', { name: '추가 도구' }).tap()
  await mobile.getByRole('button', { name: '작곡 도우미', exact: true }).tap()
  await mobile.getByLabel('코드 진행', { exact: true }).fill('Am7 Dm9 G13 Cmaj7 E7 Am7 F G')
  await mobile.getByRole('button', { name: '스트링', exact: true }).tap()
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mobile.getByRole('button', { name: '닫기', exact: true }).tap()
  await mobile.getByRole('button', { name: '추가 도구' }).tap()
  await mobile.getByRole('button', { name: '오디오 → MIDI' }).tap()
  await mobile.locator('dialog input[type=file]').setInputFiles(tones(wav.buffer, [440]))
  const waveform = mobile.locator('dialog canvas')
  await waveform.tap({ position: { x: 80, y: 20 } })
  await mobile.getByRole('button', { name: '전체 선택' }).tap()
  await mobile.getByRole('button', { name: 'MIDI로 변환' }).tap()
  await mobile.getByRole('button', { name: 'MIDI 미리 듣기' }).waitFor()
  assert(await mobile.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mobile.getByRole('button', { name: '닫기', exact: true }).tap()
  assert(
    await mobile.evaluate(() =>
      ['.toolbar', 'header', 'footer'].every((q) => {
        const el = document.querySelector(q)
        return el.scrollWidth <= el.clientWidth
      }),
    ),
  )
  console.log('Touch layout and input passed.')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
