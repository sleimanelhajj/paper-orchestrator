import { useState } from 'react'
import type { SourceOptions } from '../../../shared/ipc'
import { Icon } from './ui'

export default function SourceControls({ value, onChange, limit = 20 }: {
  value: SourceOptions; onChange: (next: SourceOptions) => void; limit?: number
}): JSX.Element {
  const [error, setError] = useState('')
  const files = value.localPdfs ?? []
  const max = Math.min(20, limit)
  const add = async (): Promise<void> => {
    setError('')
    try {
      const paths = await window.api.pickPdfs()
      const next = [...new Set([...files, ...paths])]
      if (next.length > max) return setError('Choose up to ' + max + ' PDF files for this run.')
      onChange({ ...value, localPdfs: next })
    } catch { setError('Could not open the PDF picker.') }
  }
  return (
    <section className="sources" aria-label="Paper sources">
      <h3>Paper sources</h3>
      <label className="option-line">
        <input type="checkbox" checked={!!value.downloadPdfs} onChange={e => onChange({ ...value, downloadPdfs: e.target.checked })} />
        Download and analyze open PDFs
      </label>
      <p className="hint">{value.downloadPdfs
        ? 'Saves copies in Library. Uses abstracts if a PDF is unavailable. Reading PDFs uses more of your AI plan.'
        : 'Web searches use abstracts only. Attached PDFs are still analyzed.'}</p>
      <label className="option-line">
        <input type="checkbox" checked={!!value.openAccessOnly} onChange={e => onChange({ ...value, openAccessOnly: e.target.checked })} />
        Only open-access web results
      </label>
      <div className="attach-row">
        <button className="btn sm" type="button" onClick={() => void add()} disabled={files.length >= max}><Icon name="plus" />Add PDFs</button>
        <span className="hint">{files.length ? files.length + ' attached' : 'Optional · up to 25 MB each'}</span>
      </div>
      {files.map(file => <div key={file} className="attached">
        <Icon name="file" /><span title={file}>{file.split(/[\\/]/).pop()}</span>
        <button type="button" className="link" onClick={() => { setError(''); onChange({ ...value, localPdfs: files.filter(f => f !== file) }) }}>Remove</button>
      </div>)}
      {!!files.length && <p className="hint">Attached papers count toward the source limit and are included regardless of web filters. Only add files you can share with your provider.</p>}
      {(files.length > max || error) && <p className="alert" role="alert">{files.length > max ? 'Remove extra PDFs or raise the source limit.' : error}</p>}
    </section>
  )
}
