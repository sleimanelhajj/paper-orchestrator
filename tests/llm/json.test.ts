import { describe, expect, it } from 'vitest'
import { extractJSON } from '../../src/engine/llm/json'

describe('extractJSON', () => {
  it('parses plain JSON', () => expect(extractJSON('{"a":1}')).toEqual({ a: 1 }))
  it('parses fenced JSON with prose', () =>
    expect(extractJSON('Sure!\n```json\n{"a":[1,2]}\n```\nDone')).toEqual({ a: [1, 2] }))
  it('finds the first object in prose, ignoring braces in strings', () =>
    expect(extractJSON('Here: {"s":"a } b","n":2} trailing {"x":1}')).toEqual({ s: 'a } b', n: 2 }))
  it('parses top-level arrays', () => expect(extractJSON('result: [1,2,3]')).toEqual([1, 2, 3]))
  it('repairs trailing commas and single quotes', () =>
    expect(extractJSON("{'a': 1, 'b': [1,2,],}")).toEqual({ a: 1, b: [1, 2] }))
  it('repairs truncated JSON', () => expect(extractJSON('{"a": {"b": 1}, "c": [1, 2')).toEqual({ a: { b: 1 }, c: [1, 2] }))
  it('throws when there is no JSON', () => expect(() => extractJSON('no json here')).toThrow())
})
