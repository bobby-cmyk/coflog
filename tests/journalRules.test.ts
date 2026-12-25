import { describe, expect, it } from 'vitest'
import {
  formatDrawdown,
  formatTemperature,
  getBagWeightWarning,
  getBrewedCoffeeWeight,
  getDrawdownFields,
  getFormTags,
  getFormText,
  getLatestBrew,
  getDefaultBeanId,
  getDefaultBrewTemperature,
  getGeneratedBeanName,
  getReactivatedBagWeight,
  getRemainingBagWeight,
  getStoredBrewTemperature,
  getTagAdditions,
  getUniqueCopyName,
  hasEnoughCoffeeForBrew,
  isProfileUsable,
  normalizeTags,
  reconcileBagAfterBrew,
  sortBeansByFinished,
  sortEquipmentByRetirement,
  toggleTastingNote,
  trimTags,
  cleanTasting,
  getBrewScore,
} from '../src/journalRules'
import type { CoffeeBean, EquipmentItem, EquipmentProfile } from '../src/model'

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

describe('text field whitespace', () => {
  it('trims outer whitespace without changing spacing or line breaks inside text', () => {
    const form = new FormData()
    form.set('farm', ' \t La  Esperanza \n')
    form.set('notes', ' \n First line\n  Second line \t')
    form.set('empty', ' \n ')
    expect(getFormText(form, 'farm')).toBe('La  Esperanza')
    expect(getFormText(form, 'notes')).toBe('First line\n  Second line')
    expect(getFormText(form, 'empty')).toBe('')
    expect(getFormText(form, 'missing')).toBe('')
  })

  it('trims each tasting note and varietal, removes blanks and case-insensitive duplicates', () => {
    const form = new FormData()
    form.set('notes', ' Citrus ,  , Dark Chocolate, CITRUS ')
    form.set('notesEntry', '  dark chocolate , Berry  ')
    expect(getFormTags(form, 'notes')).toEqual(['Citrus', 'Dark Chocolate', 'Berry'])
    expect(normalizeTags(['  Geisha ', '', ' GEISHA ', ' Caturra '])).toEqual(['Geisha', 'Caturra'])
    expect(trimTags(['  Citrus, floral  ', '  '])).toEqual(['Citrus, floral'])
  })

  it('reports already-added notes without adding them again, including repeats in the same entry', () => {
    expect(getTagAdditions([' Citrus '], ' citrus, CITRUS, Berry, berry, Floral ')).toEqual({
      additions: ['Berry', 'Floral'],
      duplicates: ['Citrus', 'Berry'],
    })
    expect(getTagAdditions(['Citrus'], ' CITRUS ')).toEqual({ additions: [], duplicates: ['Citrus'] })
    expect(getTagAdditions([], '  , ')).toEqual({ additions: [], duplicates: [] })
  })
})

describe('brew temperatures', () => {
  it('preserves zero and one degree when prefilling and displaying brews', () => {
    expect(getDefaultBrewTemperature({ temperatureC: 0 }, 'C')).toBe(0)
    expect(getDefaultBrewTemperature({ temperatureC: 1 }, 'C')).toBe(1)
    expect(formatTemperature(0, 'C')).toBe('0 °C')
    expect(formatTemperature(1, 'C')).toBe('1 °C')
  })

  it('converts low temperatures to Fahrenheit and defaults only without a brew', () => {
    expect(getDefaultBrewTemperature({ temperatureC: 0 }, 'F')).toBe(32)
    expect(getDefaultBrewTemperature({ temperatureC: 1 }, 'F')).toBe(34)
    expect(formatTemperature(0, 'F')).toBe('32 °F')
    expect(formatTemperature(1, 'F')).toBe('34 °F')
    expect(getDefaultBrewTemperature(undefined, 'C')).toBe(93)
    expect(getDefaultBrewTemperature(undefined, 'F')).toBe(199)
  })

  it('preserves an unchanged temperature when Fahrenheit display rounds it', () => {
    expect(getStoredBrewTemperature(34, 'F', { temperatureC: 1 })).toBe(1)
    expect(getStoredBrewTemperature(199, 'F', { temperatureC: 93 })).toBe(93)
    expect(getStoredBrewTemperature(32, 'F', { temperatureC: 0 })).toBe(0)
    expect(getStoredBrewTemperature(33, 'F', { temperatureC: 1 })).toBe(0.6)
    expect(getStoredBrewTemperature(34, 'F', undefined)).toBe(1.1)
    expect(getStoredBrewTemperature(0, 'C', { temperatureC: 1 })).toBe(0)
  })
})

