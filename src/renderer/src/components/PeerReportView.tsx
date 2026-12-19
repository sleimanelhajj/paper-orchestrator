import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { openReader } from '../reader-link'
import { panel, type PeerReport, type PriorPaper, type ReviewFinding, type Reviewer } from '../../../shared/peer'
import { findings, passages, verdictLabel } from './peer-model'

const reviewerName = (id: Reviewer): string => panel.find(p => p.id === id)!.name
const providerName = (provider: string): string => provider === 'chatgpt' ? 'ChatGPT' : 'Claude'

function SourceTitle({ paper }: { paper: PriorPaper }): JSX.Element {
  const doi = paper.doi?.trim()
  const link = doi && /^10\.\d{4,9}\/\S+$/i.test(doi)
    ? 'https://doi.org/' + doi.split('/').map(encodeURIComponent).join('/')
    : /^https:\/\/[a-z\d.-]+\//i.test(paper.url ?? '') ? paper.url : undefined
  return <div className="pr-title">
    <strong>{paper.title}</strong>
    <p>{[paper.year, paper.origin].filter(Boolean).join(' · ')}
      {link && <> · <a href={link} target="_blank" rel="noopener noreferrer">{doi ? 'DOI ' + doi : 'Open source'}</a></>}</p>
  </div>
}

function Comparison({ data, paper }: { data: NonNullable<ReviewFinding['comparison']>; paper?: PriorPaper }): JSX.Element {
  const page = /^page\s+(\d+)\b/i.exec(data.location)
  return <section className="pr-compare">
    <h4>{verdictLabel[data.verdict]}</h4>
    {paper && <SourceTitle paper={paper} />}
    <blockquote>{data.quote}<cite>{data.location}</cite></blockquote>
    {paper?.articleId && <button className="link" onClick={() => openReader(paper.articleId!, page ? Number(page[1]) : undefined)}>Open project paper</button>}
    <h5>What overlaps</h5><p>{data.overlap}</p>
    <h5>What differs</h5><p>{data.difference}</p>
  </section>
}

function Coverage({ report }: { report: PeerReport }): JSX.Element {
  const failures = report.search.filter(item => item.error)
  return <details className="card pr-coverage">
    <summary>
      <Search size={15} />Search record and sources
      <span>{report.screened} screened · {report.prior.length} compared{failures.length ? ' · ' + failures.length + ' failed searches' : ''}</span>
      <ChevronDown size={15} />
    </summary>
    {report.focus && <p><b>Review focus</b> · {report.focus}</p>}
    {report.opinions.map(o => <p key={o.reviewer}>
      <b>{reviewerName(o.reviewer)}</b> · {[providerName(o.provider), o.model, o.error ? 'Failed' : o.findings.length + ' findings'].filter(Boolean).join(' · ')}
    </p>)}
    {report.queries.length ? <p><b>Public queries</b> · {report.queries.join(' · ')}</p> : <p>Project papers only. No public indexes searched.</p>}
    {report.search.map((item, i) => <div key={i} className="pr-search-row">
      <strong>{item.index}</strong><span>{item.term}</span>
      {item.error ? <span className="pr-warn">{item.error}</span> : <span>{item.found} found</span>}
    </div>)}
    {report.prior.map((paper, i) => <details key={i}>
      <summary>{i + 1}. {paper.title}</summary>
      <SourceTitle paper={paper} />
      {paper.passages.map((passage, j) => <blockquote key={j}>{passage.text}<cite>{passage.location}</cite></blockquote>)}
    </details>)}
  </details>
}

