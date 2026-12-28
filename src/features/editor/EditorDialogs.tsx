import { useEditor } from '@/stores/editor'
import CommandPalette from './CommandPalette'
import NoteDialogs from './NoteDialogs'
import GridDialogs from './GridDialogs'

export default function EditorDialogs() {
  const dialog = useEditor((s) => s.dialog)
  if (dialog === 'commands') return <CommandPalette />
  if (dialog === 'edit' || dialog === 'note') return <NoteDialogs />
  return <GridDialogs />
}
