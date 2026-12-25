import { TASTING_ATTRIBUTES, type Brew, type CoffeeBean, type EquipmentItem, type EquipmentProfile, type Tasting, type TemperatureUnit } from './model'

export function getFormText(form: Pick<FormData, 'get'>, name: string): string {
  return String(form.get(name) ?? '').trim()
}

export function trimTags(values: readonly string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean)
}

export function normalizeTags(values: readonly string[]): string[] {
  const tags = trimTags(values.flatMap((value) => value.split(',')))
  const seen = new Set<string>()
  return tags.filter((value) => {
    const key = value.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function getTagAdditions(existing: readonly string[], value: string): { additions: string[]; duplicates: string[] } {
  const seen = new Map(trimTags(existing).map((tag) => [tag.toLowerCase(), tag]))
  const additions: string[] = []
  const duplicateKeys = new Set<string>()
  const duplicates: string[] = []
  for (const tag of trimTags(value.split(','))) {
    const key = tag.toLowerCase()
    const previous = seen.get(key)
    if (previous !== undefined) {
      if (!duplicateKeys.has(key)) {
        duplicates.push(previous)
        duplicateKeys.add(key)
      }
    } else {
      seen.set(key, tag)
      additions.push(tag)
    }
  }
  return { additions, duplicates }
}

export function getFormTags(form: Pick<FormData, 'get'>, name: string): string[] {
  return normalizeTags([getFormText(form, name), getFormText(form, `${name}Entry`)])
}

function celsiusToDisplay(value: number, unit: TemperatureUnit): number {
  const converted = unit === 'F' ? value * 9 / 5 + 32 : value
  return unit === 'F' ? Math.round(converted) : Number(converted.toFixed(1))
}

export function getDefaultBrewTemperature(brew: Pick<Brew, 'temperatureC'> | undefined, unit: TemperatureUnit): number {
  return celsiusToDisplay(brew?.temperatureC ?? 93, unit)
}

export function formatTemperature(value: number, unit: TemperatureUnit): string {
  return `${celsiusToDisplay(value, unit)} °${unit}`
}

export function getDrawdownFields(seconds: number | null | undefined): { minutes: number | ''; seconds: number | '' } {
  return seconds == null
    ? { minutes: '', seconds: '' }
    : { minutes: Math.floor(seconds / 60), seconds: seconds % 60 }
}

export function formatDrawdown(seconds: number | null | undefined): string {
  return seconds == null ? '' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function getStoredBrewTemperature(
  value: number,
  unit: TemperatureUnit,
  sourceBrew: Pick<Brew, 'temperatureC'> | undefined,
): number {
  if (sourceBrew && value === getDefaultBrewTemperature(sourceBrew, unit)) return sourceBrew.temperatureC
  return Number((unit === 'F' ? (value - 32) * 5 / 9 : value).toFixed(1))
}

export function getGeneratedBeanName(
  bean: Pick<CoffeeBean, 'country' | 'region' | 'farm' | 'process'>,
  maxLength: number,
): string {
  return [bean.country, bean.region, bean.farm, bean.process]
    .map((value) => value.trim())
    .filter(Boolean)
    .join(' · ')
    .slice(0, maxLength)
}

export function getUniqueCopyName(original: string, existingNames: readonly string[], maxLength: number): string {
  const names = new Set(existingNames)
  let number = 1
  let name: string
  do {
    const suffix = number === 1 ? ' copy' : ` copy ${number}`
    const prefix = original.slice(0, maxLength - suffix.length).replace(/[\uD800-\uDBFF]$/, '')
    name = `${prefix}${suffix}`
    number += 1
  } while (names.has(name))
  return name
}

export function getBrewedCoffeeWeight(beanId: string, brews: readonly Pick<Brew, 'beanId' | 'beansG'>[]): number {
  return Number(brews.reduce((total, brew) => brew.beanId === beanId ? total + brew.beansG : total, 0).toFixed(8))
}

export function getBagWeightWarning(beanId: string, weightG: number | undefined, brews: readonly Pick<Brew, 'beanId' | 'beansG'>[]): number | undefined {
  if (weightG === undefined || !Number.isFinite(weightG) || weightG <= 0) return undefined
  const brewed = getBrewedCoffeeWeight(beanId, brews)
  return brewed > weightG ? brewed : undefined
}

export function getRemainingBagWeight(
  bean: Pick<CoffeeBean, 'id' | 'remainingG' | 'weightG'> | undefined,
  weightG: number | undefined,
  brews: readonly Pick<Brew, 'beanId' | 'beansG'>[] = [],
): number | undefined {
  if (weightG === undefined) return undefined
  if (!bean) return weightG
  if (bean.weightG === undefined || bean.remainingG === undefined) {
    return Math.max(0, Number((weightG - getBrewedCoffeeWeight(bean.id, brews)).toFixed(8)))
  }
  return Math.max(0, Math.min(weightG, Number((bean.remainingG + weightG - bean.weightG).toFixed(8))))
}

export function getReactivatedBagWeight(
  bean: Pick<CoffeeBean, 'id' | 'remainingG' | 'weightG'>,
  brews: readonly Pick<Brew, 'beanId' | 'beansG'>[],
): number | undefined {
  if (bean.weightG === undefined) return undefined
  if (bean.remainingG !== undefined && bean.remainingG > 0) return bean.remainingG
  return Math.max(0, Number((bean.weightG - getBrewedCoffeeWeight(bean.id, brews)).toFixed(8)))
}

export function hasEnoughCoffeeForBrew(
  bean: Pick<CoffeeBean, 'id' | 'remainingG'>,
  previousBrew: Pick<Brew, 'beanId' | 'beansG'> | undefined,
  nextDose: number,
): boolean {
  if (!Number.isFinite(nextDose)) return false
  if (bean.remainingG === undefined) return true
  const previousDose = previousBrew?.beanId === bean.id ? previousBrew.beansG : 0
  return nextDose - previousDose <= bean.remainingG + 1e-9
}

export function reconcileBagAfterBrew(
  bean: CoffeeBean,
  previousBrew: Pick<Brew, 'beanId' | 'beansG'> | undefined,
  nextBrew: Pick<Brew, 'beanId' | 'beansG'> | undefined,
): CoffeeBean {
  if (bean.weightG === undefined || bean.remainingG === undefined) return bean
  // A finished zero-balance bag may be legacy data; recalculate it when reactivated.
  if (bean.finished && bean.remainingG === 0) return bean
  const previousDose = previousBrew?.beanId === bean.id ? previousBrew.beansG : 0
  const nextDose = nextBrew?.beanId === bean.id ? nextBrew.beansG : 0
  if (previousDose === nextDose) return bean
  const remainingG = Math.max(0, Math.min(bean.weightG, Number((bean.remainingG + previousDose - nextDose).toFixed(8))))
  return remainingG === bean.remainingG ? bean : { ...bean, remainingG }
}

export function isProfileUsable(profile: EquipmentProfile, equipmentById: ReadonlyMap<string, EquipmentItem>): boolean {
  return profile.equipmentIds.every((id) => !equipmentById.get(id)?.retired)
}

export function sortBeansByFinished<T extends Pick<CoffeeBean, 'finished'>>(beans: readonly T[]): T[] {
  return [...beans].sort((a, b) => Number(a.finished) - Number(b.finished))
}

export function sortEquipmentByRetirement(equipment: readonly EquipmentItem[]): EquipmentItem[] {
  return [...equipment].sort((a, b) => Number(Boolean(a.retired)) - Number(Boolean(b.retired)))
}

export function getLatestBrew(brews: readonly Brew[]): Brew | undefined {
  return brews.reduce<Brew | undefined>(
    (latest, brew) => !latest || brew.brewedAt.localeCompare(latest.brewedAt) > 0 ? brew : latest,
    undefined,
  )
}

export function getDefaultBeanId({
  editingBeanId,
  selectedBeanId,
  previousBeanId,
  brewableBeanIds,
}: {
  editingBeanId?: string
  selectedBeanId: string | null
  previousBeanId?: string
  brewableBeanIds: readonly string[]
}): string | undefined {
  if (editingBeanId) return editingBeanId
  return [selectedBeanId, previousBeanId, brewableBeanIds[0]]
    .find((id): id is string => Boolean(id && brewableBeanIds.includes(id)))
}

export function toggleTastingNote(selected: readonly string[], note: string): string[] {
  return selected.includes(note) ? selected.filter((item) => item !== note) : [...selected, note]
}

export function getBrewScore(brew: Pick<Brew, 'score' | 'rating'>): number | undefined {
  return brew.score ?? (brew.rating > 0 ? brew.rating * 2 : undefined)
}

export function cleanTasting(tasting: Tasting): Tasting | undefined {
  const cleaned: Tasting = {}
  for (const { key } of TASTING_ATTRIBUTES) {
    const { intensity, quality, note } = tasting[key] ?? {}
    const trimmed = note?.trim()
    if (intensity === undefined && quality === undefined && !trimmed) continue
    cleaned[key] = {
      ...(intensity !== undefined && { intensity }),
      ...(quality !== undefined && { quality }),
      ...(trimmed && { note: trimmed }),
    }
  }
  return Object.keys(cleaned).length ? cleaned : undefined
}