describe('brew drawdown', () => {
  it('distinguishes a recorded zero from a missing time', () => {
    expect(getDrawdownFields(0)).toEqual({ minutes: 0, seconds: 0 })
    expect(formatDrawdown(0)).toBe('0:00')
    expect(getDrawdownFields(null)).toEqual({ minutes: '', seconds: '' })
    expect(formatDrawdown(null)).toBe('')
    expect(formatDrawdown(undefined)).toBe('')
    expect(getDrawdownFields(125)).toEqual({ minutes: 2, seconds: 5 })
    expect(formatDrawdown(125)).toBe('2:05')
  })
})

describe('getGeneratedBeanName', () => {
  it('joins trimmed origin and processing fields while omitting empty fields', () => {
    expect(getGeneratedBeanName({
      country: ' Ethiopia ',
      region: ' Yirgacheffe ',
      farm: ' ',
      process: ' Washed ',
    }, 200)).toBe('Ethiopia · Yirgacheffe · Washed')
  })

  it('truncates the name to the field limit', () => {
    expect(getGeneratedBeanName({
      country: 'Colombia',
      region: '',
      farm: '',
      process: 'Natural',
    }, 8)).toBe('Colombia')
  })
})

describe('getRemainingBagWeight', () => {
  it('starts new bags full and preserves the remaining weight when the size is unchanged', () => {
    const finishedBag = { id: 'bag', finished: true, weightG: 250, remainingG: 80 }
    expect(getRemainingBagWeight(undefined, 250)).toBe(250)
    expect(getRemainingBagWeight(finishedBag, 250)).toBe(80)
  })

  it('applies size changes to full and partly used bags', () => {
    expect(getRemainingBagWeight({ id: 'bag', weightG: 10, remainingG: 10 }, 20)).toBe(20)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 10, remainingG: 10 }, 5)).toBe(5)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 250, remainingG: 80 }, 300)).toBe(130)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 250, remainingG: 80 }, 200)).toBe(30)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 250, remainingG: 80 }, 150)).toBe(0)
  })

  it('applies size changes to empty and finished bags without making the balance negative', () => {
    expect(getRemainingBagWeight({ id: 'bag', weightG: 10, remainingG: 0 }, 15)).toBe(5)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 10, remainingG: 0 }, 5)).toBe(0)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 250, remainingG: 80, finished: true }, 300)).toBe(130)
    expect(getRemainingBagWeight({ id: 'bag', weightG: 250, remainingG: 0, finished: true }, 300)).toBe(50)
  })

  it('avoids floating-point artifacts when editing a bag with a fractional balance', () => {
    expect(getRemainingBagWeight({ id: 'bag', weightG: 10, remainingG: 0.3 - 0.2 }, 11)).toBe(1.1)
  })

  it('leaves unknown weights untracked and accounts for linked brews when a weight is added later', () => {
    const bag = { id: 'bag' }
    const brews = [{ beanId: 'bag', beansG: 4.1 }, { beanId: 'other', beansG: 20 }, { beanId: 'bag', beansG: 2.2 }]
    expect(getRemainingBagWeight(undefined, undefined)).toBeUndefined()
    expect(getRemainingBagWeight(bag, undefined, brews)).toBeUndefined()
    expect(getRemainingBagWeight(bag, 10, brews)).toBe(3.7)
    expect(getRemainingBagWeight(bag, 5, brews)).toBe(0)
    expect(getRemainingBagWeight(bag, 10)).toBe(10)
  })
})

