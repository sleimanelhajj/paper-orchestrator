import { expect, it } from 'vitest'
import { locationFor, matchingTools, sections, utilities } from '../src/renderer/src/navigation'

it('keeps primary destinations distinct from utilities and groups each tool once', () => {
  expect(sections.map(({ title }) => title)).toEqual([
    'Home', 'Library', 'Literature review', 'Research assistant', 'Write paper', 'Review paper'
  ])
  expect(sections.map(section => section.pages.map(([id]) => id))).toEqual([
    ['dashboard', 'runs'], ['library', 'notebook', 'references'], ['review', 'matrix', 'gaps'],
    ['copilot', 'chat', 'verify'], ['new', 'writer', 'skills'], ['peer']
  ])
  expect(utilities.map(([id]) => id)).toEqual(['setup', 'settings', 'help'])
  for (const [id] of utilities) expect(locationFor(id).section).toBeUndefined()
})

it('highlights the parent page for details and direct links', () => {
  expect(locationFor('run')).toEqual(locationFor('runs'))
  expect(locationFor('home')).toEqual(locationFor('dashboard'))
  expect(locationFor('notebook').section?.title).toBe('Library')
  expect(locationFor('verify').section?.title).toBe('Research assistant')
})

it('finds both section names and individual tools in quick search', () => {
  expect(matchingTools('pdf reader')[0][0]).toBe('notebook')
  expect(matchingTools('contradictions')[0][0]).toBe('copilot')
  for (const section of sections) {
    expect(matchingTools(section.title.toLowerCase())[0][0]).toBe(section.pages[0][0])
    for (const [id, title] of section.pages) {
      expect(matchingTools(title.toLowerCase())[0][0]).toBe(id)
    }
  }
})
