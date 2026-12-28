import { createRoot } from 'react-dom/client'
import { loadCurrent } from '@/services/storage'
import { demo } from '@/core/demo'
import { useProject, initialProject } from '@/stores/project'
import App from '@/app/App'

async function start() {
  const project = await loadCurrent()
  useProject.setState(initialProject(project ?? demo()))
  createRoot(document.getElementById('root')!).render(<App />)
}
start()
