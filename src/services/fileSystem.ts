import type { Project } from '@/core/model'
import { writeMidi } from './midi'
function filename(name: string) {
  return (
    name
      .replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_')
      .trim()
      .replace(/[. ]+$/, '') || 'Untitled'
  )
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename(name)
  document.body.append(a)
  try {
    a.click()
  } finally {
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
}

type PickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: { description: string; accept: Record<string, string[]> }[]
  }) => Promise<FileSystemFileHandle>
}

let handle: FileSystemFileHandle | undefined
let generation = 0

export function resetFileHandle() {
  generation++
  handle = undefined
}

export async function saveMidi(p: Project, saveAs: boolean): Promise<void> {
  const name = filename(p.name.replace(/\.midi?$/i, '').slice(0, 100)) + '.mid'
  const browser = window as PickerWindow
  const fallback = async () => download(new Blob([await writeMidi(p)], { type: 'audio/midi' }), name)
  if (!browser.showSaveFilePicker) return fallback()
  const revision = generation
  let target = saveAs ? undefined : handle
  if (!target) {
    try {
      target = await browser.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'MIDI file', accept: { 'audio/midi': ['.mid', '.midi'] } }],
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') return fallback()
      throw error
    }
  }
  const bytes = await writeMidi(p)
  try {
    const stream = await target.createWritable()
    try {
      await stream.write(bytes)
      await stream.close()
    } catch (error) {
      await stream.abort().catch(() => {})
      throw error
    }
    if (revision === generation) handle = target
  } catch (error) {
    if (target === handle) resetFileHandle()
    throw error
  }
}
