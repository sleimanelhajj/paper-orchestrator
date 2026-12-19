---
version: 1
slug: "src-renderer-src-app-tsx"
primary_target: "src/renderer/src/App.tsx"
related_targets: ["src/renderer/src/styles.css"]
---

# Surface brief: Paper Orchestrator app (all screens)

Scope: whole renderer redesign (Setup, New paper, Run, Runs, Skills, Settings). Mode: operate.
Audience: researchers and grad students on Windows laptops; runs last many minutes.
Job: start a paper confidently; read a long run at a glance; stop it; collect the PDF; manage skills.
Constraints: offline (self-hosted fonts only), light + dark + system theme toggle, standard controls.
Pain points: looked generic; progress unclear.

## Direction contract

THESIS: The run is a galley proof under an editor's pencil: every stage is a numbered galley line and its state is a proof mark in the margin. Refuses the category default of a grey stepper with a percentage bar.

OWN-WORLD: Proof-stock white ground ruled with faint non-repro-blue lines; deep printer's-ink navy rail; blue pencil (#4f8fd6) for marks, selection and primary actions; each agent role owns one pencil colour (planner indigo, critic violet, writer green, researcher blue, plotter amber-orange, fast slate); red pencil only for errors and Stop. Text serif (Source Serif 4, self-hosted) for paper titles and galley lines, Segoe UI for interface. Dark theme is the light table at night: ink-blue ground, chalk text, the same pencils brightened.

STORY: The researcher sees which stage is moving and what each agent is doing right now, notices a change because its line stays marked until seen, stops a run from one isolated control, opens the PDF when the last mark lands; before that, picks materials, provider and skills in one sheet.

FIRST VIEWPORT: Ink rail left (nav, theme switch). Run screen: header with serif paper title, the live stage and elapsed time, Stop isolated top-right. Galley card (7 numbered lines, margin marks: done = blue check with duration; running = progress hairline plus animated three-dot pencil mark (user steer replacing the caret); waiting = text; failed = red strike) beside an "Agents at work" column of role-coloured margin queries and a "This paper" facts card.

FORM: Proof desk, position 4 of my grounded list; seed:3744dbff2ba14df0. Raises: changed line stays marked until seen (gate board); one pencil colour per role (character catalog); Stop isolated (dev console); red reserved for error/stop (darkroom); model strength as mark weight on a fixed ramp (star atlas).

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
