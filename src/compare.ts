import { getDefaultBrewTemperature, getStoredBrewTemperature } from './journalRules'
import { TASTING_ATTRIBUTES, type Brew, type Comparison, type CupKey, type TastingAttribute, type TemperatureUnit } from './model'

export type CupSettings = {
  beanId: string
  recipeId: string
  waterId: string
  profileId: string
  grindSize: string
  temperature: string
  beansG: string
  waterG: string
}

const SETTING_LABELS: Record<keyof CupSettings, string> = {
  beanId: 'Coffee',
  recipeId: 'Recipe',
  waterId: 'Water',
  profileId: 'Gear',
  grindSize: 'Grind',
  temperature: 'Temperature',
  beansG: 'Dose',
  waterG: 'Water weight',
}

export function getSettingDifferences(a: CupSettings, b: CupSettings): string[] {
  return (Object.keys(SETTING_LABELS) as (keyof CupSettings)[])
    .filter((key) => a[key] !== b[key])
    .map((key) => SETTING_LABELS[key])
}

/** Which cup was rated higher, once both are rated. */
export function getHigherCup(a: number | undefined, b: number | undefined): CupKey | 'same' | undefined {
  if (a === undefined || b === undefined) return undefined
  return a === b ? 'same' : a > b ? 'a' : 'b'
}

/** Attributes where the cups differ, largest rating gap first. */
export function getBiggestDifferences(a: Brew, b: Brew): TastingAttribute[] {
  return TASTING_ATTRIBUTES
    .map(({ key }) => {
      const gap = (['intensity', 'quality'] as const).reduce((total, scale) => {
        const from = a.tasting?.[key]?.[scale]
        const to = b.tasting?.[key]?.[scale]
        return total + (from === undefined || to === undefined ? 0 : Math.abs(from - to))
      }, 0)
      return { key, gap }
    })
    .filter(({ gap }) => gap > 0)
    .sort((x, y) => y.gap - x.gap)
    .map(({ key }) => key)
}

/** A comparison is only usable while both of its brews still exist. */
export function findComparisonForBrew(
  comparisons: readonly Comparison[],
  brews: readonly Pick<Brew, 'id'>[],
  brewId: string,
): Comparison | undefined {
  return comparisons.find((comparison) =>
    comparison.brewIds.includes(brewId) && comparison.brewIds.every((id) => brews.some((brew) => brew.id === id)))
}

export function compareDraftKey(userId: string): string {
  return `coflog-compare:${userId}`
}

/** A resumed draft may have been typed before the temperature setting changed. */
export function convertDraftTemperature(value: string, from: TemperatureUnit, to: TemperatureUnit): string {
  if (from === to || value === '') return value
  return String(getDefaultBrewTemperature({ temperatureC: getStoredBrewTemperature(Number(value), from, undefined) }, to))
}
