import { expect, it } from 'vitest'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { asReviewChapter, thesisContent } from '../src/engine/thesis-content'
import { fillLauDocx, fillLauXml } from '../src/engine/lau-word'
import { runTitle } from '../src/main/runs-core'
import { checkedDetails } from '../src/shared/thesis'
import type { Article, Claim } from '../src/shared/research'
import type { Chapter } from '../src/shared/studio'

const book = { id:'a', title:'Official publication', displayTitle:'Review A paper', year:2022,authors:['A. Student'], venue:'A journal' } as Article
const other = { ...book, id:'b', title:'Second study', year:2020 }
const a = {articleId:'a',location:'Page 3',text:'A passage from the first study.'}
const b = {articleId:'b',location:'Abstract',text:'An excerpt from the second study.'}
const claims:Claim[]=[
  {runId:'id',heading:'Comparing samples',text:'A comparison.',ids:['b','a'],passages:[b,a]},
  {runId:'id',heading:'Research gap',text:'The open question.',ids:['a'],passages:[a]}
]
const draft = asReviewChapter(claims,[book,other])
const chapters = [{title:'Chapter one: Introduction',body:'A & B < C [1]',sources:[a]},
  {title:'Literature review',...draft}] as Chapter[]
const content=thesisContent(chapters,[book,other])

it('imports a saved review in order, retains support and globally numbers only cited articles',()=>{
  expect(draft.body).toBe('## Comparing samples\n\nA comparison. [1, 2]\n\n## Research gap\n\nThe open question. [2]')
  expect(draft.sources).toEqual([b,a])
  expect(content.references[0]).toContain('Official publication')
  expect(content.references[0]).not.toContain('Review A paper')
  expect(content.references[1]).toContain('Second study')
  expect(content.references).toHaveLength(2)
  expect(content.blocks.map(x=>x.text)).toEqual(['Introduction','A & B < C [1]','Literature review','Comparing samples',
    'A comparison. [2, 1]','Research gap','The open question. [1]'])
  expect(()=>asReviewChapter(claims,[book])).toThrow(/missing/)
  expect(()=>thesisContent([{...chapters[0],body:'An unsupported claim [2]'}],[book])).toThrow(/Unmatched/)
  expect(()=>thesisContent([],[])).toThrow(/one chapter/)
})

it('uses headings from old runs only when the text matches and discloses missing passages',()=>{
  const legacy=asReviewChapter([{...claims[0],heading:undefined,passages:undefined}],[book,other],
    [{heading:'Restored theme',paragraphs:[{text:'A comparison.'}]}])
  expect(legacy.body).toContain('## Restored theme')
  expect(legacy.legacy).toBe(true)
  expect(legacy.sources.every(s=>s.text==='')).toBe(true)
})

const p=(text:string,props='')=>'<w:p><w:pPr>'+props+'</w:pPr><w:r><w:rPr><w:sz w:val="24"/></w:rPr><w:t>'+text+'</w:t></w:r></w:p>'
const front = '<w:p><w:pPr><w:sectPr><w:pgNumType w:fmt="lowerRoman"/></w:sectPr></w:pPr></w:p>'
const xml = '<w:document xmlns:w="urn:word"><w:body>'+p('LEBANESE AMERICAN UNIVERSITY')+p('Thesis Full Title Here')+
  p('Student Full Name')+p('Approval form signature')+p('TABLE OF CONTENTS')+
  '<w:sdt><w:sdtContent><w:p><w:r><w:instrText> TOC </w:instrText><w:t>Sample contents</w:t></w:r></w:p></w:sdtContent></w:sdt>'+
  front+p('CHAPTER ONE','<w:jc w:val="center"/>')+p('TITLE OF </w:t></w:r><w:r><w:t>CHAPTER ONE','<w:pStyle w:val="Heading1"/>')+
  p('Sample material is replaced completely.','<w:spacing w:line="480"/><w:ind w:firstLine="720"/>')+
  p('Example heading','<w:pStyle w:val="Heading2"/>')+
  p('REFERENCES / BIBLIOGRAPHY','<w:pStyle w:val="Heading1"/>')+p('Sample reference')+p('APPENDIX A')+p('Real appendix')+
  '<w:sectPr><w:pgNumType w:start="1"/></w:sectPr></w:body></w:document>'

it('fills the Word package from existing style runs and preserves untouched parts and sections',()=>{
  const files = {'word/document.xml':strToU8(xml),'word/styles.xml':strToU8('retained styles'),
    'word/settings.xml':strToU8('<w:settings></w:settings>'),'word/footer1.xml':strToU8('page numbering'),
    '[Content_Types].xml':strToU8('types'),'word/media/image1.png':new Uint8Array([2,3,5])}
  const template=zipSync(files),before=template.slice()
  const out=unzipSync(fillLauDocx(template,content,{title:'City & state',author:'A <B>'}))
  expect(before).toEqual(template)
  for(const name of ['word/styles.xml','word/media/image1.png','word/footer1.xml']) expect(out[name]).toEqual(files[name as keyof typeof files])
  const result=strFromU8(out['word/document.xml'])
  for(const value of [front,'A &lt;B&gt;','City &amp; state','Approval form signature','CHAPTER TWO','LITERATURE REVIEW','2.1 Comparing samples',
    'w:line="480"','w:val="Heading2"','A &amp; B &lt; C [1]','w:dirty="true"','Real appendix','w:start="1"','w:pageBreakBefore'])expect(result).toContain(value)
  expect(result).not.toMatch(/Sample (reference|material|contents)|TITLE OF CHAPTER/)
  expect(strFromU8(out['word/settings.xml'])).toContain('w:updateFields')
  expect(()=>fillLauXml(result,content,{})).toThrow(/fresh LAU/)
  expect(()=>fillLauDocx(strToU8('not a template'),content,{})).toThrow(/LAU/)
})

it('keeps user titles separate from folder naming and validates metadata',()=>{
  expect(runTitle('  A / B\n paper  ')).toBe('A / B paper')
  for(const x of [false,'',' '.repeat(10),'x'.repeat(221)])expect(()=>runTitle(x)).toThrow()
  expect(checkedDetails({author:' A ',school:''})).toEqual({author:'A'})
  expect(()=>checkedDetails({title:'x'.repeat(501)})).toThrow()
})
