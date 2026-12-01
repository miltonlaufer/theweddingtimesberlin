const RELATIONSHIP_RULE =
  'Assigned pataphysical rule: relationship. Find what one party needs the other to do. Give that relationship one impossible property. Write the moment somebody has to act on it.'
const LITERAL_CLAIM_RULE =
  'Assigned pataphysical rule: literal claim. Privately find what an institution claims about itself. Make that claim physically true in one impossible way and follow whoever bears the cost. Report visible effects directly, keeping the rule implicit. Keep the claim recognizable through the action. Never label it fictional or explain the joke. Avoid invented quotations attributed to real people.'

const EXCEPTION_RULE =
  'Assigned pataphysical rule: exception. Find the exception an institution relies on, then give it the same entitlement as the people it affects. Show who must accommodate it. Make the entitlement cause an embarrassing consequence specific to the source event, beyond merely letting an object speak.'
const COST_RULE =
  'Assigned pataphysical rule: cost. Find who benefits by imposing a burden on someone else. Make that very burden accompany the benefit to its recipient. Show the recipient trying to keep the benefit while evading the burden. Use one coherent physical consequence, preserving the source event.'
const FREEFORM_RULE =
  'Assigned approach: freeform. Write sharp, original newspaper satire using the general humor guidance. Find the most revealing observation about this source event. Freely choose its comic form and headline structure. This assignment takes priority over any prescribed relationship, impossible-property, literal-claim or perspective-shift formula. Absurdity and sexual undertones are welcome when they help.'

const WEIGHTED_RULES = [
  { direction: RELATIONSHIP_RULE, weight: 0.45 },
  { direction: LITERAL_CLAIM_RULE, weight: 0.15 },
  { direction: EXCEPTION_RULE, weight: 0.1 },
  { direction: COST_RULE, weight: 0.05 },
  { direction: FREEFORM_RULE, weight: 0.25 },
]

/** Randomized proportional allocation keeps each rule within one slot of its target. */
export function assignPataphysicalRules(count: number): string[] {
  const offset = Math.random()
  const rules = Array.from({ length: count }, (_, index) => {
    const position = (index + offset) / count
    let cumulativeWeight = 0
    for (const rule of WEIGHTED_RULES) {
      cumulativeWeight += rule.weight
      if (position < cumulativeWeight) return rule.direction
    }
    return FREEFORM_RULE
  })
  for (let index = rules.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[rules[index], rules[other]] = [rules[other], rules[index]]
  }
  return rules
}
