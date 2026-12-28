import { useEffect, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'
export function useUpdate() {
  const [update, setUpdate] = useState<null | (() => void)>(null)
  useEffect(() => {
    if (import.meta.env.PROD) {
      const refresh = registerSW({
        onNeedRefresh() {
          setUpdate(() => () => refresh(true))
        },
      })
    }
  }, [])
  return update
}
