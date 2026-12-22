import { describe, expect, it } from 'vitest'
import { readDrafts, writeDraft } from '../src/journalDrafts'
import { initialData } from '../src/model'

function memoryStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() { return entries.size },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => { entries.delete(key) },
    setItem: (key, value) => { entries.set(key, value) },
  }
}

describe('journal recovery copies', () => {
  it('keeps separate account and tab copies, with their original cloud versions', () => {
    const storage = memoryStorage()
    const first = { key: 'coflog.pending.user-one.first', data: initialData(), version: 5, savedAt: 1 }
    const second = { key: 'coflog.pending.user-one.second', data: { ...initialData(), waters: [{ id: 'w', name: 'Water' }] }, version: null, savedAt: 2 }
    const other = { key: 'coflog.pending.user-two.first', data: initialData(), version: 7, savedAt: 3 }
    writeDraft(storage, first)
    writeDraft(storage, second)
    writeDraft(storage, other)
    expect(readDrafts(storage, 'user-one')).toEqual([second, first])
    expect(readDrafts(storage, 'user-two')).toEqual([other])
  })

  it('reports an unreadable copy without deleting it', () => {
    const storage = memoryStorage()
    storage.setItem('coflog.pending.user.bad', '{"data":null}')
    expect(() => readDrafts(storage, 'user')).toThrow('could not be read')
    expect(storage.getItem('coflog.pending.user.bad')).toBe('{"data":null}')
  })

  it('replaces an unchanged recovery copy after saving its new copy', () => {
    const storage = memoryStorage()
    const original = { key: 'coflog.pending.user.old', data: initialData(), version: 5, savedAt: 1 }
    const reopened = { ...original, key: 'coflog.pending.user.new', savedAt: 2 }
    writeDraft(storage, original)

    writeDraft(storage, reopened, original)

    expect(readDrafts(storage, 'user')).toEqual([reopened])
  })

  it('preserves a recovery copy changed elsewhere while it was being opened', () => {
    const storage = memoryStorage()
    const original = { key: 'coflog.pending.user.old', data: initialData(), version: 5, savedAt: 1 }
    const changed = { ...original, data: { ...original.data, waters: [{ id: 'w', name: 'Updated elsewhere' }] } }
    const reopened = { ...original, key: 'coflog.pending.user.new', savedAt: 3 }
    writeDraft(storage, changed)

    writeDraft(storage, reopened, original)

    expect(readDrafts(storage, 'user')).toEqual([reopened, changed])
  })

  it('keeps the original if writing its replacement fails', () => {
    const storage = memoryStorage()
    const original = { key: 'coflog.pending.user.old', data: initialData(), version: 5, savedAt: 1 }
    writeDraft(storage, original)
    const failingStorage = { ...storage, setItem: () => { throw new Error('Storage unavailable') } }

    expect(() => writeDraft(failingStorage, { ...original, key: 'coflog.pending.user.new' }, original)).toThrow('Storage unavailable')
    expect(readDrafts(storage, 'user')).toEqual([original])
  })
})
