import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ChangeEvent } from 'react'
import { readEverything, replaceEverything } from '../db/backup'
import { BackupError, exportCsv, importCsv, oversoldNames, type BackupData } from '../domain/backup'
import { today } from '../domain/date'

const IMPORTED = 'imported'

function describe(data: BackupData): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const kind = (k: 'sale' | 'trade') => data.transactions.filter((t) => t.kind === k).length
  return [
    count(data.items.length, 'item'),
    count(kind('sale'), 'sale'),
    count(kind('trade'), 'trade'),
    count(data.shows.length, 'show'),
    count(data.expenses.length, 'expense'),
  ].join(', ')
}

/** Phones get the share sheet (Save to Files, email…); computers just download. */
async function deliver(file: File): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false // you closed the sheet
    }
  }
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name })
  link.click()
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}

export function Backup() {
  const current = useLiveQuery(readEverything)
  const [pending, setPending] = useState<{ name: string; data: BackupData } | null>(null)
  const [message, setMessage] = useState(() => {
    const done = sessionStorage.getItem(IMPORTED)
    return { text: done ? `Imported ${done}.` : '', failed: false }
  })
  const [busy, setBusy] = useState(false)

  const say = (text: string, failed = false) => {
    sessionStorage.removeItem(IMPORTED)
    setMessage({ text, failed })
  }

  async function onExport() {
    say('')
    try {
      const csv = exportCsv(await readEverything(), Date.now())
      const file = new File([csv], `card-inventory-${today()}.csv`, { type: 'text/csv' })
      if (await deliver(file)) say(`Exported ${file.name}. Check that it was saved somewhere off this phone.`)
    } catch {
      say('Could not export. Try again.', true)
    }
  }

  async function onChoose(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const file = input.files?.[0]
    // Lets the same file be chosen again after fixing it.
    input.value = ''
    if (!file) return
    setPending(null)
    say('')
    try {
      setPending({ name: file.name, data: importCsv(await file.text()) })
    } catch (error) {
      say(error instanceof BackupError ? `Nothing was changed. ${error.message}` : 'Could not read that file.', true)
    }
  }

  async function onReplace() {
    if (!pending || busy) return
    setBusy(true)
    try {
      await replaceEverything(pending.data)
      sessionStorage.setItem(IMPORTED, describe(pending.data))
      // Every screen starts over, so none keeps showing or re-saving old data.
      location.reload()
    } catch {
      say('Import failed. Nothing was changed.', true)
      setBusy(false)
    }
  }

  return (
    <div className="inventory backup">
      {message.text && (
        <p className={message.failed ? 'failure' : 'saved'} role={message.failed ? 'alert' : 'status'}>{message.text}</p>
      )}

      <h2>Export</h2>
      <p className="hint">Saves everything to one CSV file. {current && `On this phone: ${describe(current)}.`}</p>
      <button type="button" className="primary" onClick={onExport}>Export CSV</button>

      <h2>Import</h2>
      <p className="hint">
        Replaces everything on this phone with a backup. It does not merge, and unfinished purchases or trades are
        discarded.
      </p>
      <label className="file">
        Choose backup file
        <input type="file" accept=".csv,text/csv" onChange={onChoose} />
      </label>

      {pending && current && (
        <div className="confirm">
          <p><strong>{pending.name}</strong> has {describe(pending.data)}.</p>
          {oversoldNames(pending.data).length > 0 && (
            <p className="failure">
              More were sold than acquired for: {oversoldNames(pending.data).join(', ')}.
            </p>
          )}
          <p className="failure">It will replace what's here now: {describe(current)}.</p>
          <div className="buttons">
            <button type="button" onClick={() => setPending(null)}>Cancel</button>
            <button type="button" className="danger" onClick={onReplace} disabled={busy}>Replace everything</button>
          </div>
        </div>
      )}
    </div>
  )
}
