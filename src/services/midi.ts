import type { Job, Result } from '@/workers/midi.worker'
import type { Project } from '@/core/model'

// One isolated job per import/export. The browser can reclaim large parser buffers immediately.
function run(job: Job) {
  return new Promise<Result>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/midi.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Result>) => {
      worker.terminate()
      resolve(data)
    }
    worker.onmessageerror = worker.onerror = () => {
      worker.terminate()
      reject(new Error('MIDI 처리기를 시작할 수 없습니다.'))
    }
    try {
      worker.postMessage(job)
    } catch (e) {
      worker.terminate()
      reject(e)
    }
  })
}

export async function openFile(file: File) {
  const result = await run({ kind: 'read', file })
  if (result.kind === 'error') throw Error(result.message)
  if (result.kind !== 'read') throw Error('파일을 읽지 못했습니다.')
  return result.project
}

export async function writeMidi(project: Project) {
  const result = await run({ kind: 'write', project })
  if (result.kind === 'error') throw Error(result.message)
  if (result.kind !== 'write') throw Error('MIDI 파일을 만들지 못했습니다.')
  return result.bytes
}
