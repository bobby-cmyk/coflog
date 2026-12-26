import { formatDrawdown, formatTemperature, getBrewScore } from './journalRules'
import type { Brew, TemperatureUnit } from './model'

type RecordNames = ReadonlyMap<string, { name: string }>

/** What was done differently from an earlier brew. Values missing on either side are not reported. */
export function getBrewChanges(
  previous: Brew,
  next: Brew,
  { recipes, waters, profiles, temperatureUnit }: { recipes: RecordNames; waters: RecordNames; profiles: RecordNames; temperatureUnit: TemperatureUnit },
): string[] {
  const changes: string[] = []
  const add = (label: string, from: string, to: string) => {
    if (from && to && from !== to) changes.push(`${label} ${from} → ${to}`)
  }
  const addRecord = (label: string, records: RecordNames, from: string, to: string) => {
    if (from !== to) changes.push(`${label} → ${records.get(to)?.name ?? 'unavailable'}`)
  }
  add('Grind', String(previous.grindSize ?? ''), String(next.grindSize ?? ''))
  add('Temp', formatTemperature(previous.temperatureC, temperatureUnit), formatTemperature(next.temperatureC, temperatureUnit))
  add('Dose', `${previous.beansG} g`, `${next.beansG} g`)
  add('Water', `${previous.waterG} g`, `${next.waterG} g`)
  addRecord('Recipe', recipes, previous.recipeId, next.recipeId)
  addRecord('Water source', waters, previous.waterId, next.waterId)
  addRecord('Gear', profiles, previous.profileId, next.profileId)
  add('Drawdown', formatDrawdown(previous.drawdownSeconds), formatDrawdown(next.drawdownSeconds))
  return changes
}

/** Score movement from an earlier brew, once both are scored. */
export function getScoreChange(previous: Brew, next: Brew): number | undefined {
  const from = getBrewScore(previous)
  const to = getBrewScore(next)
  return from === undefined || to === undefined ? undefined : to - from
}
