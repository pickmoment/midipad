import { useCallback, useEffect, useRef, useState } from 'react'
import { audio } from '@/core/audio/player'
import { createPolyphonyWorker } from '@/services/audioModel'
import type { Analysis, DetectedNote, Result } from '@/core/transcription/types'
import { appendBlock, audioBlock, blockSize } from '@/core/transcription/chunks'
import { useEditor, setEditor } from '@/stores/editor'
import { decodeAudio, startRecording } from './input'

type Phase = 'idle' | 'permission' | 'recording' | 'loading' | 'analyzing'
type Source = { name: string; samples: Float32Array; start: number; end: number }

export function useAnalysis() {
  const file = useEditor((s) => s.audioFile)
  const [source, setSource] = useState<Source>()
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const [notes, setNotes] = useState<DetectedNote[]>([])
  const [playing, setPlaying] = useState<'original' | 'midi' | null>(null)
  const worker = useRef<Worker | null>(null)
  const recorder = useRef<Awaited<ReturnType<typeof startRecording>> | null>(null)
  const revision = useRef(0)

  const stop = useCallback(() => {
    audio.stop()
    setPlaying(null)
  }, [])
  const dispose = useCallback(() => {
    revision.current++
    audio.stop()
    recorder.current?.cancel()
    recorder.current = null
    worker.current?.terminate()
    worker.current = null
  }, [])
  useEffect(() => dispose, [dispose])

  function read(blob: Blob) {
    stop()
    setError('')
    setEditor({ audioFile: blob })
  }

  useEffect(() => {
    if (!file) return
    let active = true
    const name = file instanceof File ? file.name : '마이크 녹음'
    decodeAudio(file)
      .then(
        (samples) => {
          if (!active) return
          setSource({ name, samples, start: 0, end: samples.length })
          setNotes([])
        },
        (e: Error) => {
          if (active) setError(e.message)
        },
      )
      .finally(() => {
        if (active) setEditor({ audioFile: undefined })
      })
    return () => {
      active = false
    }
  }, [file])

  async function record() {
    if (recorder.current) {
      setPhase('loading')
      recorder.current.stop()
      return
    }
    stop()
    setPhase('permission')
    setError('')
    const current = ++revision.current
    try {
      const handle = await startRecording((result) => {
        if (current !== revision.current) return
        recorder.current = null
        setPhase('idle')
        if (result instanceof Error) {
          setError(result.message)
        } else read(result)
      })
      if (revision.current !== current) return handle.cancel()
      recorder.current = handle
      setPhase('recording')
    } catch (e) {
      if (revision.current !== current) return
      setPhase('idle')
      setError((e as Error).message)
    }
  }

  function reset() {
    stop()
    setNotes([])
    setError('')
  }

  function selectRange(start: number, end: number) {
    if (!source || (source.start === start && source.end === end)) return
    reset()
    setSource({ ...source, start, end })
  }

  function cancel() {
    dispose()
    setPhase('idle')
    setPlaying(null)
  }

  async function analyze(options: Omit<Analysis, 'samples'>) {
    if (!source) return
    const current = ++revision.current
    const clip = source.samples.subarray(source.start, source.end)
    const result: DetectedNote[] = []
    let from = 0
    reset()
    setProgress(0)
    setPhase('analyzing')
    function fail() {
      if (current !== revision.current) return
      cancel()
      setError('분석기를 실행할 수 없습니다. 페이지를 새로 고친 뒤 다시 시도해 주세요.')
    }
    try {
      const job =
        options.mode === 'polyphony'
          ? await createPolyphonyWorker()
          : new Worker(new URL('../../workers/transcribe.worker.ts', import.meta.url), {
              type: 'module',
            })
      if (current !== revision.current) return job?.terminate()
      if (!job) return cancel()
      worker.current = job
      job.onerror = job.onmessageerror = fail
      let block = audioBlock(clip, from)
      const send = () => {
        job.postMessage({ samples: block.samples, ...options }, [block.samples.buffer])
      }
      job.onmessage = ({ data }: MessageEvent<Result>) => {
        if (worker.current !== job) return
        if ('progress' in data) {
          const length = Math.min(blockSize, clip.length - from)
          return setProgress(Math.floor((100 * from + data.progress * length) / clip.length))
        }
        if ('error' in data) {
          cancel()
          return setError(data.error)
        }
        appendBlock(result, data.notes, block)
        from += blockSize
        if (from < clip.length) {
          block = audioBlock(clip, from)
          send()
          return
        }
        cancel()
        if (!result.length) setError('음을 찾지 못했어요. 감도를 높이거나 최소 음 길이를 줄여 보세요.')
        else setNotes(result)
      }
      send()
    } catch {
      fail()
    }
  }

  return {
    source,
    selectRange,
    phase: file ? 'loading' : phase,
    progress,
    error,
    setError,
    notes,
    reset,
    record,
    read,
    analyze,
    cancel,
    playing,
    setPlaying,
    stop,
  }
}
