import { describe, expect, it } from 'vitest'
import {
  canSelectMainTasteNote,
  getDefaultBeanId,
  hasValidMainTasteSelection,
} from '../src/journalRules'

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
