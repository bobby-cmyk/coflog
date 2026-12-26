import { describe, expect, it } from 'vitest'
import { getBrewChanges, getScoreChange } from '../src/brewChanges'
import type { Brew } from '../src/model'

const brew: Brew = { id: '1', brewedAt: '2026-12-01', beanId: 'bean', waterId: 'water', recipeId: 'recipe', profileId: 'profile', beansG: 15, waterG: 250, temperatureC: 93, drawdownSeconds: 180, grindSize: 24, notes: [], comments: '', rating: 0, score: 7, nextSteps: '' }
const names = { recipes: new Map([['other', { name: 'Hoffmann' }]]), waters: new Map(), profiles: new Map(), temperatureUnit: 'C' as const }

describe('brew changes', () => {
  it('lists only what differs from the earlier brew', () => {
    expect(getBrewChanges(brew, brew, names)).toEqual([])
    expect(getBrewChanges(brew, { ...brew, grindSize: 22, temperatureC: 91, recipeId: 'other', drawdownSeconds: 195 }, names))
      .toEqual(['Grind 24 → 22', 'Temp 93 °C → 91 °C', 'Recipe → Hoffmann', 'Drawdown 3:00 → 3:15'])
  })

  it('ignores values missing on either side', () => {
    expect(getBrewChanges(brew, { ...brew, grindSize: null, drawdownSeconds: null }, names)).toEqual([])
  })

  it('reads score movement only when both brews are scored', () => {
    expect(getScoreChange(brew, { ...brew, score: 8.5 })).toBe(1.5)
    expect(getScoreChange(brew, { ...brew, score: undefined })).toBeUndefined()
  })
})
