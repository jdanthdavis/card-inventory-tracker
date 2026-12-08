import { useRegisterSW } from 'virtual:pwa-register/react'

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <p className="update" role="status">
      <span>A new version is ready.</span>
      <button type="button" onClick={() => updateServiceWorker(true)}>Reload</button>
    </p>
  )
}
