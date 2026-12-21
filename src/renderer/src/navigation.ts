import {
  Activity, BookOpenText, Boxes, CircleHelp, FileCheck2, FilePenLine, FileSearch,
  GraduationCap, LayoutDashboard, LibraryBig, Lightbulb, MessagesSquare, NotebookPen, Plug, Quote, ScrollText,
  Settings2, Sparkles, TableProperties, type LucideIcon
} from 'lucide-react'
import type { Screen } from './store'

type Entry = [Screen, string, LucideIcon]
type Section = { title: string; pages: Entry[] }

// The first page supplies each section's default destination and icon.
export const sections: Section[] = [
  { title: 'Home', pages: [['dashboard', 'Dashboard', LayoutDashboard], ['runs', 'Runs', Activity]] },
  { title: 'Library', pages: [
    ['library', 'Library', LibraryBig], ['notebook', 'Notebook & reader', NotebookPen], ['references', 'References', Quote]
  ] },
  { title: 'Literature review', pages: [
    ['review', 'Search & synthesis', FileSearch], ['matrix', 'Evidence matrix', TableProperties], ['gaps', 'Gap finder', Lightbulb]
  ] },
  { title: 'Research assistant', pages: [
    ['copilot', 'Research Copilot', Sparkles], ['chat', 'Ask papers', MessagesSquare]
  ] },
  { title: 'Write paper', pages: [
    ['new', 'New paper', FilePenLine], ['thesis', 'Thesis', GraduationCap], ['writer', 'Manuscript', ScrollText], ['skills', 'Skills', Boxes]
  ] },
  { title: 'Review paper', pages: [['peer', 'Review my draft', FileCheck2]] }
]
export const utilities: Entry[] = [['setup', 'Setup', Plug], ['settings', 'Settings', Settings2], ['help', 'Help Center', CircleHelp]]
export const navigation: Entry[] = [
  ...sections.flatMap(section => section.pages), ...utilities, ['home', 'Getting started', BookOpenText]
]

export function locationFor(screen: Screen) {
  const page = screen === 'run' ? 'runs' : screen === 'home' ? 'dashboard' : screen
  const section = sections.find(group => group.pages.some(([id]) => id === page))
  return { section, page }
}

const aliases: Partial<Record<Screen, string>> = {
  writer: 'ai chapter outline edit draft writing revised manuscript',
  thesis: 'lau lebanese american university masters thesis dissertation',
  notebook: 'ai pdf reader',
  copilot: 'contradictions'
}

export function matchingTools(query: string) {
  const term = query.trim().toLowerCase()
  const matches = navigation.filter(([id, label]) => {
    const section = sections.find(group => group.pages[0][0] === id)
    return [label, section?.title, aliases[id]].some(value => value?.toLowerCase().includes(term))
  })
  // A search for “Thesis” also matches the end of “synthesis”.
  return matches.sort((a, b) => Number(b[1].toLowerCase() === term) - Number(a[1].toLowerCase() === term))
}
