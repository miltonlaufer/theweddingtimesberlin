import { afterEach, expect, it, vi } from 'vitest'
import { assignPataphysicalRules } from './pataphysicalRules'

afterEach(() => vi.restoreAllMocks())

it('allocates the requested proportions in a twenty-slot batch', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  const rules = assignPataphysicalRules(20)
  for (const [label, count] of [
    ['rule: relationship.', 9],
    ['rule: literal claim.', 3],
    ['rule: exception.', 2],
    ['rule: cost.', 1],
    ['approach: freeform.', 5],
  ] as const) {
    expect(rules.filter((rule) => rule.includes(label))).toHaveLength(count)
  }
})

it('keeps six-slot allocations within one slot of their target', () => {
  for (const roll of [0.01, 0.25, 0.5, 0.99]) {
    vi.spyOn(Math, 'random').mockReturnValue(roll)
    const rules = assignPataphysicalRules(6)
    expect(rules).toHaveLength(6)
    expect(
      rules.filter((rule) => rule.includes('rule: relationship.')).length,
    ).toBeGreaterThanOrEqual(2)
    expect(rules.filter((rule) => rule.includes('approach: freeform.')).length).toBeLessThanOrEqual(
      2,
    )
    expect(rules.some((rule) => rule.includes('approach: freeform.'))).toBe(true)
    vi.restoreAllMocks()
  }
})

it('handles an empty batch', () => {
  expect(assignPataphysicalRules(0)).toEqual([])
})