describe('getBagWeightWarning', () => {
  const brews = [{ beanId: 'bag', beansG: 4.1 }, { beanId: 'other', beansG: 20 }, { beanId: 'bag', beansG: 2.2 }]

  it('warns only when the entered weight is below the total brewed for this bag', () => {
    expect(getBrewedCoffeeWeight('bag', brews)).toBe(6.3)
    expect(getBagWeightWarning('bag', 5, brews)).toBe(6.3)
    expect(getBagWeightWarning('bag', 6.3, brews)).toBeUndefined()
    expect(getBagWeightWarning('bag', 10, brews)).toBeUndefined()
    expect(getBagWeightWarning('missing', 5, brews)).toBeUndefined()
  })

  it('does not warn when weight is unknown or invalid', () => {
    expect(getBagWeightWarning('bag', undefined, brews)).toBeUndefined()
    expect(getBagWeightWarning('bag', 0, brews)).toBeUndefined()
    expect(getBagWeightWarning('bag', Number.NaN, brews)).toBeUndefined()
  })
})

describe('sortBeansByFinished', () => {
  it('places active bags first without changing the order within either group or the input', () => {
    const beans = [
      { id: 'finished-1', finished: true },
      { id: 'active-1', finished: false },
      { id: 'finished-2', finished: true },
      { id: 'active-2', finished: false },
    ]
    expect(sortBeansByFinished(beans).map((bean) => bean.id))
      .toEqual(['active-1', 'active-2', 'finished-1', 'finished-2'])
    expect(beans.map((bean) => bean.id)).toEqual(['finished-1', 'active-1', 'finished-2', 'active-2'])
    expect(sortBeansByFinished([])).toEqual([])
  })

  it('moves a bag between groups when its finished status changes', () => {
    const beans = [{ id: 'first', finished: false }, { id: 'second', finished: false }]
    const finished = [{ ...beans[0], finished: true }, beans[1]]
    expect(sortBeansByFinished(finished).map((bean) => bean.id)).toEqual(['second', 'first'])
    expect(sortBeansByFinished([{ ...finished[0], finished: false }, finished[1]]).map((bean) => bean.id))
      .toEqual(['first', 'second'])
  })
})

describe('getUniqueCopyName', () => {
  it('keeps duplicates unique within the field limit, including numbered copies', () => {
    const original = 'A'.repeat(200)
    const first = getUniqueCopyName(original, [original], 200)
    const second = getUniqueCopyName(original, [original, first], 200)
    expect(first).toBe(`${'A'.repeat(195)} copy`)
    expect(second).toBe(`${'A'.repeat(193)} copy 2`)
    expect(getUniqueCopyName('Coffee', ['Coffee copy', 'Coffee copy 2'], 200)).toBe('Coffee copy 3')
  })

  it('does not split a surrogate pair at the truncation boundary', () => {
    expect(getUniqueCopyName('abc☕😀', [], 10)).toBe('abc☕ copy')
  })
})

