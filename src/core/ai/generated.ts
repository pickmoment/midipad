import type { Note, Section } from '../model'

// Moving an entire section preserves its timing. Edits to a note (including
// copying it with a new ID) invalidate its stamp and keep it on regeneration.
export function generatedSignature(note: Note, section: Pick<Section, 'start' | 'id'>) {
  return [
    note.start - section.start,
    note.pitch,
    note.duration,
    note.velocity,
    note.channel,
    note.releaseVelocity,
    note.id,
    section.id,
  ].join(':')
}

// Reserve the original position as well as the edited one. Otherwise a pitch
// or timing edit would reappear as two notes when the same part is regenerated.
export function occupiedSlots(notes: Note[], section: Section) {
  const slots = new Set<string>()
  for (const n of notes) {
    if (n.start >= section.start && n.start < section.end) slots.add(n.start + ':' + n.pitch)
    if (n.generated?.endsWith(':' + n.id + ':' + section.id)) {
      const [offset, pitch] = n.generated.split(':', 2)
      slots.add(section.start + Number(offset) + ':' + pitch)
    }
  }
  return slots
}