export default function PeerReportView({ report }: { report: PeerReport }): JSX.Element {
  const entries = useMemo(() => findings(report.opinions), [report])
  const [filter, setFilter] = useState<Reviewer | ''>('')
  const [selected, setSelected] = useState(entries.at(0))
  const [pageNumber, setPageNumber] = useState(selected?.finding.page ?? report.draft.pages[0]?.number)
  const manuscript = useRef<HTMLDivElement>(null)
  const comments = useRef<HTMLDivElement>(null)
  const visible = entries.filter(entry => !filter || entry.opinion.reviewer === filter)
  const pages = report.draft.pages
  const index = Math.max(0, pages.findIndex(page => page.number === pageNumber))
  const page = pages[index]
  const ranges = useMemo(() => page && selected?.finding.page === page.number ? passages(page.text, selected.finding.quote) : [], [page, selected])
  const highest = (['close','partial','distinct'] as const).find(v => entries.some(e => e.finding.comparison?.verdict === v))
  const failedSearch = report.search.some(s => !!s.error)
  const discarded = report.opinions.reduce((n, o) => n + o.discarded, 0)
  const scrollTo = (area: HTMLDivElement | null, selector: string): void => {
    const target = area?.querySelector(selector)
    if (area) area.scrollTop = target ? area.scrollTop + target.getBoundingClientRect().top - area.getBoundingClientRect().top - 18 : 0
  }
  useLayoutEffect(() => { scrollTo(manuscript.current, 'mark') }, [page, selected])
  useLayoutEffect(() => { scrollTo(comments.current, '.pr-active') }, [selected, filter])

  return <>
    <section className="card pr-overview">
      <div>
        <h3>{highest === 'distinct' ? 'Possible distinction from the compared work' :
          highest ? verdictLabel[highest] + ' with prior work' : 'Novelty remains unconfirmed'}</h3>
        <p>{!report.prior.length ? 'No prior papers were available for comparison.' :
          !report.queries.length ? 'Comparison was limited to this project.' :
          failedSearch ? 'Some public searches failed. See the search record for details.' :
          'Comparisons cover only the retrieved passages.'} Check the full papers before drawing conclusions about novelty.</p>
      </div>
      {(['major', 'minor', 'strength'] as const).map(level => <div className="pr-count" key={level}>
        <strong>{entries.filter(entry => entry.finding.severity === level).length}</strong>
        <span>{level === 'strength' ? 'Strengths' : level === 'minor' ? 'Minor' : 'Major'}</span>
      </div>)}
    </section>
    {report.draft.truncated && <p className="pr-warn">Only the extracted portion of this manuscript was reviewed.</p>}
    {report.opinions.map(o => o.error && <p key={o.reviewer} className="alert" role="alert">
      {reviewerName(o.reviewer)} reviewer ({providerName(o.provider)}) failed. {o.error}
    </p>)}
    {discarded > 0 && <p className="pr-warn">{discarded} unverified {discarded === 1 ? 'finding was' : 'findings were'} omitted.</p>}
    <Coverage report={report} />
    <div className="pr-split">
      <section className="card pr-paper">
        <header className="pr-row">
          <h2>Manuscript</h2>
          <button className="desk-icon" disabled={index === 0} aria-label="Previous page" onClick={() => setPageNumber(pages[index - 1].number)}><ChevronLeft /></button>
          <select className="input" aria-label="Manuscript page" value={page?.number} onChange={e => setPageNumber(Number(e.target.value))}>
            {pages.map(p => <option key={p.number} value={p.number}>{p.label}</option>)}
          </select>
          <button className="desk-icon" disabled={index >= pages.length - 1} aria-label="Next page" onClick={() => setPageNumber(pages[index + 1].number)}><ChevronRight /></button>
        </header>
        {selected && selected.finding.page !== page?.number && <button className="link pr-back" onClick={() => setPageNumber(selected.finding.page)}>Return to highlighted passage</button>}
        {ranges.length > 1 && <p className="pr-warn">This wording occurs {ranges.length} times on this page. All exact matches are marked.</p>}
        <div className="pr-content" ref={manuscript} tabIndex={0} aria-label="Manuscript excerpt">
          {page && <>
            {ranges.map((range, i) => <Fragment key={range.start}>
              {page.text.slice(ranges[i - 1]?.end ?? 0, range.start)}
              <mark>{page.text.slice(range.start, range.end)}</mark>
            </Fragment>)}
            {page.text.slice(ranges.at(-1)?.end ?? 0)}
          </>}
        </div>
      </section>
      <section className="card pr-findings">
        <header role="group" aria-label="Filter reviewer">
          {(['', ...panel.map(p => p.id)] as const).map(id =>
            <button key={id} aria-pressed={filter === id} onClick={() => {
              const first = entries.find(e => !id || e.opinion.reviewer === id)
              setFilter(id); setSelected(first)
              if (first) setPageNumber(first.finding.page)
            }}>{id ? reviewerName(id) : 'All'} · {entries.filter(e => !id || e.opinion.reviewer === id).length}</button>)}
        </header>
        <div className="pr-scroll" ref={comments}>
          {!visible.length && <p className="pr-none">No verified findings for this selection. This does not establish novelty or accuracy.</p>}
          {visible.map(entry => {
            const { finding, opinion } = entry
            const chosen = selected === entry
            const target = pages.find(p => p.number === finding.page)
            return <article key={entries.indexOf(entry)} className={chosen ? 'pr-active' : ''}>
              <button className="pr-select" aria-pressed={chosen} onClick={() => {
                setSelected(entry); setPageNumber(finding.page)
                if (chosen && pageNumber === finding.page) scrollTo(manuscript.current, 'mark')
              }}>
                <span className="pr-row"><span className={'pr-level ' + finding.severity}>{finding.severity}</span>
                  {reviewerName(opinion.reviewer)} · {target?.label}
                </span>
                <strong>{finding.issue}</strong>
              </button>
              {chosen && <div className="pr-detail">
                <p className="pr-fine">{providerName(opinion.provider)}{opinion.model && ' · ' + opinion.model}</p>
                <blockquote>{finding.quote}</blockquote>
                {pageNumber === finding.page && !ranges.length && <p className="pr-warn">Could not locate this exact text in the extracted page.</p>}
                <h4>Reviewer recommendation</h4><p>{finding.action}</p>
                {finding.comparison && <Comparison data={finding.comparison} paper={report.prior[finding.comparison.paper - 1]} />}
              </div>}
            </article>
          })}
        </div>
      </section>
    </div>
  </>
}
