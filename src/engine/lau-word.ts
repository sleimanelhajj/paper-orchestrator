import { DomUtils, parseDocument } from 'htmlparser2'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { checkedDetails, type ThesisDetails } from '../shared/thesis'
import type { thesisContent } from './thesis-content'

type Element = ReturnType<typeof DomUtils.getElementsByTagName>[number]
type Content = ReturnType<typeof thesisContent>
const mb = 1024 * 1024
const invalid = 'Choose a fresh LAU Word template with the sample chapters and References heading. Your file has not been changed.'
const escape = (s: string) => s.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const names = 'ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE THIRTEEN FOURTEEN FIFTEEN SIXTEEN SEVENTEEN EIGHTEEN NINETEEN TWENTY'.split(' ')
const child = (p: Element | undefined, tag:string) => p && DomUtils.getElementsByTagName('w:' + tag, p.children, false)[0]
const inside = (p: Element, tag:string) => DomUtils.getElementsByTagName('w:' + tag, p.children)
const content = (p: Element) => inside(p,'t').map(t => DomUtils.textContent(t)).join('').replace(/\s+/g,' ').trim()

/** Reuse Word's actual paragraph and character properties. Slice unmodified
 * nodes from the XML so the signed-form drawings, relationships and unknown
 * Word extensions do not pass through a lossy HTML serializer. */
