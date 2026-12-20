import { describe, expect, it } from 'vitest'
import {
  canSelectMainTasteNote,
  getLatestBrew,
  getDefaultBeanId,
  hasValidMainTasteSelection,
} from '../src/journalRules'

const brew = (id: string, brewedAt: string) => ({
  id,
  brewedAt,
  beanId: 'bean-1',
  waterId: `water-${id}`,
  recipeId: 'recipe-1',
  profileId: 'profile-1',
  beansG: 15,
  waterG: 250,
  temperatureC: 92,
  drawdownSeconds: 180,
  grindSize: null,
  notes: [],
  comments: '',
  rating: 4,
  nextSteps: '',
})

describe('getLatestBrew', () => {
  it('returns undefined when there are no brews', () => {
    expect(getLatestBrew([])).toBeUndefined()
  })

  it('returns the newest brew regardless of input order', () => {
    const olderBrew = brew('older', '2026-12-01')
    const newerBrew = brew('newer', '2026-12-03')

    expect(getLatestBrew([newerBrew, olderBrew])).toBe(newerBrew)
    expect(getLatestBrew([olderBrew, newerBrew])).toBe(newerBrew)
  })

  it('keeps the first brew when timestamps are equal', () => {
    const firstBrew = brew('first', '2026-12-03T08:00:00Z')
    const secondBrew = brew('second', '2026-12-03T08:00:00Z')

    expect(getLatestBrew([firstBrew, secondBrew])).toBe(firstBrew)
  })
})

describe('getDefaultBeanId', () => {
  const brewableBeanIds = ['bag-selected', 'bag-last-used', 'bag-first']

  it('prefers the selected coffee bag over the last-used bag', () => {
    expect(getDefaultBeanId({
      editingBeanId: undefined,
      selectedBeanId: 'bag-selected',
      previousBeanId: 'bag-last-used',
      brewableBeanIds,
    })).toBe('bag-selected')
  })

  it('keeps the edited brew linked to its existing bag', () => {
    expect(getDefaultBeanId({
      editingBeanId: 'bag-edited',
      selectedBeanId: 'bag-selected',
      previousBeanId: 'bag-last-used',
      brewableBeanIds,
    })).toBe('bag-edited')
  })

  it('falls back to a brewable last-used bag, then the first available bag', () => {
    expect(getDefaultBeanId({
      selectedBeanId: 'finished-bag',
      previousBeanId: 'bag-last-used',
      brewableBeanIds,
    })).toBe('bag-last-used')
    expect(getDefaultBeanId({
      selectedBeanId: null,
      previousBeanId: undefined,
      brewableBeanIds,
    })).toBe('bag-selected')
  })
})

describe('Main Tastes selection', () => {
  it('allows leaving descriptors blank or recording other descriptors alone', () => {
    expect(hasValidMainTasteSelection([])).toBe(true)
    expect(hasValidMainTasteSelection(['Floral'])).toBe(true)
  })

  it('requires exactly two Main Tastes when any are selected', () => {
    expect(hasValidMainTasteSelection(['Main Tastes: Sweet'])).toBe(false)
    expect(hasValidMainTasteSelection(['Main Tastes: Sweet', 'Main Tastes: Bitter'])).toBe(true)
    expect(hasValidMainTasteSelection([
      'Main Tastes: Sweet',
      'Main Tastes: Bitter',
      'Main Tastes: Umami',
    ])).toBe(false)
  })

  it('prevents selecting a third Main Taste while allowing selected tastes to be removed', () => {
    const selected = ['Main Tastes: Sweet', 'Main Tastes: Bitter']
    expect(canSelectMainTasteNote(selected, 'Main Tastes: Umami')).toBe(false)
    expect(canSelectMainTasteNote(selected, 'Main Tastes: Sweet')).toBe(true)
  })
})
