export const lau = {
  template: 'https://libraries.lau.edu.lb/files/Thesis%20Template.docx',
  support: 'https://libraries.lau.edu.lb/research-support/research-basics/thesis-support.php',
  example: 'https://libraries.lau.edu.lb/files/Thesis%20Template03102026.pdf',
  formatting: 'https://libraries.lau.edu.lb/images/Thesis_Formatting_Guidelines.pdf',
  numbering: 'https://libraries.lau.edu.lb/files/Adding_different_page_numbers_to_different_sections_of_a_thesis.pdf',
  rules: 'https://libraries.lau.edu.lb/files/LAU_Master_Thesis_Guidelines.pdf'
} as const

export const thesisChapters = ['Introduction', 'Literature review', 'Methodology', 'Results', 'Discussion', 'Conclusion'] as const
export function missingChapters(existing: string[]): string[] {
  const normalize = (title: string) => title.trim().toLowerCase().replace(/^(?:chapter\s+)?(?:\d+|one|two|three|four|five|six)[.\s:–-]+/i, '').trim()
  const titles = new Set(existing.map(normalize))
  return thesisChapters.filter(t => !titles.has(normalize(t)))
}

export const milestones = [
  ['title', 'Title page', 'Check your title, name, degree, school and defense month and year. Hide the page number.'],
  ['approval', 'Thesis approval form', 'Fill in student, program, advisor and committee details using the current LAU form.'],
  ['release', 'Copyright release', 'Enter your name, sign and date the release form. The separate copyright page is optional.'],
  ['integrity', 'Plagiarism policy statement', 'Check citations and permissions, then sign and date your own declaration.'],
  ['abstract', 'Abstract and keywords', 'Include your full name, thesis title and at least five keywords, each starting with a capital letter.'],
  ['contents', 'Contents and lists', 'Update headings and page numbers. Include lists of tables, figures, symbols or abbreviations as applicable.'],
  ['chapters', 'Main chapters', 'Start with an introduction. Begin each chapter on a fresh page and follow the structure agreed with your advisor.'],
  ['references', 'References and appendices', 'Use one citation style. Put references before any appendices and include ethics documentation where applicable.'],
  ['layout', 'Page layout and numbering', 'Check 2.5 cm margins, 1.5 or double body spacing and bottom-centered numbers. Use Roman numerals for preliminary pages and start Chapter 1 at 1.'],
  ['final', 'Final review', 'Check the PDF against the latest LAU guidance. Confirm submission requirements with your advisor and the Archives Unit.']
] as const

export type ThesisKey = typeof milestones[number][0]
export const thesisFields = {
  title: 'Thesis title', author: 'Full name', degree: 'Degree and program', school: 'School',
  defense: 'Defense month and year', abstract: 'Abstract', keywords: 'Keywords',
  dedication: 'Dedication', acknowledgment: 'Acknowledgment'
}
export type ThesisDetails = Partial<Record<keyof typeof thesisFields, string>>
export interface ThesisState { checked: ThesisKey[]; file?: string; details?: ThesisDetails }
export type ThesisAction = { type: 'check'; key: ThesisKey; checked: boolean } | { type: 'link' } | { type: 'unlink' }
  | { type: 'details'; details: ThesisDetails }
export function checkedDetails(input: ThesisDetails): ThesisDetails {
  const out: ThesisDetails = {}
  for (const key of Object.keys(thesisFields) as (keyof ThesisDetails)[]) {
    const value = input?.[key]
    if (value == null) continue
    const limit = ['abstract', 'dedication', 'acknowledgment'].includes(key) ? 12000 : 500
    if (typeof value !== 'string' || value.length > limit) throw new Error('Check the length of ' + thesisFields[key] + '.')
    if (value.trim()) out[key] = value.trim()
  }
  return out
}
export function isReviewTitle(title: string): boolean {
  return !missingChapters([title]).includes('Literature review') || /^(related work|review of (the )?literature)$/i.test(title.trim())
}
export const validKey = (value: unknown): value is ThesisKey => milestones.some(([key]) => value === key)
