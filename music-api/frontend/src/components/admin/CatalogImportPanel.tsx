import { useRef, useState } from 'react'
import { request } from '../../lib/api'
import CatalogFileInput from './CatalogFileInput'

type Report = {
  import: { id: number; status: string; total_releases: number; total_tracks: number; error_summary?: string }
  items: { id: number; release_title: string; status: string; release_id?: number; error_message?: string; validation_issues?: { message?: string; row?: number; path?: string }[] }[]
}

export default function CatalogImportPanel({ token, artist }: {
  token: string
  artist: { id: number; name: string } | null
}) {
  const [file, setFile] = useState<File | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [phase, setPhase] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  const [recoveryID, setRecoveryID] = useState('')

  async function run(execute: boolean) {
    if (lock.current || !artist || (!execute && !file)) return
    lock.current = true
    setError('')
    try {
      const headers = { Authorization: `Bearer ${token}` }
      if (execute) {
        const id = report?.import.id ?? Number(recoveryID)
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Enter a valid import ID.')
        setPhase('Importing validated catalog…')
        const completed = await request<Report['import']>(`/admin/catalog/imports/${id}/execute`, { method: 'POST', headers })
        setReport({ import: completed, items: [] })
      } else {
        setReport(null)
        setPhase('Creating import…')
        const created = await request<Report>('/admin/catalog/imports', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ artist_id: artist.id, original_filename: file!.name }),
        })
        setRecoveryID(String(created.import.id))
        const body = new FormData()
        body.append('package', file!)
        setPhase('Uploading ZIP and validating its contents…')
        const staged = await request<{ Import: Report }>(`/admin/catalog/imports/${created.import.id}/package`, {
          method: 'POST', headers, body,
        })
        setReport(staged.Import)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Catalog import failed.')
    } finally {
      lock.current = false
      setPhase('')
    }
  }

  return <section className="catalog-import" aria-label="Import catalog ZIP">
    <h3>Import catalog ZIP</h3>
    <p>{artist ? `Import releases for ${artist.name}.` : 'Select an artist below to begin.'}</p>
    <p>Include catalog.csv at the ZIP root, with audio and artwork at the paths listed in the CSV. Imported releases remain drafts.</p>
    <a href="/templates/catalog.csv" download>Download CSV template</a>
    <p>Replace the sample metadata and include artwork/cover.jpg and audio/track-01.wav, or change those paths in the template. Artwork must be at least 1000 × 1000 pixels.</p>
    <CatalogFileInput accept=".zip,application/zip" disabled={!artist || Boolean(phase)}
      onChange={event => {
        const selected = event.target.files?.[0]
        setReport(null)
        setFile(null)
        setError('')
        setRecoveryID('')
        if (!selected) return
        if (!/\.zip$/i.test(selected.name) || !selected.size || selected.size > 2 * 1024 ** 3) {
          setError('Select a nonempty ZIP no larger than 2 GiB. The server may enforce a lower limit.')
          return
        }
        setFile(selected)
      }} />
    {file && <p>{file.name} · {(file.size / 1024 ** 2).toFixed(1)} MiB</p>}
    <div className="catalog-import-actions">
      <button type="button" disabled={!file || !artist || Boolean(phase)} onClick={() => void run(false)}>Upload and validate ZIP</button>
      {report?.import.status === 'READY' && <button type="button" disabled={Boolean(phase)} onClick={() => void run(true)}>Import validated catalog</button>}
    </div>
    {phase && <div role="status"><p>{phase} Keep this page open.</p><progress aria-label={phase} /></div>}
    {error && <p className="error-text" role="alert">{error}</p>}
    {recoveryID && <p>Import ID: {recoveryID}. Keep this ID if the connection is interrupted.</p>}
    {report && <div className="catalog-import-report" aria-live="polite">
      <p>Status: {report.import.status} · {report.import.total_releases} releases · {report.import.total_tracks} tracks</p>
      {report.import.error_summary && <p className="error-text">{report.import.error_summary}</p>}
      {report.import.status === 'COMPLETED' && <p>Import completed. Review the draft releases before publishing.</p>}
      <ul>{report.items?.map(item => <li key={item.id}>
        {item.release_title}: {item.status}
        {item.release_id && <span> · Release ID {item.release_id}</span>}
        {item.error_message && <p>{item.error_message}</p>}
        {Array.isArray(item.validation_issues) && item.validation_issues.map((issue, index) =>
          <p key={index}>{issue.row ? `Row ${issue.row}: ` : ''}{issue.message}{issue.path ? ` (${issue.path})` : ''}</p>)}
      </li>)}</ul>
    </div>}
    <details>
      <summary>Resume an interrupted import</summary>
      <p>Enter the saved ID only after its ZIP passed validation. This retries execution of that existing import.</p>
      <input aria-label="Existing import ID" type="number" min="1" value={recoveryID} disabled={Boolean(phase)}
        onChange={event => { setRecoveryID(event.target.value); setReport(null) }} />
      <button type="button" disabled={!artist || !recoveryID || Boolean(phase)} onClick={() => void run(true)}>Resume import</button>
    </details>
  </section>
}
