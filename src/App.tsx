import { useCallback, useEffect, useState } from 'react'
import { AddItemForm } from './components/AddItemForm'
import { Backup } from './components/Backup'
import { BulkPurchase } from './components/BulkPurchase'
import { Choices } from './components/Choices'
import { Inventory } from './components/Inventory'
import { RecentItems } from './components/RecentItems'
import { Rules } from './components/Rules'
import { Summary } from './components/Summary'
import { Sell } from './components/Sell'
import { Trade } from './components/Trade'
import { UpdatePrompt } from './components/UpdatePrompt'
import type { Settings } from './db/db'
import { loadSettings } from './db/items'

const SCREENS = [
  { value: 'add', label: 'Add' },
  { value: 'bulk', label: 'Bulk' },
  { value: 'inventory', label: 'Inventory' },
  { value: 'sell', label: 'Sell' },
  { value: 'trade', label: 'Trade' },
  { value: 'summary', label: 'Summary' },
  { value: 'backup', label: 'Backup' },
  { value: 'rules', label: 'Rules' },
] as const

export function App() {
  const [screen, setScreen] = useState<(typeof SCREENS)[number]['value']>(() =>
    sessionStorage.getItem('imported') ? 'backup' : 'add',
  )
  const [settings, setSettings] = useState<Settings>()
  const [unavailable, setUnavailable] = useState(false)

  const refreshSettings = useCallback(() => {
    loadSettings().then(setSettings, () => setUnavailable(true))
  }, [])

  useEffect(() => {
    refreshSettings()
    // Asks the browser not to evict our data when storage runs low.
    navigator.storage?.persist?.().catch(() => {})
  }, [refreshSettings])

  return (
    <>
      <header>
        <h1>Card inventory</h1>
        <Choices label="Screen" options={SCREENS} value={screen} onChange={setScreen} />
      </header>
      <main>
        <UpdatePrompt />
        {unavailable && (
          <p className="failure" role="alert">
            This browser won't let the app store data. Private browsing is a common cause.
          </p>
        )}
        {settings && (
          <>
            {/* Both stay mounted, so switching screens keeps what you typed. */}
            <div hidden={screen !== 'add'}>
              <AddItemForm initial={settings} onSaved={refreshSettings} />
              <RecentItems />
            </div>
            <div hidden={screen !== 'bulk'}>
              <BulkPurchase initial={settings} onSaved={refreshSettings} />
            </div>
            <div hidden={screen !== 'inventory'}>
              <Inventory />
            </div>
            <div hidden={screen !== 'sell'}>
              <Sell />
            </div>
            <div hidden={screen !== 'trade'}>
              <Trade initial={settings} onSaved={refreshSettings} />
            </div>
            <div hidden={screen !== 'summary'}>
              <Summary />
            </div>
            <div hidden={screen !== 'backup'}>
              <Backup />
            </div>
            <div hidden={screen !== 'rules'}>
              <Rules />
            </div>
          </>
        )}
      </main>
    </>
  )
}
