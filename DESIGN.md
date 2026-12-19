---
name: Paper Orchestrator
description: A proof desk for long multi-agent paper runs; every stage is a galley line, every state a proof mark.
colors:
  ground: "#f4f7fb"
  ruled-line: "#e6eef7"
  sheet: "#ffffff"
  sheet-2: "#f7fafd"
  rule: "#d5e1ee"
  rule-soft: "#e9f0f7"
  ink: "#1b2740"
  ink-2: "#46546e"
  ink-3: "#62708a"
  rail: "#1b2740"
  rail-2: "#2a3b5e"
  rail-ink: "#c7d3e6"
  rail-ink-2: "#8d9dbb"
  pencil: "#3d7fd0"
  pencil-ink: "#23609f"
  pencil-wash: "rgba(61, 127, 208, 0.1)"
  red-pencil: "#c0392b"
  red-wash: "#fcecea"
  ok: "#2f7d5b"
  ok-wash: "#e8f5ee"
  warn: "#9a5a00"
  warn-wash: "#fdf2e0"
  role-planner: "#3b4cc0"
  role-critic: "#7a3fb0"
  role-writer: "#2f7d5b"
  role-researcher: "#2a6fb8"
  role-plotter: "#b35c0c"
  role-fast: "#5d6a80"
typography:
  display:
    fontFamily: "'Source Serif 4', Cambria, Georgia, serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.012em"
  galley-line:
    fontFamily: "'Source Serif 4', Cambria, Georgia, serif"
    fontSize: "16.5px"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "'Source Serif 4', Cambria, Georgia, serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.3
  body:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
    lineHeight: 1.4
  mono:
    fontFamily: "'Cascadia Mono', Consolas, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  code: "4px"
  control: "8px"
  card: "10px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "10px"
  md: "16px"
  lg: "22px"
  page-y: "30px"
  page-x: "36px"
  ruled: "26px"
components:
  button:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 15px"
    height: "36px"
  button-primary:
    backgroundColor: "{colors.pencil}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    padding: "0 15px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 15px"
    height: "36px"
  button-stop:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.red-pencil}"
    rounded: "{rounded.control}"
    padding: "0 15px"
    height: "36px"
  input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "38px"
  card:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
    padding: "16px 18px"
  badge:
    backgroundColor: "{colors.rule-soft}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "0 9px"
    height: "22px"
  chip-on:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.role-writer}"
    rounded: "{rounded.pill}"
    padding: "0 11px"
    height: "26px"
  nav-item-on:
    backgroundColor: "{colors.rail-2}"
    textColor: "#ffffff"
    rounded: "{rounded.control}"
    padding: "8px 10px"
  galley-line:
    typography: "{typography.galley-line}"
    padding: "8px 20px 8px 0"
    height: "60px"
---

# Design System: Paper Orchestrator

## Overview
**Creative North Star: "The Proof Desk"**

A paper run is a galley proof under an editor's pencil. Every pipeline stage is a numbered galley line set in a text serif; its state is a proof mark drawn in the right margin: a blue-pencil tick for done, a progress hairline and three pencil dots for working, the word "waiting" for pending, a red-pencil cross for failed or stopped, a short dash for skipped. The page itself is proof stock: a pale cool ground ruled with faint non-repro-blue lines every 26px, white sheets laid on it, and a deep printer's-ink navy rail down the left edge.

Colour is pencil, not paint. One blue pencil marks, selects and drives primary actions. Each agent role owns its own pencil colour, and the weight of its margin mark shows how strong a model it uses. Red pencil is held back for errors and Stop so that it always means "look here". Dark mode is the light table at night: an ink-blue ground, chalk text, the same pencils brightened.

The system refuses the category default of a grey stepper with a percentage bar, and it refuses decorative chrome: no gradients on surfaces, no glyph icons, no uppercase eyebrow labels.

