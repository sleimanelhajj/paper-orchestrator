import { expect, it } from 'vitest'
import { locationFor, matchingTools, sections, utilities } from '../src/renderer/src/navigation'
import { lau, milestones, missingChapters, thesisChapters } from '../src/shared/thesis'

it('keeps the outline optional and avoids duplicate chapters or invented university links', () => {
  expect(missingChapters([])).toEqual(thesisChapters)
  expect(missingChapters([' CHAPTER ONE: INTRODUCTION ', '2. Literature Review', 'Results'])).toEqual([
    'Methodology', 'Discussion', 'Conclusion'
  ])
  expect(missingChapters([...thesisChapters])).toEqual([])
  expect(new Set(milestones.map(([key]) => key)).size).toBe(milestones.length)
  for (const url of Object.values(lau)) expect(new URL(url).origin).toBe('https://libraries.lau.edu.lb')
  expect(lau.template).toMatch(/\.docx$/)
})

it('keeps primary destinations distinct from utilities and groups each tool once', () => {
  expect(sections.map(({ title }) => title)).toEqual([
    'Home', 'Library', 'Literature review', 'Research assistant', 'Write paper', 'Review paper'
  ])
  expect(sections.map(section => section.pages.map(([id]) => id))).toEqual([
    ['dashboard', 'runs'], ['library', 'notebook', 'references'], ['review', 'matrix', 'gaps'],
    ['copilot', 'chat'], ['new', 'thesis', 'writer', 'skills'], ['peer']
  ])
  expect(utilities.map(([id]) => id)).toEqual(['setup', 'settings', 'help'])
  for (const [id] of utilities) expect(locationFor(id).section).toBeUndefined()
})

it('highlights the parent page for details and direct links', () => {
  expect(locationFor('run')).toEqual(locationFor('runs'))
  expect(locationFor('home')).toEqual(locationFor('dashboard'))
  expect(locationFor('notebook').section?.title).toBe('Library')
  expect(locationFor('chat').section?.title).toBe('Research assistant')
  expect(matchingTools('citation check')).toEqual([])
})

it('finds both section names and individual tools in quick search', () => {
  expect(matchingTools('pdf reader')[0][0]).toBe('notebook')
  expect(matchingTools('LAU')[0][0]).toBe('thesis')
  expect(matchingTools('contradictions')[0][0]).toBe('copilot')
  for (const section of sections) {
    expect(matchingTools(section.title.toLowerCase())[0][0]).toBe(section.pages[0][0])
    for (const [id, title] of section.pages) {
      expect(matchingTools(title.toLowerCase())[0][0]).toBe(id)
    }
  }
})
