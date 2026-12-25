import { describe, expect, it } from 'vitest'
import { flavourGroups, flavourValue, getGroupSelections, normalizeTastingNote } from '../src/flavourWheel'

const values = flavourGroups.flatMap((group) => [
  group.name,
  ...[...group.notes, ...group.sections.flatMap((section) => [section.name, ...section.notes])].map((note) => flavourValue(group, note)),
])

describe('flavour wheel', () => {
  it('has the nine wheel categories with a unique saved value per choice', () => {
    expect(flavourGroups).toHaveLength(9)
    expect(new Set(values).size).toBe(values.length)
  })

  it('maps renamed older entries onto the wheel', () => {
    expect(['Spice', 'Fruity: Berry', 'Sour/Fermented: Fermented', 'Other: Musty/Earthy'].map(normalizeTastingNote))
      .toEqual(['Spices', 'Fruity: Berry', 'Sour/Fermented: Fermented', 'Other: Musty/Earthy'])
    expect(normalizeTastingNote('Main Tastes (2): Sweet')).toBe('Main Tastes: Sweet')
  })

  it('counts selections per category without mixing up similar names', () => {
    const sweet = flavourGroups.find((group) => group.name === 'Sweet')!
    expect(getGroupSelections(sweet, ['Sweet', 'Sweet: Honey', 'Main Tastes: Sweet'])).toEqual(['Sweet', 'Sweet: Honey'])
  })
})
