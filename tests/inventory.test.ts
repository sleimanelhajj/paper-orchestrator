import { expect, it, vi } from 'vitest'
import { canonicalName, extractInventory } from '../src/engine/inventory'
import type { Article, Passage } from '../src/shared/research'
import type { LLMClient, LLMRequest } from '../src/engine/types'

const paper: Article = { id: 'a', title: 'Resource use', authors: [], venue: '', year: 2025, abstract: 'We use the wrong abstract.',
  access: 'Full text', origin: 'local', projects: ['p'], starred: false, addedAt: 1, runs: [] }
const page = (n: number, text: string): Passage => ({ articleId: 'a', location: 'Page ' + n, text })
const encoder = (name: string, quote: string, passage = 1, role = 'used') => ({ kind: 'encoder', name, role, passage, quote })
function setup(result: (req: LLMRequest) => unknown) {
  const ctl = new AbortController()
  const calls: LLMRequest[] = []
  const llm: LLMClient = { complete: vi.fn(), async completeJSON<T>(req: LLMRequest) {
    calls.push(req)
    return result(req) as T
  } }
  return { ctl, calls, run: (pages: Passage[], input = paper) => extractInventory(input, pages, llm, ctl.signal) }
}

it('indexes actual usage by role, preserves exact page text and coalesces repeated encoder aliases', async () => {
  const sentence = 'We use ResNet-50 as the\n feature extractor.'
  const later = 'We use ResNet50 to encode each frame.'
  const alternate = 'We reimplemented ResNet-50 as a baseline.'
  const train = 'We fine-tuned BERT-base on the training split of WikiText-2.'
  const test = 'We tested BERT-large using our validation queries.'
  const ctx = setup(() => ({ items: [
    encoder('ResNet-50', sentence.replace('\n', '')), encoder('ResNet-50', sentence),
    encoder('ResNet50', later, 2), encoder('ResNet-50', alternate, 2, 'baseline'),
    encoder('BERT-base', train, 2, 'trained'), encoder('BERT-large', test, 2, 'tested'),
    { kind: 'dataset', name: 'WikiText-2', role: 'used', passage: 2, quote: train }
  ] }))
  const result = await ctx.run([page(1, sentence), page(2, [later, alternate, train, test].join(' '))])
  expect(result).toMatchObject({ status: 'full', readPages: 2, totalPages: 2, warnings: [] })
  expect(result.items).toHaveLength(5)
  expect(result.items[0].evidence).toEqual([page(1, sentence), page(2, later)])
  expect(result.items.map(r => r.role)).toEqual(['used', 'baseline', 'trained', 'tested', 'used'])
  expect(result.items[4].kind).toBe('dataset')
  expect(ctx.calls[0].prompt).not.toContain('wrong abstract')
})

it('keeps encoder variants separate while matching spelling and formatting aliases', () => {
  const key = (name: string) => canonicalName(name, 'encoder')
  expect(key('ResNet50')).toBe(key('ResNet‑50'))
  expect(key('ResNet50')).toBe(key('ResNet 50 encoder'))
  expect(key('Vision Transformer (ViT)')).toBe(key('ViT'))
  expect(key('ViT-Base-Patch16')).toBe(key('ViT-B/16'))
  expect(key('ViT-B/16')).not.toBe(key('ViT-B/32'))
  expect(key('ViT-B/16')).not.toBe(key('ViT-L/16'))
  expect(key('ViT-B/16')).not.toBe(key('CLIP ViT-B/16'))
  expect(key('BERT-base-uncased')).not.toBe(key('BERT-base-cased'))
  expect(key('RoBERTa')).not.toBe(key('BERT'))
  expect(key('ResNet50-v2')).not.toBe(key('ResNet50'))
})