describe('reconcileBagAfterBrew', () => {
  const finishedBag: CoffeeBean = {
    id: 'bag', name: 'Coffee', roaster: '', country: '', region: '', process: '',
    varietals: [], notes: [], farm: '', remarks: '', price: 0, weightG: 250,
    remainingG: 80, finished: true, storage: '', color: '',
  }
  const oldBrew = { beanId: 'bag', beansG: 20 }

  it('updates finished bags when a brew is edited or deleted without changing their status', () => {
    expect(reconcileBagAfterBrew(finishedBag, oldBrew, { beanId: 'bag', beansG: 25 }))
      .toMatchObject({ remainingG: 75, finished: true })
    expect(reconcileBagAfterBrew(finishedBag, oldBrew, undefined))
      .toMatchObject({ remainingG: 100, finished: true })
  })

  it('handles moved brews and clamps the balance to the bag weight', () => {
    expect(reconcileBagAfterBrew(finishedBag, oldBrew, { beanId: 'other', beansG: 30 }).remainingG).toBe(100)
    expect(reconcileBagAfterBrew({ ...finishedBag, remainingG: 240 }, oldBrew, undefined).remainingG).toBe(250)
    expect(reconcileBagAfterBrew({ ...finishedBag, finished: false }, undefined, { beanId: 'bag', beansG: 100 }).remainingG).toBe(0)
    expect(reconcileBagAfterBrew(finishedBag, undefined, { beanId: 'other', beansG: 30 })).toBe(finishedBag)
  })

  it('applies the net dose change before clamping, including when a bag weight was reduced', () => {
    const fullBag = { ...finishedBag, weightG: 230, remainingG: 230 }
    expect(reconcileBagAfterBrew(fullBag, oldBrew, oldBrew).remainingG).toBe(230)
    expect(reconcileBagAfterBrew(fullBag, oldBrew, { beanId: 'bag', beansG: 25 }).remainingG).toBe(225)
    expect(reconcileBagAfterBrew(fullBag, oldBrew, { beanId: 'bag', beansG: 15 }).remainingG).toBe(230)
    expect(reconcileBagAfterBrew({ ...fullBag, finished: false }, oldBrew, oldBrew).remainingG).toBe(230)
  })

  it('keeps decimal doses and restored balances free of floating-point artifacts', () => {
    const activeBag = { ...finishedBag, finished: false, remainingG: 250 }
    const first = reconcileBagAfterBrew(activeBag, undefined, { beanId: 'bag', beansG: 15.1 })
    const second = reconcileBagAfterBrew(first, undefined, { beanId: 'bag', beansG: 15.2 })
    expect(second.remainingG).toBe(219.7)
    expect(reconcileBagAfterBrew(second, { beanId: 'bag', beansG: 15.2 }, undefined).remainingG).toBe(234.9)
    expect(getReactivatedBagWeight({ ...activeBag, remainingG: 0 }, [
      { beanId: 'bag', beansG: 15.1 }, { beanId: 'bag', beansG: 15.2 },
    ])).toBe(219.7)
  })

  it('keeps a finished zero-balance bag eligible for recalculation after a brew changes', () => {
    const emptyBag = { ...finishedBag, remainingG: 0 }
    const afterDelete = reconcileBagAfterBrew(emptyBag, oldBrew, undefined)
    const editedBrew = { beanId: 'bag', beansG: 15 }
    const afterEdit = reconcileBagAfterBrew(emptyBag, oldBrew, editedBrew)
    expect(getReactivatedBagWeight(afterDelete, [])).toBe(250)
    expect(getReactivatedBagWeight(afterEdit, [editedBrew, { beanId: 'other', beansG: 30 }])).toBe(235)
    expect(getReactivatedBagWeight(finishedBag, [oldBrew])).toBe(80)
    expect(reconcileBagAfterBrew({ ...emptyBag, finished: false }, oldBrew, undefined).remainingG).toBe(20)
  })

  it('does not track inventory on a bag with no known weight', () => {
    const bag = { ...finishedBag, weightG: undefined, remainingG: undefined }
    expect(reconcileBagAfterBrew(bag, undefined, { beanId: 'bag', beansG: 40 })).toBe(bag)
    expect(reconcileBagAfterBrew(bag, oldBrew, undefined)).toBe(bag)
    expect(getReactivatedBagWeight(bag, [oldBrew])).toBeUndefined()
  })
})

describe('hasEnoughCoffeeForBrew', () => {
  const bag = { id: 'bag', remainingG: 15 }
  const previous = { beanId: 'bag', beansG: 20 }

  it('blocks new doses above the balance and allows the exact balance', () => {
    expect(hasEnoughCoffeeForBrew(bag, undefined, 20)).toBe(false)
    expect(hasEnoughCoffeeForBrew(bag, undefined, 15)).toBe(true)
    expect(hasEnoughCoffeeForBrew({ ...bag, remainingG: 0 }, undefined, 0.1)).toBe(false)
  })

  it('allows brewing without a known balance but still rejects invalid doses', () => {
    expect(hasEnoughCoffeeForBrew({ id: 'bag' }, undefined, 100)).toBe(true)
    expect(hasEnoughCoffeeForBrew({ id: 'bag' }, undefined, Number.NaN)).toBe(false)
  })

  it('only credits the previous dose when editing a brew from the same bag', () => {
    expect(hasEnoughCoffeeForBrew(bag, previous, 35)).toBe(true)
    expect(hasEnoughCoffeeForBrew(bag, previous, 35.1)).toBe(false)
    expect(hasEnoughCoffeeForBrew(bag, { ...previous, beanId: 'other' }, 20)).toBe(false)
    expect(hasEnoughCoffeeForBrew({ ...bag, remainingG: 0 }, previous, 20)).toBe(true)
    expect(hasEnoughCoffeeForBrew({ ...bag, remainingG: 0 }, previous, 15)).toBe(true)
  })

  it('handles floating point balances without allowing an additional tenth of a gram', () => {
    const fractionalBag = { ...bag, remainingG: 0.3 - 0.2 }
    expect(hasEnoughCoffeeForBrew(fractionalBag, undefined, 0.1)).toBe(true)
    expect(hasEnoughCoffeeForBrew(fractionalBag, undefined, 0.2)).toBe(false)
    expect(hasEnoughCoffeeForBrew(bag, undefined, Number.NaN)).toBe(false)
  })
})

