import type { Brew } from './model'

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

export function isMainTasteNote(note: string) {
  return note.startsWith('Main Tastes: ') || note.startsWith('Main Tastes (2): ')
}

export function canSelectMainTasteNote(selected: readonly string[], note: string) {
  return !isMainTasteNote(note) ||
    selected.includes(note) ||
    selected.filter(isMainTasteNote).length < 2
}

export function hasValidMainTasteSelection(notes: readonly string[]) {
  const count = notes.filter(isMainTasteNote).length
  return count === 0 || count === 2
}