**Key Characteristics:**
- Ruled proof-stock ground with white sheets (cards) and an ink-navy rail.
- Serif (Source Serif 4, self-hosted) for paper titles, galley lines and card titles; Segoe UI for interface text.
- State is shown by hand-drawn SVG proof marks in the margin, never by colour fills alone.
- One pencil colour per agent role; mark stroke weight encodes model strength.
- Red is reserved for errors and Stop.

## Colors
A cool, paper-and-ink palette: near-white blues for stock and rules, navy for ink, and saturated pencil hues used sparingly as marks.

### Primary
- **Blue Pencil** (#3d7fd0; dark #6ea8ec): primary buttons, selected states, progress hairlines, working dots, done ticks, focus rings, nav counts, switch on-track.
- **Pencil Ink** (#23609f; dark #93bff3): blue text where the pencil must pass contrast: the live stage name in the page lead, links, running status text, selected provider sub-line.
- **Pencil Wash** (rgba(61,127,208,0.1); dark 0.14 of #6ea8ec): selection, hover on ghost buttons and pickers, the running galley line's fading highlight, selected skill row, notices.

### Secondary (role pencils)
- **Planner Indigo** (#3b4cc0; dark #98a2ff), **Critic Violet** (#7a3fb0; dark #c9a2f2), **Writer Green** (#2f7d5b; dark #62c79c), **Researcher Blue** (#2a6fb8; dark #6ea8ec), **Plotter Amber** (#b35c0c; dark #f2a64e), **Quick-jobs Slate** (#5d6a80; dark #a2adc2): each colours only its role's margin query mark and role label (via `--c`), in "Agents at work" and the Settings models table. Enabled skills chips take Writer Green because skills apply to writing.

### Neutral
- **Proof Ground** (#f4f7fb; dark #0e1523): app background behind sheets.
- **Ruled Line** (#e6eef7; dark #141e31): the 1px horizontal rule repeated every 26px on the main pane.
- **Sheet** (#ffffff; dark #15203a) and **Sheet 2** (#f7fafd; dark #192643): cards, inputs; hover and inset tone.
- **Rule** (#d5e1ee; dark #263552) and **Soft Rule** (#e9f0f7; dark #1c2944): card borders, page-head rule; row dividers inside cards.
- **Printer's Ink** (#1b2740; dark #e7edf7), **Ink 2** (#46546e; dark #b1bdd2), **Ink 3** (#62708a; dark #8d9ab3): primary text, secondary text, meta and pending text.
- **Ink Rail** (#1b2740; dark #0a0f1a), **Rail 2** (#2a3b5e; dark #1b2842), **Rail Ink** (#c7d3e6), **Rail Ink 2** (#8d9dbb): the navigation rail, its active item, its text, and its footnote.

### Status
- **Red Pencil** (#c0392b; dark #ff7a6e) with **Red Wash** (#fcecea): failed marks, error text and alerts, the Stop button, destructive buttons.
- **Proofed Green** (#2f7d5b; dark #62c79c) with wash (#e8f5ee): done badges, finished-run result card, "Saved".
- **Query Amber** (#9a5a00; dark #f2b45a) with wash (#fdf2e0): warnings, missing or not-signed-in badges, warn log lines, setup to-dos.

### Named Rules
**The Red Pencil Rule.** Red appears only for an error, a failed or stopped stage, a destructive action, or Stop. If something red on screen is not one of those, it is wrong.

**The One Pencil per Role Rule.** Each agent role has exactly one pencil colour, used for its mark and its role label and nothing else; no role colour fills a surface beyond a 10% tint.

## Typography
**Display Font:** Source Serif 4 (600, self-hosted woff2, latin and latin-ext), fallback Cambria, Georgia, serif. A sturdy text serif that makes paper titles and galley lines read like typeset proof.
**Body Font:** Segoe UI Variable Text, fallback Segoe UI, system-ui. The native Windows interface voice for everything operational.
**Mono Font:** Cascadia Mono, fallback Consolas. Paths, tool details, the run log, skill previews and inline code.

### Hierarchy
- **Display** (600, 28px, 1.15, -0.012em, balanced wrap): page titles, including the paper title on the Run screen.
- **Galley line** (600, 16.5px, 1.25): stage names in the galley and setup checklist; done lines drop to Ink 2, pending to Ink 3.
- **Title** (600, 15 to 17px, 1.3): card heads, section titles, run titles in the list, skill names, empty-state and result headings (17px).
- **Body** (400, 14px, 1.5; lead text Ink 2, max 68ch): interface text. Dense secondary text sits at 13px and 12.5px.
- **Label** (600, 12.5px, Ink 2): field labels; meta at 11.5 to 12px in Ink 3. All numbers that change use tabular figures.
- **Mono** (12px, 1.6): logs and file previews; 11.5px for tool details; 12.5px inline code.

### Named Rules
**The Serif Is for the Paper Rule.** Serif sets what belongs to the paper and its proof (titles, galley lines, card titles, provider names); interface chrome, buttons, labels and data stay in Segoe UI.

## Layout
- Shell: a fixed 236px ink rail and a scrolling main pane (`container-type: inline-size`) carrying the ruled background, lines every 26px.
- Page: max 1120px centred, padding 30px 36px 56px; a page head with title and lead on the left, actions top-right, closed by a 1px rule with 18px below and 24px after.
- Run screen: galley column plus a 340px side stack ("Agents at work", "This paper"), 22px gap. New paper: 1.25fr / 1fr. Skills: two equal columns. Setup tools and Settings are single-column lists of sheets.
- Galley line grid: 46px number gutter, flexible content, auto margin column for marks; min height 60px (78px in the setup checklist).
- Runs list rows: title column, fixed 116px status column, fixed 290px actions column, so folder and PDF buttons sit in the same slot on every row.
- Spacing rhythm: 8, 10, 16, 22px gaps; cards pad 16 to 22px horizontally.
- Container breakpoints on the main pane: at 900px the page padding tightens to 26px and the side column narrows to 280px; at 640px all two-column layouts stack. The window minimum is 980x680.

## Elevation & Depth
Mostly flat paper on a desk: sheets lift by a single soft ambient shadow and a 1px rule border; nothing floats higher.

**Shadow Vocabulary:**
- **Sheet** (`0 1px 2px rgba(27,39,64,0.06), 0 10px 28px -16px rgba(27,39,64,0.22)`; dark `0 1px 2px rgba(0,0,0,0.3), 0 12px 30px -16px rgba(0,0,0,0.6)`): every card, and the selected provider option.
- **Focus halo** (`0 0 0 3px` Pencil Wash): focused inputs.
- **Fresh mark ring** (`inset 0 0 0 1.5px` pencil at 60%; red at 60% when failed): a galley line that changed and has not yet been seen.

**The One Lift Rule.** There is one shadow; depth beyond it comes from tone (sheet on ground) and rules, never from stacking shadows.

## Shapes
Gently rounded, never pill-shaped controls: buttons, inputs, nav items and alerts at 8px; cards at 10px; inline code at 4px. Only badges, chips, counts and the switch are fully rounded. Borders are 1px Rule; the Stop button alone takes a 1.5px red border. Proof marks are open-stroke SVG with round caps and joins (stroke 2.3 for tick and cross); interface icons are one 16px stroke family at 1.6.

## Components
**Buttons.** Quiet sheets that commit. 36px high, 15px side padding, 8px radius, 600 13.5px. Default: Sheet with Rule border; hover swaps the border to Pencil and the fill to Sheet 2; active nudges down 1px; disabled 55% opacity. Primary: Pencil fill, white text (dark navy #0b1322 in dark mode), hover brightens 6%. Ghost: transparent, Ink 2, hover Pencil Wash. Big: 42px, 22px padding. Small: 30px, 11px padding, 12.5px. Stop: Sheet fill, 1.5px red border, red text with a 9px red square, hover Red Wash; on the Run screen it sits alone at the top-right of the head (the Runs list carries a small Stop in a live row's actions). Danger: red text, red border on hover.

**Inputs.** 38px, 8px radius, Rule border on Sheet; hover tints the border toward pencil; focus sets a Pencil border with a 3px Pencil Wash halo. Labels above in 12.5px/600 Ink 2, hints below in 12.5px Ink 3. Paths display in mono, truncated from the left so the folder name stays visible.

**Provider picker.** A two-option radiogroup tray (Sheet 2, 10px radius, 4px inset); options carry a serif 16px name and a 12px sub-line; the checked option lifts to Sheet with a 1.5px pencil ring and the sheet shadow.

**Switch.** 36x20 track in Rule, white 16px knob; checked track turns Pencil; focus ring on the track.

**Cards (sheets).** Sheet, 1px Rule, 10px radius, sheet shadow. Card heads: serif 15px title left, 12px Ink 3 meta right, Soft Rule divider.

**Badges and chips.** Badges are 22px pills, 11.5px/600, coloured by status wash pairs (ok, warn, running in pencil, error in red, cancelled neutral). Chips are 26px outlined pills; pressed chips take Writer Green border and text on a 10% green tint.

**Navigation rail.** Ink rail, brand mark top, 13.5px items with 16px stroke icons; hover a 70% Rail 2 tint, active Rail 2 with white text; counts are 20px pencil pills. Footer holds a one-line note and the three-way Light/Dark/Auto segmented theme switch (checked segment inverts to Rail Ink on Rail).

**Galley (signature).** A card headed "Galley · N stages" with a done count, then numbered serif lines. The right margin holds the proof mark: done is a blue-pencil tick with elapsed time; running is a 96px, 3px progress hairline (indeterminate sweep when no count) plus three pulsing pencil dots, over a pencil-wash gradient from the left; pending says "waiting"; failed is a red cross with the name in red; skipped is a dash with the name struck through. A changed line keeps a pencil ring until seen, and its tick or cross draws itself in (520ms). The setup checklist reuses the same line and marks.

**Agents at work (signature).** Rows of margin queries: a magnifier mark in the role's pencil whose stroke weight follows model strength (3 for planner and critic, 2 for writer, researcher and plotter, 1.4 for quick jobs), a two-line-clamped 13px/600 task, the role in its pencil plus model in Ink 3, and elapsed time right. New rows rise in over 260ms.

**Result card.** After a run: a sheet tinted 6% green with a green border (finished) or 5% red with a red border (failed or stopped), a 34px mark, a 17px serif heading and actions (Open PDF primary, Open folder).

## Do's and Don'ts
### Do:
- **Do** show stage and tool state with the proof marks (tick, dots plus hairline, "waiting", cross, dash) in the right margin of a numbered galley line.
- **Do** keep the ruled ground (1px Ruled Line every 26px) on the main pane; it is the world's paper.
- **Do** colour an agent's mark and role label with its role pencil (`--role-*`) and set the mark's stroke weight from ROLE_INFO.
- **Do** use tabular figures for every timer, count and duration.
- **Do** keep Stop isolated at the top-right of the Run screen head, outlined in red, with no other action beside it.
- **Do** define every colour in both the light `:root` and `[data-theme='dark']` blocks.

### Don't:
- **Don't** use red (#c0392b / #ff7a6e) for anything but errors, failed or stopped stages, destructive actions and Stop.
- **Don't** replace the galley with a stepper or a single percentage bar.
- **Don't** add uppercase tracked eyebrows or kicker labels above titles.
- **Don't** use emoji or font glyphs as icons; use the 16px stroke icon family or a proof mark.
- **Don't** load web fonts or CDNs; Source Serif 4 ships as local woff2.
- **Don't** stack shadows or add hard offset shadows; one soft sheet shadow is the only lift.