it('rejects invented names, unsupported roles, clipped negations, references, future work and foreign text', async () => {
  const lines = [
    'Previous studies used Alpha for training.', 'We did not use Beta for extraction.',
    'We will use Gamma for future work.', 'Prior work used Delta for evaluation.',
    'Our next experiment could use Epsilon.', 'We use BERT-base as the encoder.',
    'We use Theta to encode frames.', 'We mention Omega among historical approaches.',
    'We use Iota in the new pipeline.'
  ]
  const rows = [
    ...['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'BERT'].map((name, i) => encoder(name, lines[i])),
    encoder('Beta', 'use Beta for extraction.'), encoder('Theta', lines[6], 1, 'trained'),
    encoder('Invented', lines[6]), encoder('Omega', lines[7]), encoder('Iota', lines[8]),
    encoder('Theta', lines[6], 3), encoder('Theta', lines[6], 1, 'mentioned'),
    encoder('Theta', 'We use Theta and an invented method.')
  ]
  const ctx = setup(() => ({ items: rows }))
  const result = await ctx.run([page(1, lines.slice(0, 8).join(' ')), { ...page(2, lines[8]), articleId: 'unrelated' }])
  expect(result.items).toEqual([])
  expect(result.warnings?.[0]).toContain('Omitted')
  expect(ctx.calls[0].prompt).not.toContain('Iota')
})

it('reads every bounded chunk including a split sentence and the final page', async () => {
  const sentence = 'We use ConvNeXt-Tiny for visual features.'
  const end = 'We use SigLIP as the encoder.'
  const ctx = setup(req => {
    const { passages } = JSON.parse(req.prompt)
    expect(passages.reduce((n: number, p: Passage) => n + p.text.length, 0)).toBeLessThanOrEqual(24000)
    return { items: passages.flatMap((p: { passage: number; text: string }) => p.text.includes(sentence) ?
      [encoder('ConvNeXt-Tiny', sentence, p.passage)] : p.text.includes(end) ? [encoder('SigLIP', end, p.passage)] : []) }
  })
  const result = await ctx.run([page(1, 'f'.repeat(23980) + ' ' + sentence + ' '.repeat(25000)), page(2, end)])
  expect(ctx.calls.length).toBeGreaterThanOrEqual(3)
  expect(result.items.map(r => r.name)).toEqual(['ConvNeXt-Tiny', 'SigLIP'])
  expect(result.items[1].evidence[0]).toEqual(page(2, end))
})

it('flags missing pages and abstract-only evidence, avoiding a provider call without text', async () => {
  const abstract = 'We use MobileNet for fast embedding.'
  const ctx = setup(() => ({ items: [encoder('MobileNet', abstract)] }))
  const input = { ...paper, abstract, total: 4 }
  const partial = await ctx.run([page(2, abstract)], input)
  expect(partial).toMatchObject({ status: 'partial', readPages: 1, totalPages: 4 })
  const fallback = await ctx.run([], input)
  expect(fallback).toMatchObject({ status: 'abstract', readPages: 0, items: [{ confidence: 'medium', evidence: [{ location: 'Abstract' }] }] })
  const noText = await ctx.run([], { ...input, abstract: '' })
  expect(noText.status).toBe('unavailable')
  expect(ctx.calls).toHaveLength(2)
})

it('does not cache a cancelled or malformed response as a paper with zero resources', async () => {
  const invalid = setup(() => ({ unexpected: true }))
  await expect(invalid.run([page(1, 'Text')])).rejects.toThrow(/unreadable/)
  const ctx = setup(() => { ctx.ctl.abort(); return { items: [] } })
  await expect(ctx.run([page(1, 'text'.repeat(15000))])).rejects.toThrow(/cancel/i)
  expect(ctx.calls).toHaveLength(1)
})

it('keeps new reusable contributions distinct from existing resources and rejects ungrounded novelty', async () => {
  const proposals = [
    ['method', 'Neighborhood Alignment', 'introduced', 'We propose Neighborhood Alignment, a new method for registering point clouds.'],
    ['dataset', 'Scenes-12', 'introduced', 'In this work we release Scenes-12 with twelve annotated scenes.'],
    ['software', 'SceneTool', 'introduced', 'This paper introduces SceneTool to reproduce the experiments.'],
    ['model', 'SceneFusion', 'introduced', 'We present SceneFusion, an architecture for view synthesis.'],
    ['task', 'cross-view retrieval', 'used', 'We evaluate cross-view retrieval using held-out scenes.'],
    ['method', 'five-fold cross-validation', 'used', 'We follow five-fold cross-validation for each task.'],
    ['method', 'focal loss', 'used', 'We optimize focal loss during fine-tuning.'],
    ['method', 'histogram equalization', 'used', 'We preprocess images with histogram equalization.'],
    ['software', 'PyTorch', 'used', 'Our implementation uses PyTorch and its CUDA extensions.'],
    ['metric', 'macro-F1', 'used', 'We report macro-F1 per dataset.'],
    ['hardware', 'NVIDIA A100', 'used', 'We ran all experiments on a single NVIDIA A100.'],
    ['other', 'ImageBench taxonomy', 'used', 'We adopt the ImageBench taxonomy for labeling.'],
    ['dataset', 'OlderSet', 'introduced', 'Smith et al. introduced OlderSet with 90 records.'],
    ['method', 'Sampler', 'introduced', 'We use Sampler to select images.'],
    ['method', 'our method', 'introduced', 'We introduce our method in section 3.'],
    ['encoder', 'ExternalNet', 'used', 'Smith et al. used ExternalNet in their original paper.']
  ]
  const items = proposals.map(([kind, name, role, quote]) => ({ kind, name, role, quote, passage: 1 }))
  const ctx = setup(() => ({ items }))
  const result = await ctx.run([page(1, items.map(i => i.quote).join(' '))])
  expect(result.items.map(i => i.name)).toEqual(items.slice(0, 12).map(i => i.name))
  expect(result.items.filter(i => i.role === 'introduced')).toHaveLength(4)
  expect(ctx.calls[0].system).toContain('evaluation protocols')
  expect(ctx.calls[0].system).toContain('preprocessing')
})

it('separates frozen pretrained encoders from training and keeps generic family names out of variant links', async () => {
  const quote = 'We use a pre-trained ResNet-50 encoder to obtain features.'
  const ctx = setup(() => ({ items: [
    encoder('ResNet-50', quote, 1, 'trained'), encoder('ResNet', 'We use a pre-trained ResNet'),
    encoder('ResNet-50', quote)
  ] }))
  const result = await ctx.run([page(1, quote)])
  expect(result.items.map(i => [i.name, i.role])).toEqual([['ResNet-50', 'used']])
  expect(canonicalName('DINOv2', 'encoder')).toBe(canonicalName('DINO-v2', 'encoder'))
})

it('does not mislabel an existing encoder as a new contribution or a rejected alternative as used', async () => {
  const introduction = 'We propose TunnelNet using ResNet-50 for feature extraction.'
  const usage = 'Unlike prior work, we use a Swin-T backbone instead of ResNet-101.'
  const ctx = setup(() => ({ items: [
    encoder('ResNet-50', introduction, 1, 'introduced'), encoder('ResNet-50', introduction),
    { ...encoder('TunnelNet', introduction, 1, 'introduced'), kind: 'model' },
    encoder('Swin-T', usage), encoder('ResNet-101', usage)
  ] }))
  const result = await ctx.run([page(1, introduction + ' ' + usage)])
  expect(result.items.map(i => [i.name, i.role])).toEqual([
    ['ResNet-50', 'used'], ['TunnelNet', 'introduced'], ['Swin-T', 'used']
  ])
})
