import { describe, expect, it, vi } from 'vitest'
import { planEditorialSlots } from './editorialPlanner'

describe('planEditorialSlots', () => {
  it('lets freeform slots bypass mandatory comic formulas', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    try {
      const plan = planEditorialSlots({
        count: 6,
        hasRssTopics: false,
        forceOpinionFirst: false,
        recentCoverage: [],
        includeHumorPerspectiveMethod: () => true,
      })
      const freeform = plan.slots.filter((slot) =>
        slot.editorDirection?.startsWith('Assigned approach: freeform'),
      )
      expect(freeform).toHaveLength(2)
      for (const slot of freeform) {
        expect(slot.useHumorPerspectiveMethod).toBe(false)
        expect(slot.editorDirection).not.toContain('Extreme non-RSS style')
        expect(slot.editorDirection).not.toContain('Reporting direction')
      }
      expect(plan.slots.every((slot) => (slot.editorDirection?.length ?? 0) <= 2000)).toBe(true)
    } finally {
      random.mockRestore()
    }
  })

  it.each([
    { count: 1, expectedRssSlots: 1 },
    { count: 3, expectedRssSlots: 2 },
    { count: 8, expectedRssSlots: 6 },
  ])(
    'requires 66% of a $count-article batch to use RSS topics, rounded up',
    ({ count, expectedRssSlots }) => {
      const plan = planEditorialSlots({
        count,
        hasRssTopics: true,
        forceOpinionFirst: false,
        recentCoverage: [],
        includeHumorPerspectiveMethod: () => false,
      })

      const rssSlots = plan.slots.filter((slot) => slot.forceRss)

      expect(rssSlots).toHaveLength(expectedRssSlots)
      expect(rssSlots.every((slot) => slot.forceDrugsTechno === false)).toBe(true)
      expect(rssSlots.every((slot) => slot.editorDirection?.includes('current-news'))).toBe(true)
    },
  )

  it('prioritizes the RSS requirement over the optional opinion slot', () => {
    const plan = planEditorialSlots({
      count: 2,
      hasRssTopics: true,
      forceOpinionFirst: true,
      recentCoverage: [],
      includeHumorPerspectiveMethod: () => false,
    })

    expect(plan.slots.filter((slot) => slot.forceRss)).toHaveLength(2)
    expect(plan.slots.filter((slot) => slot.forceOpinion)).toHaveLength(0)
  })

  it('does not force drugs/nightlife when recent coverage is saturated', () => {
    const plan = planEditorialSlots({
      count: 6,
      hasRssTopics: true,
      forceOpinionFirst: false,
      recentCoverage: Array.from({ length: 10 }, (_, index) => ({
        headline: `Ketamine Club Door Policy ${index}`,
        excerpt: 'Dealers, bouncers, techno, and pills.',
        categorySlug: 'nightlife',
      })),
      includeHumorPerspectiveMethod: () => false,
    })

    expect(plan.summary.saturatedThemes).toContain('drugs-nightlife')
    expect(plan.slots.some((slot) => slot.forceDrugsTechno === true)).toBe(false)
  })

  it('adds concrete editor direction for non-RSS undercovered local slots', () => {
    const plan = planEditorialSlots({
      count: 6,
      hasRssTopics: false,
      forceOpinionFirst: false,
      recentCoverage: [],
      includeHumorPerspectiveMethod: () => false,
    })

    expect(plan.slots.some((slot) => slot.editorDirection?.includes('bureaucracy'))).toBe(true)
    expect(plan.slots.some((slot) => slot.editorDirection?.includes('Kiez'))).toBe(true)
  })

  it('keeps structured non-RSS slots cruel, surreal, and structurally bizarre', () => {
    const plan = planEditorialSlots({
      count: 6,
      hasRssTopics: false,
      forceOpinionFirst: true,
      recentCoverage: [],
      includeHumorPerspectiveMethod: () => false,
    })

    const nonRssSlots = plan.slots.filter((slot) => !slot.forceRss)

    expect(nonRssSlots).toHaveLength(6)
    for (const slot of nonRssSlots.filter(
      (slot) => !slot.editorDirection?.startsWith('Assigned approach: freeform'),
    )) {
      expect(slot.editorDirection).toMatch(/cruel/i)
      expect(slot.editorDirection).toMatch(/surreal/i)
      expect(slot.editorDirection).toMatch(/impossible/i)
    }
  })

  it('reserves exactly one AfR slot without reducing the RSS quota', () => {
    const plan = planEditorialSlots({
      count: 8,
      hasRssTopics: true,
      forceOpinionFirst: false,
      previousBatchMetadata: { afrScheduledThisRun: false },
      recentCoverage: [],
      includeHumorPerspectiveMethod: () => false,
    })

    expect(plan.slots.filter((slot) => slot.forceRss)).toHaveLength(6)
    expect(plan.slots.filter((slot) => slot.themeBucket === 'afr-politics')).toHaveLength(1)
  })

  it('gives a forced AfR story priority over an optional opinion slot', () => {
    const plan = planEditorialSlots({
      count: 3,
      hasRssTopics: true,
      forceOpinionFirst: true,
      previousBatchMetadata: { afrScheduledThisRun: false },
      recentCoverage: [],
      includeHumorPerspectiveMethod: () => false,
    })

    expect(plan.slots.filter((slot) => slot.themeBucket === 'afr-politics')).toHaveLength(1)
    expect(plan.slots.filter((slot) => slot.forceOpinion)).toHaveLength(0)
  })

  it.each([
    { previousBatchMetadata: undefined, expectedAfRSlots: 1 },
    { previousBatchMetadata: { afrScheduledThisRun: false }, expectedAfRSlots: 1 },
    { previousBatchMetadata: { afrScheduledThisRun: true }, expectedAfRSlots: 0 },
  ])(
    'alternates AfR scheduling from persisted batch metadata',
    ({ previousBatchMetadata, expectedAfRSlots }) => {
      const plan = planEditorialSlots({
        count: 8,
        hasRssTopics: true,
        forceOpinionFirst: false,
        previousBatchMetadata,
        recentCoverage: [],
        includeHumorPerspectiveMethod: () => false,
      })

      expect(plan.slots.filter((slot) => slot.themeBucket === 'afr-politics')).toHaveLength(
        expectedAfRSlots,
      )
    },
  )
})
