import { useLayoutEffect, useRef, useState } from 'react'
import { Database, Settings2, X } from 'lucide-react'
import { INDEX_GROUPS, INDEX_IDS, INDEX_NAMES } from '../../../shared/indexes'

function ChooseIndexes({ ids, close, apply }: { ids: string[]; close: () => void; apply: (ids: string[]) => void }): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(ids)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="source-picker index-dialog" ref={ref} aria-label="Search sources" onCancel={close}>
    <header><div><h2>Search sources</h2><p>Choose where to send academic search terms.</p></div>
      <button type="button" className="btn sm ghost" aria-label="Close search sources" onClick={close}><X size={16}/></button>
    </header>
    <div className="index-options">
      <div className="index-shortcuts">
        <button type="button" className="link" onClick={() => setSelected(INDEX_IDS)}>Select all</button>
        <button type="button" className="link" onClick={() => setSelected([])}>Clear selection</button>
      </div>
      {INDEX_GROUPS.map(group => {
        const keys = Object.keys(group.items)
        return <fieldset key={group.name}>
          <legend>{group.name}</legend>
          <div>{keys.map(id => <label key={id}><input type="checkbox" checked={selected.includes(id)}
            onChange={e => setSelected(e.target.checked ? [...selected, id] : selected.filter(key => key !== id))} />
            {INDEX_NAMES[id]}</label>)}</div>
        </fieldset>
      })}
      <p>Europe PMC provides the bioRxiv, medRxiv and other preprint searches. Preprints may still be awaiting peer review.</p>
      <p>When downloads are on, the app can also check paper identifiers with open repositories and publishers. Availability varies.</p>
    </div>
    <footer><span role="status">{selected.length} of {INDEX_IDS.length} selected</span>
      <button type="button" className="btn" onClick={close}>Cancel</button>
      <button type="button" className="btn primary" disabled={!selected.length} onClick={() => apply(selected)}>Apply</button>
    </footer>
  </dialog>
}

export default function IndexPicker({ value = INDEX_IDS, onChange }: {
  value?: string[]; onChange: (ids?: string[]) => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const all = value.length === INDEX_IDS.length
  return <>
    <button type="button" className="index-button" aria-label="Choose search sources" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Database size={17}/><span>Search sources<small>{all ? 'All sources · including bioRxiv and medRxiv' :
        value.length <= 3 ? value.map(id => INDEX_NAMES[id]).join(', ') : value.length + ' sources selected'}</small></span><Settings2 size={17}/>
    </button>
    {open && <ChooseIndexes ids={value} close={() => setOpen(false)} apply={ids => {
      onChange(ids.length === INDEX_IDS.length ? undefined : ids)
      setOpen(false)
    }}/>}
  </>
}