describe('getLatestBrew', () => {
  it('returns undefined when there are no brews', () => {
    expect(getLatestBrew([])).toBeUndefined()
  })

  describe('isProfileUsable', () => {
    const grinder: EquipmentItem = { id: 'grinder', type: 'Grinder', name: 'Grinder' }
    const brewer: EquipmentItem = { id: 'brewer', type: 'Brew method', name: 'Brewer' }
    const profile: EquipmentProfile = { id: 'profile', name: 'Profile', equipmentIds: ['grinder', 'brewer'] }

    it('allows active and legacy gear but blocks retired gear', () => {
      expect(isProfileUsable(profile, new Map([[grinder.id, grinder], [brewer.id, brewer]]))).toBe(true)
      expect(isProfileUsable(profile, new Map([[grinder.id, { ...grinder, retired: true }], [brewer.id, brewer]]))).toBe(false)
      expect(isProfileUsable(profile, new Map([[grinder.id, { ...grinder, retired: false }], [brewer.id, brewer]]))).toBe(true)
    })
  })

  describe('sortEquipmentByRetirement', () => {
    it('places retired gear last while preserving the original order within each group', () => {
      const gear: EquipmentItem[] = [
        { id: 'retired-1', type: 'Grinder', name: 'Old', retired: true },
        { id: 'active-1', type: 'Grinder', name: 'Active' },
        { id: 'retired-2', type: 'Grinder', name: 'Retired', retired: true },
        { id: 'active-2', type: 'Grinder', name: 'Another', retired: false },
      ]
      expect(sortEquipmentByRetirement(gear).map((item) => item.id))
        .toEqual(['active-1', 'active-2', 'retired-1', 'retired-2'])
      expect(gear[0].id).toBe('retired-1')
      expect(sortEquipmentByRetirement([{ ...gear[0], retired: false }, gear[1]]).map((item) => item.id))
        .toEqual(['retired-1', 'active-1'])
    })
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

describe('tasting note selection', () => {
  it('allows any number of Main Tastes alongside other descriptors', () => {
    const selected = toggleTastingNote([], 'Main Tastes: Sweet')
    expect(selected).toEqual(['Main Tastes: Sweet'])
    const withOther = toggleTastingNote(selected, 'Floral')
    expect(withOther).toEqual(['Main Tastes: Sweet', 'Floral'])
    const withTwo = toggleTastingNote(withOther, 'Main Tastes: Bitter')
    expect(toggleTastingNote(withTwo, 'Main Tastes: Umami')).toEqual([
      'Main Tastes: Sweet', 'Floral', 'Main Tastes: Bitter', 'Main Tastes: Umami',
    ])
    expect(selected).toEqual(['Main Tastes: Sweet'])
  })

  it('removes selected notes without removing other selections', () => {
    const selected = ['Main Tastes: Sweet', 'Main Tastes: Bitter', 'Floral']
    expect(toggleTastingNote(selected, 'Main Tastes: Sweet')).toEqual(['Main Tastes: Bitter', 'Floral'])
    expect(toggleTastingNote(['Floral'], 'Floral')).toEqual([])
  })
})

describe('tasting', () => {
  it('doubles legacy star ratings unless a score is saved', () => {
    expect(getBrewScore({ rating: 4 })).toBe(8)
    expect(getBrewScore({ rating: 0 })).toBeUndefined()
    expect(getBrewScore({ rating: 4, score: 0 })).toBe(0)
  })

  it('drops empty tasting entries and trims notes', () => {
    expect(cleanTasting({ aroma: { note: '  ' }, body: {} })).toBeUndefined()
    expect(cleanTasting({ aroma: { intensity: undefined, quality: 3, note: ' Jasmine ' }, finish: {} }))
      .toEqual({ aroma: { quality: 3, note: 'Jasmine' } })
  })
})