export function fillLauXml(xml: string, data: Content, details: ThesisDetails): string {
  if (xml.includes('<!DOCTYPE')) throw new Error(invalid)
  const doc = parseDocument(xml, { xmlMode:true, withStartIndices:true, withEndIndices:true })
  const body = DomUtils.getElementsByTagName('w:body',doc.children)[0]
  if (!body) throw new Error(invalid)
  const els = body.children.filter((x): x is Element => x.type === 'tag')
  const raw = (p?:Element) => p ? xml.slice(p.startIndex!,p.endIndex!+1) : ''
  const texts = els.map(content)
  const find = (re: RegExp, after = -1) => texts.findIndex((t,i) => i>after && els[i].name==='w:p' && re.test(t))
  const first = find(/^chapter\s+(?:one|1)$/i)
  const title = find(/^title of chapter (?:one|1)$/i,first)
  const ref = find(/^references\s*\/\s*bibliography$|^references$|^bibliography$/i,title)
  const back = find(/^appendix\s*\/\s*appendices$|^appendix\b|^appendices$|^glossary of terms$/i, ref)
  const end = els.map(el=>el.name).lastIndexOf('w:sectPr')
  if (!texts.slice(0,first).some(t => /lebanese american university/i.test(t)) || first<1 ||
    title<=first || title>first+4 || ref<=title || end<=ref || els.slice(first,ref).some(el=>inside(el,'sectPr').length))
    throw new Error(invalid)
  const sample = els.slice(title+1,ref)
  const normal = sample.find(x => x.name === 'w:p' && content(x).length>20 && !child(child(x,'pPr'),'pStyle') && !inside(x,'drawing').length)
  if (!normal) throw new Error(invalid)
  const heading = (level: number) => sample.find(x=>child(child(x,'pPr'),'pStyle')?.attribs['w:val'] === 'Heading'+level)
  const h2 = heading(2), h3 = heading(3)
  function para(source: Element | undefined, value: string, extra = '', fallbackStyle = '') {
    const r = source && inside(source,'r').find(x => child(x,'t'))
    const rpr = raw(child(r,'rPr'))
    const props = raw(child(source,'pPr')).replace(/^<w:pPr\b[^>]*>|<\/w:pPr>$/g,'') || fallbackStyle
    const p = props.replace(/^(<w:pStyle\b[^>]*\/>)?/, s=>s+extra)
    return '<w:p><w:pPr>'+p+'</w:pPr><w:r>'+rpr+'<w:t xml:space="preserve">'+escape(value)+'</w:t></w:r></w:p>'
  }
  // Use real style-bearing slots, even when Word split the prompt across runs.
  const parts = els.slice(0,first).map(e=>raw(e))
  const clear = (a:number,b:number) => { for(let i=a;i<b;++i) if(!inside(els[i],'sectPr').length) parts[i]='' }
  const abstract = find(/^abstract$/i)
  const contents = find(/^table of contents$/i)
  const toc = els.findIndex((p,i)=>i>contents && i<first && inside(p,'instrText').some(n=>/^\s*TOC\b/.test(DomUtils.textContent(n))))
  const front = checkedDetails(details)
  for (let i=0;i<first;++i) {
    if (els[i].name!=='w:p' || inside(els[i],'sectPr').length || inside(els[i],'drawing').length) continue
    const t = texts[i]
    let next: string | undefined
    if (/^thesis full title/i.test(t)) next = front.title
    if (/^(student|your) full name$/i.test(t)) next = front.author || '[Full name]'
    if (/^for the degree of master of .*(?:…|\.{3})/i.test(t)) next = 'for the degree of ' + (front.degree?.replace(/^for the degree of\s+/i,'') || '[Degree and program]')
    if (/^your school full name$/i.test(t)) next = front.school || '[School]'
    if (/^month year of defense$/i.test(t)) next = front.defense || '[Defense month and year]'
    if (/^©\s*\d{4}$/i.test(t)) next='© ' + (front.defense?.match(/\d{4}/)?.[0] ?? new Date().getFullYear())
    if (/^the abstract summarizes/i.test(t)) next=front.abstract || '[Add your abstract]'
    if (/^keywords:\s*keywords are/i.test(t)) next='Keywords: ' + (front.keywords || '[Add keywords]')
    if (i<abstract && /^\((the student.s name|this (optional )?page is not numbered)/i.test(t)) next=''
    if (/^\(abstract text here/i.test(t)) next=''
    if (next !== undefined) parts[i] = next.split(/\r?\n/).map(line=>para(els[i],line)).join('')
  }
  const dedication = find(/^dedication$/i)
  const acknowledgment = find(/^acknowledg(e)?ments?$/i)
  for (const [start, match, value] of [
    [dedication,/^a dedication is an honorific/i,front.dedication],
    [acknowledgment,/^this optional section is traditionally/i,front.acknowledgment]
  ] as const) {
    if(start<0 || start>abstract) continue
    const example = find(match,start)
    const stop = els.findIndex((p,i)=>i>start && i<abstract && inside(p,'br').some(b=>b.attribs['w:type']==='page'))
    if(example<=start || example>=stop) continue
    clear(value ? start+1 : start,stop+1)
    if(value) parts[example]=value.split(/\r?\n/).map(s=>para(els[example],s)).join('')+raw(els[stop])
  }
  if(toc>=0) {
    // Keep the live contents field. A cached TOC from the examples would show false pages.
    const table = '<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>' +
      '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>' +
      '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Update this table in Word to show page numbers.</w:t></w:r>' +
      '<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
    const sdt = child(els[toc],'sdtContent')
    if(sdt) parts[toc]=parts[toc].replace(raw(sdt),'<w:sdtContent>'+table+'</w:sdtContent>')
    else if (els[toc].name==='w:p') {
      let stop=toc,depth=0
      do {
        for(const f of inside(els[stop],'fldChar')) {
          if(f.attribs['w:fldCharType']==='begin') depth++
          if(f.attribs['w:fldCharType']==='end') depth--
        }
        stop++
      } while(depth>0 && stop<first)
      if(depth!==0) throw new Error(invalid)
      clear(toc,stop); parts[toc]=table
    }
    const list=find(/^list of tables$/i,toc)
    if(list>toc && list<first && texts.slice(list,first).some(t=>/Lebanon.s 10 Largest Cities/i.test(t)) &&
      texts.slice(list,first).some(t=>/New Normal Leadership/i.test(t))) clear(list,first)
  }
  const page='<w:pageBreakBefore/>', keep='<w:keepNext/>'
  let section=0, sub=0
  for(const block of data.blocks) {
    const {number:n,text}=block
    switch(block.type) {
      case 'chapter':
        section=0; sub=0
        parts.push(para(els[first],'CHAPTER '+(names[n] ?? n),keep+(n>1?page:'')),para(els[title],text.toUpperCase(),keep))
        break
      case 'section':
        sub=0; section++
        parts.push(para(h2,n+'.'+section+' '+text.replace(/^\d+\.\d+\s+/,''),keep,'<w:pStyle w:val="Heading2"/>'))
        break
      case 'subsection':
        section ||= 1
        parts.push(para(h3,n+'.'+section+'.'+(++sub)+' '+text.replace(/^\d+\.\d+\.\d+\s+/,''),keep,'<w:pStyle w:val="Heading3"/>'))
        break
      default: parts.push(para(normal,text))
    }
  }
  parts.push(para(els[ref],'REFERENCES',keep+page))
  for (const line of data.references) parts.push(para(normal,line).replace(/<w:ind\b[^>]*\/>/,'<w:ind w:left="634" w:hanging="634"/>'))
  // Preserve non-example appendices and custom back matter.
  const example = back>ref && /^appendix\s*\/\s*appendices$/i.test(texts[back]) &&
    texts.slice(back,end).some(t=>/^APPENDIX A:\s*SURVEY$/i.test(t)) && texts.slice(back,end).some(t=>/^APPENDIX B:\s*IRB APPROVAL/i.test(t))
  if(back>ref && !example) parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>', ...els.slice(back,end).map(e=>raw(e)))
  parts.push(raw(els[end]))
  return xml.slice(0,els[0].startIndex!)+parts.join('')+xml.slice(els[end].endIndex!+1)
}

export function fillLauDocx(file: Uint8Array, data: Content, details: ThesisDetails): Uint8Array {
  if (!file.length || file.length>64*mb) throw new Error(invalid)
  let total=0, entries=0
  let parts
  try {
    parts=unzipSync(file,{filter: f=>{
      total+=f.originalSize
      if(total>128*mb || ++entries>3000 || /(^|[\\/])\.\.([\\/]|$)|^([\\/]|[a-z]:)|vbaProject\.bin$|^_xmlsignatures/i.test(f.name)) throw new Error(invalid)
      return true
    }})
  } catch { throw new Error(invalid) }
  const doc=parts['word/document.xml']
  if(!doc || doc.length>12*mb || !parts['word/styles.xml'] || !parts['[Content_Types].xml']) throw new Error(invalid)
  parts['word/document.xml']=strToU8(fillLauXml(strFromU8(doc),data,details))
  const cfg=parts['word/settings.xml']
  if(cfg) {
    const settings=strFromU8(cfg).replace(/<w:updateFields\b[^>]*\/>/g,'')
    parts['word/settings.xml']=strToU8(settings.replace('</w:settings>','<w:updateFields w:val="true"/></w:settings>'))
  }
  return zipSync(parts,{level:5})
}
