import type { MidiEvent } from 'midi-file'
import { clamp } from '../model'
// midi-file exposes MIDI text as a string of individual bytes. Keep the raw
// bytes in source for legacy encodings and decode only the editable name.
export function displayName(raw: string) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))
  } catch {
    return raw
  }
}

export function midiText(text: string) {
  return Array.from(new TextEncoder().encode(text), (n) => String.fromCharCode(n)).join('')
}

export const bpmOf = (micros: number) => Math.round(60_000_000_000 / micros) / 1000
export const microsOf = (bpm: number) => clamp(Math.round(60_000_000 / bpm), 1, 0xffffff)
export const isMusicTrack = (events: MidiEvent[]) =>
  events.some((e) => 'channel' in e && e.type !== 'channelPrefix')
