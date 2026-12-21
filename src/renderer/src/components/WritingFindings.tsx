import { ArrowRight } from 'lucide-react'
import type { Chapter, WritingCheck, WritingIssue } from '../../../shared/studio'
import './writing-findings.css'

export function WritingFindings({ report, chapters, title, onChoose, single, dirty }: {
  report: WritingCheck; chapters: Chapter[]; title: string; onChoose: (issue: WritingIssue) => void
  single?: boolean; dirty?: boolean
}) {
  const stale = dirty || title!==report.title || chapters.length!==report.chapters.length ||
    chapters.some((c,i)=>c.id!==report.chapters[i]?.id || c.updatedAt!==report.chapters[i]?.updatedAt)
  const count = report.issues.length
  return <div className="writing-findings">
    <small>{new Date(report.createdAt).toLocaleString()} · {report.chapters.length} {single?'chapter':'chapters'} · {report.passages} linked passages</small>
    {stale && <p className="writing-stale" role="status">The draft has changed. Run another check for current feedback.</p>}
    {report.sampled && <p>Long chapters were sampled at the beginning, middle and end.</p>}
    <p>{report.summary}</p>
    <details open={!stale && count>0}>
      <summary>{count ? count+' suggested '+(count===1?'change':'changes') : 'No specific changes returned'}</summary>
      {report.issues.map((issue,i)=><article key={i}>
        <div><span data-major={issue.priority==='major'}>{issue.priority==='major'?'Priority':'Suggestion'}</span>
          <strong>{report.chapters.find(c=>c.id===issue.chapterId)?.title}</strong>
          {issue.local && <small>Document check</small>}</div>
        {issue.quote && <blockquote>“{issue.quote}”</blockquote>}
        <p><b>{issue.problem}</b> {issue.suggestion}</p>
        {!stale && <button className="link" onClick={()=>onChoose(issue)}>
          {single ? 'Use suggestion' : 'Open in Manuscript'} <ArrowRight size={13}/></button>}
      </article>)}
    </details>
    <small>Review the advice against your sources. Formatting, originality and university approval still need separate checks.</small>
  </div>
}
