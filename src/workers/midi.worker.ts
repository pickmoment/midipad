import { openFile } from '@/core/projectFile'
import { writeMidi } from '@/core/midi/writer'
import type { Project } from '@/core/model'

export type Job = { kind: 'read'; file: File } | { kind: 'write'; project: Project }
export type Result =
  | { kind: 'read'; project: Project }
  | { kind: 'write'; bytes: Uint8Array<ArrayBuffer> }
  | { kind: 'error'; message: string }

const worker = self as unknown as {
  onmessage: (e: MessageEvent<Job>) => void
  postMessage: (result: Result, transfer?: Transferable[]) => void
}
worker.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'read') worker.postMessage({ kind: 'read', project: await openFile(data.file) })
    else {
      const bytes = writeMidi(data.project)
      worker.postMessage({ kind: 'write', bytes }, [bytes.buffer])
    }
  } catch (reason) {
    worker.postMessage({
      kind: 'error',
      message: reason instanceof Error ? reason.message : 'MIDI 변환에 실패했습니다.',
    })
  }
}
