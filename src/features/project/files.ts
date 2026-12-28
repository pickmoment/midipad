import { createRef } from 'react'
import { download, saveMidi } from '@/services/fileSystem'
import { openFile, writeMidi } from '@/services/midi'
import { useProject, activeTrack } from '@/stores/project'
import { setEditor, reportError, close } from '@/stores/editor'
import { copyNote, endTick } from '@/core/project'
import { extractSection } from '@/core/sections'
import { switchProject } from './session'
import { open } from '@/stores/playback'

export const input = createRef<HTMLInputElement>()
export const audioFormats = '.mp3,.wav,.m4a,.aac,.ogg,.opus,.webm,.flac'
let request = 0
export async function load(file: File) {
  const token = ++request
  const original = useProject.getState().project
  try {
    if (audioFormats.split(',').some((ext) => file.name.toLowerCase().endsWith(ext))) {
      open('transcribe', file)
      return
    }
    if (/\.txt$/i.test(file.name)) {
      if (file.size > 8_000_000) throw Error('텍스트 파일은 8 MB까지 열 수 있습니다.')
      const [{ importText }, text] = await Promise.all([import('@/features/ai/draft'), file.text()])
      if (token === request) importText(text)
      return
    }
    const song = await openFile(file)
    if (request !== token) return
    if (original !== useProject.getState().project)
      throw Error('읽는 동안 작업이 변경되었습니다. 파일을 다시 열어 주세요.')
    switchProject(song)
  } catch (e) {
    if (token === request) reportError(e)
  }
}
export async function save(as = false) {
  try {
    await saveMidi(useProject.getState().project, as)
    close()
  } catch (e) {
    reportError(e)
  }
}
export async function output(kind: 'wav' | 'mid' | 'midipad' | 'selection' | 'txt', sectionId?: string) {
  try {
    setEditor({ busy: true })
    const state = useProject.getState()
    const p = sectionId ? extractSection(state.project, sectionId) : state.project
    let blob: Blob
    if (kind === 'txt') {
      const { songText } = await import('@/core/ai/transfer')
      blob = new Blob([songText(p)], { type: 'text/plain;charset=utf-8' })
    } else if (kind === 'wav') {
      const { renderWav } = await import('@/core/audio/wav')
      blob = await renderWav(p, sectionId && p.sections?.length ? p.sections[0].end : endTick(p))
    } else if (kind === 'midipad') blob = new Blob([JSON.stringify(p)], { type: 'application/json' })
    else {
      let song = p
      if (kind === 'selection') {
        const t = activeTrack(state)
        const selected = t.notes.filter((n) => state.selection.has(n.id))
        const first = selected.reduce((s, n) => Math.min(s, n.start), Infinity)
        song = {
          ...p,
          source: undefined,
          sections: undefined,
          tracks: [{ ...t, sourceIndex: undefined, notes: selected.map((n) => copyNote(n, -first)) }],
        }
      }
      blob = new Blob([await writeMidi(song)], { type: 'audio/midi' })
    }
    download(blob, p.name + (kind === 'selection' ? '-selection.mid' : '.' + kind))
    close()
  } catch (e) {
    reportError(e)
  } finally {
    setEditor({ busy: false })
  }
}
