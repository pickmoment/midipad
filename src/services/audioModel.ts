import { useEffect } from 'react'
import { create } from 'zustand'
import { modelUrl, weightsUrl } from '@/core/transcription/modelFiles'
import workerUrl from '@/workers/polyphony.worker.ts?worker&url'

// The production cache name is also used by the CacheOnly route in vite.config.ts.
// Vite's development server serves source modules instead of the bundled worker.
const cacheName = import.meta.env.PROD ? 'midipad-audio-ai' : 'midipad-audio-ai-dev'
const files = [workerUrl, modelUrl, weightsUrl].map((path) => new URL(path, location.href).href)
type Status =
  'checking' | 'absent' | 'outdated' | 'installed' | 'installing' | 'removing' | 'unavailable'
const useStore = create(() => ({ status: 'checking' as Status, size: 0, error: '' }))
const set = useStore.setState
let revision = 0

async function installation(): Promise<{ status: Status; size: number }> {
  const empty = { status: 'absent' as const, size: 0 }
  if (!(await caches.has(cacheName))) return empty
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  if (!keys.length) return empty
  const valid = new Set<string>()
  let size = 0
  for (const key of keys) {
    const response = await cache.match(key)
    if (!response?.ok) continue
    const bytes = (await response.blob()).size
    size += bytes
    if (bytes && !response.headers.get('Content-Type')?.includes('text/html')) valid.add(key.url)
  }
  // A changed build or partial browser eviction must not silently trigger a download.
  return { status: files.every((url) => valid.has(url)) ? 'installed' : 'outdated', size }
}

async function refresh() {
  const { status } = useStore.getState()
  if (status === 'installing' || status === 'removing') return
  const current = ++revision
  try {
    const local = await installation()
    if (revision === current) set({ ...local, error: '' })
  } catch {
    if (revision === current)
      set({
        status: 'unavailable',
        size: 0,
        error: '이 브라우저에서 모델을 저장할 수 없습니다. HTTPS 연결과 저장 권한을 확인해 주세요.',
      })
  }
}

export function useAudioModel(check = true) {
  useEffect(() => {
    if (!check) return
    void refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [check])
  return useStore()
}

export async function installModel() {
  const { status } = useStore.getState()
  if (status !== 'absent' && status !== 'outdated') return
  revision++
  set({ status: 'installing', error: '' })
  try {
    const cache = await caches.open(cacheName)
    // addAll commits all three responses together. Bypass the HTTP cache so
    // removing this dedicated cache removes the downloaded copy.
    await cache.addAll(
      files.map(
        (url) =>
          new Request(url, {
            cache: 'no-store',
            headers: { 'X-MidiPad-Install': '1' },
          }),
      ),
    )
    for (const key of await cache.keys()) {
      if (!files.includes(key.url)) await cache.delete(key)
    }
    const local = await installation()
    if (local.status !== 'installed') throw Error()
    set(local)
  } catch {
    set({ status, error: '설치하지 못했습니다. 인터넷 연결과 저장 공간을 확인하고 다시 시도해 주세요.' })
  }
}

export async function removeModel() {
  const { status } = useStore.getState()
  if (status !== 'installed' && status !== 'outdated') return
  revision++
  set({ status: 'removing', error: '' })
  try {
    await caches.delete(cacheName)
    set({ status: 'absent', size: 0 })
  } catch {
    set({ status, error: '모델을 삭제하지 못했습니다. 브라우저의 저장 권한을 확인해 주세요.' })
  }
}

export async function createPolyphonyWorker() {
  // Storage can be evicted or cleared in another tab while the dialog is open.
  await refresh()
  if (useStore.getState().status !== 'installed') return
  return new Worker(workerUrl, { type: 'module' })
}
