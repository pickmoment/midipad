import { create } from 'zustand'
import type { PromptOptions } from '@/core/ai/prompt'
import { open } from '@/stores/playback'

export type Tab = 'generate' | 'import' | 'guide'
export const useDraft = create(() => ({
  tab: 'generate' as Tab,
  scope: 0,
  options: null as PromptOptions | null,
  raw: '',
}))

export function importText(raw: string) {
  useDraft.setState({ raw, tab: 'import' })
  open('ai')
}
