import { describe, expect, it } from 'vitest'
import { convertDraftTemperature, findComparisonForBrew, getBiggestDifferences, getHigherCup, getSettingDifferences, type CupSettings } from '../src/compare'
import { initialData, type Brew, type Comparison } from '../src/model'
import { isAppData } from '../functions/api/journalValidation'

const settings: CupSettings = { beanId: 'bean', recipeId: 'recipe', waterId: 'water', profileId: 'profile', grindSize: '24', temperature: '93', beansG: '15', waterG: '250' }
const brew = (id: string, tasting: Brew['tasting']) => ({ id, tasting }) as Brew
const comparison: Comparison = { id: 'c', createdAt: '2026-12-01', brewIds: ['1', '2'] }

describe('comparisons', () => {
  it('names the settings that differ between cups', () => {
    expect(getSettingDifferences(settings, settings)).toEqual([])
    expect(getSettingDifferences(settings, { ...settings, grindSize: '22', temperature: '90' })).toEqual(['Grind', 'Temperature'])
  })

  it('reads which cup was higher only when both are rated', () => {
    expect([getHigherCup(4, 2), getHigherCup(2, 4), getHigherCup(3, 3), getHigherCup(3, undefined)]).toEqual(['a', 'b', 'same', undefined])
  })

  it('orders differences by rating gap and ignores matching or one-sided ratings', () => {
    const a = brew('1', { aroma: { intensity: 3 }, acidity: { intensity: 1, quality: 2 }, body: { intensity: 2 }, finish: { quality: 4 } })
    const b = brew('2', { aroma: { intensity: 4 }, acidity: { intensity: 4, quality: 4 }, body: { intensity: 2 } })
    expect(getBiggestDifferences(a, b)).toEqual(['acidity', 'aroma'])
  })

  it('converts a draft temperature when the unit setting has changed', () => {
    expect(convertDraftTemperature('93', 'C', 'F')).toBe('199')
    expect(convertDraftTemperature('212', 'F', 'C')).toBe('100')
    expect(convertDraftTemperature('93', 'C', 'C')).toBe('93')
    expect(convertDraftTemperature('', 'C', 'F')).toBe('')
  })

  it('only finds a comparison while both brews exist', () => {
    expect(findComparisonForBrew([comparison], [{ id: '1' }, { id: '2' }], '2')).toBe(comparison)
    expect(findComparisonForBrew([comparison], [{ id: '2' }], '2')).toBeUndefined()
  })

  it('validates saved comparisons and accepts journals from before them', () => {
    const { comparisons: _comparisons, ...older } = initialData()
    expect(isAppData(older)).toBe(true)
    expect(isAppData({ ...initialData(), comparisons: [comparison] })).toBe(true)
    expect(isAppData({ ...initialData(), comparisons: [{ ...comparison, brewIds: ['1'] }] })).toBe(false)
  })
})
