import { isAppData } from '../functions/api/journalValidation'
import type { AppData } from './model'

export type JournalDraft = {
  key: string
  data: AppData
  version: number | null
  savedAt: number
}

function draftPrefix(userId: string): string {
  return `coflog.pending.${userId}.`
}

export function newDraftKey(userId: string): string {
  return `${draftPrefix(userId)}${crypto.randomUUID()}`
}

function serializeDraft(draft: JournalDraft): string {
  return JSON.stringify({
    data: draft.data,
    version: draft.version,
    savedAt: draft.savedAt,
  })
}

export function writeDraft(storage: Storage, draft: JournalDraft, replacedDraft?: JournalDraft): void {
  storage.setItem(draft.key, serializeDraft(draft))
  if (
    replacedDraft && replacedDraft.key !== draft.key &&
    storage.getItem(replacedDraft.key) === serializeDraft(replacedDraft)
  ) {
    storage.removeItem(replacedDraft.key)
  }
}

export function readDrafts(storage: Storage, userId: string): JournalDraft[] {
  const drafts: JournalDraft[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key?.startsWith(draftPrefix(userId))) continue
    const raw = storage.getItem(key)
    if (raw === null) throw new Error('A saved recovery copy is no longer available.')
    const value: unknown = JSON.parse(raw)
    if (
      typeof value !== 'object' || value === null ||
      !('data' in value) || !isAppData(value.data) ||
      !('version' in value) || (value.version !== null && (typeof value.version !== 'number' || !Number.isSafeInteger(value.version) || value.version < 0)) ||
      !('savedAt' in value) || typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)
    ) throw new Error('A saved recovery copy could not be read. It has not been deleted.')
    drafts.push({ key, data: value.data, version: value.version, savedAt: value.savedAt })
  }
  return drafts.sort((a, b) => b.savedAt - a.savedAt)
}
