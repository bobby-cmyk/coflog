import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import JSZip from 'jszip'
import {
  ArrowRight,
  Check,
  Cog,
  Funnel,
  Scale,
  Settings,
} from 'lucide-react'
import {
  initialData,
  type AppData,
  type Brew,
  type CoffeeBean,
  type EquipmentItem,
  type EquipmentProfile,
  type Recipe,
  type TemperatureUnit,
  type WaterProduct,
} from './model'
import { coffeeOriginRegions, estimateCoffeeOriginElevation } from './coffeeOrigins'
import { getCurrencyOptions } from './currencies'
import { newDraftKey, readDrafts, writeDraft, type JournalDraft } from './journalDrafts'
import {
  formatDrawdown,
  formatTemperature,
  getBagWeightWarning,
  getDrawdownFields,
  getFormTags,
  getFormText,
  getLatestBrew,
  getTagAdditions,
  getDefaultBeanId,
  getDefaultBrewTemperature,
  getGeneratedBeanName,
  getReactivatedBagWeight,
  getRemainingBagWeight,
  getStoredBrewTemperature,
  getUniqueCopyName,
  hasEnoughCoffeeForBrew,
  isProfileUsable,
  reconcileBagAfterBrew,
  sortBeansByFinished,
  sortEquipmentByRetirement,
  cleanTasting,
  getBrewScore,
  trimTags,
} from './journalRules'
import { TastingFields, TastingSummary } from './TastingFields'
import { CompareSession, type CompareStart } from './CompareSession'
import { ComparisonResults } from './ComparisonResults'
import { compareDraftKey, findComparisonForBrew } from './compare'
import { getBrewChanges, getScoreChange } from './brewChanges'
import { FlavourPicker } from './FlavourPicker'
import { normalizeTastingNote, tastingNoteLabel } from './flavourWheel'
import { TASTING_ATTRIBUTES, type Tasting, type Comparison } from './model'
import './App.css'

type Section = 'coffee' | 'water' | 'recipes' | 'equipment'
type Modal = 'brew' | 'coffee' | 'water' | 'recipe' | 'equipment' | 'profile' | 'settings' | null
type EditTarget = { kind: 'coffee' | 'water' | 'recipe' | 'equipment' | 'profile' | 'brew'; id: string }
type DetailTarget = { kind: 'water' | 'recipe' | 'equipment' | 'profile'; id: string }
type EquipmentKind = 'Brew method' | 'Kettle' | 'Grinder' | 'Scale'
type SetupStepId = 'equipment' | 'profile' | 'recipes' | 'water' | 'bags'
const equipmentKinds: EquipmentKind[] = ['Brew method', 'Kettle', 'Grinder', 'Scale']
const equipmentLabels: Record<EquipmentKind, string> = {
  'Brew method': 'Brewers',
  Kettle: 'Kettles',
  Grinder: 'Grinders',
  Scale: 'Scales',
}
const equipmentIcons = {
  'Brew method': Funnel,
  Kettle: KettleIcon,
  Grinder: Cog,
  Scale,
}
const equipmentExamples: Record<EquipmentKind, string> = {
  'Brew method': 'e.g. V60',
  Kettle: 'e.g. Hario Buono',
  Grinder: 'e.g. Comandante C40',
  Scale: 'e.g. Acaia Lunar',
}
const FIELD_LIMITS = {
  text: 200,
  longText: 5_000,
  tastingNote: 500,
  recipeInstructions: 12_000,
  tag: 100,
  tags: 50,
  coffeeBagPrice: 1_000_000,
  coffeeBagWeightG: 100_000,
  elevationMasl: 10_000,
  grindSize: 1_000,
  coffeeDoseG: 2_000,
  waterWeightG: 20_000,
  drawdownMinutes: 10_080,
  equipmentPrice: 10_000_000,
} as const

function formHasOverlongText(form: HTMLFormElement): boolean {
  return Array.from(form.elements).some((element) =>
    (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) &&
    element.maxLength >= 0 &&
    (element instanceof HTMLInputElement && element.type === 'hidden' ? element.value.length : element.value.trim().length) > element.maxLength,
  )
}

function formHasBlankRequiredText(form: HTMLFormElement): boolean {
  const blank = Array.from(form.elements).find((element) =>
    (element instanceof HTMLInputElement && element.type === 'text' || element instanceof HTMLTextAreaElement) &&
    element.required && !element.value.trim(),
  )
  if (blank instanceof HTMLInputElement || blank instanceof HTMLTextAreaElement) blank.focus()
  return Boolean(blank)
}

function KettleIcon({ size }: { size: number }) {
  return (
    <svg aria-hidden="true" fill="none" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width={size}>
      <path d="M6 9h12v8a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V9Z" />
      <path d="M18 11h1.5a2.5 2.5 0 0 1 0 5H18M6 11H4a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2M9 9V6h6v3M10 6V4h4v2" />
      <path d="m18 10 3-3-1-3-3 4" />
    </svg>
  )
}

type JournalUser = { id: string; email: string }
type AppStatus = 'loading' | 'signed-out' | 'error' | 'local-error' | 'importing' | 'recovering' | 'ready'

const STORAGE_KEY = 'coflog.v1'
const LOCAL_OWNER_KEY = 'coflog.v1.owner'
const beanColors = ['clay', 'sage', 'ochre']
const coffeeProcessingOptions = [
  'Washed',
  'Fully washed',
  'Natural',
  'Honey',
  'Pulped natural',
  'Wet hulled',
  'Semi-washed',
  'Anaerobic fermentation',
  'Carbonic maceration',
  'Lactic fermentation',
  'Double fermentation',
  'Co-fermentation',
  'Thermal shock',
  'Monsooned',
]
const coffeeVarietalSuggestions = [
  'Bourbon',
  'Catuai',
  'Caturra',
  'Castillo',
  'Catimor',
  'Chiroso',
  'Ethiopian landrace',
  'Gesha',
  'Java',
  'Laurina',
  'Maragogipe',
  'Mundo Novo',
  'Pacamara',
  'Pacas',
  'Parainema',
  'Pink Bourbon',
  'Ruiru 11',
  'SL28',
  'SL34',
  'Sudan Rume',
  'Typica',
  'Wush Wush',
]
const coffeeTastingNoteSuggestions = [
  'Almond',
  'Apple',
  'Apricot',
  'Bergamot',
  'Blackcurrant',
  'Blueberry',
  'Brown sugar',
  'Caramel',
  'Cherry',
  'Chocolate',
  'Citrus',
  'Cocoa',
  'Cranberry',
  'Dried fruit',
  'Floral',
  'Grape',
  'Hazelnut',
  'Honey',
  'Jasmine',
  'Lemon',
  'Lime',
  'Mango',
  'Maple syrup',
  'Orange',
  'Peach',
  'Pear',
  'Pineapple',
  'Plum',
  'Raspberry',
  'Rose',
  'Strawberry',
  'Tangerine',
  'Vanilla',
]
type StoredCoffeeBean = Omit<CoffeeBean, 'country' | 'region' | 'elevationMin' | 'elevationMax' | 'varietals'> & {
  country?: unknown
  region?: unknown
  origin?: unknown
  elevation?: unknown
  elevationMin?: unknown
  elevationMax?: unknown
  varietals?: unknown
}
type StoredRecipe = Omit<Recipe, 'instructions'> & { instructions?: string[] | string; method?: unknown }
type StoredAppData = Omit<Partial<AppData>, 'beans' | 'recipes'> & {
  beans?: StoredCoffeeBean[]
  recipes?: StoredRecipe[]
  displayName?: unknown
  cafeTastings?: unknown
}

function normalizeJournalData(stored: StoredAppData): AppData {
  const normalized = { ...stored }
  delete normalized.displayName
  delete normalized.cafeTastings
  const base = initialData()
  const storedBeans: StoredCoffeeBean[] = normalized.beans ?? base.beans
  const storedRecipes: StoredRecipe[] = normalized.recipes ?? base.recipes
  return {
    ...base,
    ...normalized,
    temperatureUnit: normalized.temperatureUnit === 'F' ? 'F' : 'C',
    beans: storedBeans.map((bean) => {
      const legacyOrigin = typeof bean.origin === 'string' ? bean.origin : ''
      const originParts = legacyOrigin.split(/\s*[·,/]\s*/).map((part) => part.trim()).filter(Boolean)
      const storedCountry = typeof bean.country === 'string' ? bean.country.trim() : ''
      const storedRegion = typeof bean.region === 'string' ? bean.region.trim() : ''
      const storedCountryParts = storedCountry
        ? storedRegion ? [storedCountry] : storedCountry.split(/\s*[·,/]\s*/).map((part) => part.trim()).filter(Boolean)
        : []
      const migratedOriginParts = originParts.length ? originParts : storedCountryParts
      const legacyElevations = typeof bean.elevation === 'string'
        ? bean.elevation.match(/\d[\d,]*/g)?.map((value) => Number(value.replaceAll(',', ''))).filter(Number.isFinite) ?? []
        : []
      const normalizedBean = { ...bean }
      delete normalizedBean.origin
      delete normalizedBean.elevation
      return {
        ...normalizedBean,
        notes: Array.isArray(bean.notes) ? trimTags(bean.notes.filter((value): value is string => typeof value === 'string')) : [],
        remainingG: typeof bean.remainingG === 'number' && Number.isFinite(bean.remainingG)
          ? Number(bean.remainingG.toFixed(8))
          : bean.remainingG,
        roastedAt: typeof bean.roastedAt === 'string' ? bean.roastedAt : '',
        country: storedCountry ? storedCountryParts[0] ?? storedCountry : originParts[0] ?? '',
        region: storedRegion || migratedOriginParts.slice(1).join(' · '),
        elevationMin: typeof bean.elevationMin === 'number' && Number.isFinite(bean.elevationMin)
          ? bean.elevationMin
          : legacyElevations[0],
        elevationMax: typeof bean.elevationMax === 'number' && Number.isFinite(bean.elevationMax)
          ? bean.elevationMax
          : legacyElevations[1] ?? (legacyElevations.length === 1 ? legacyElevations[0] : undefined),
        varietals: Array.isArray(bean.varietals)
          ? bean.varietals.filter((value): value is string => typeof value === 'string').map((value) => value.trim()).filter(Boolean)
          : typeof bean.varietals === 'string'
            ? bean.varietals.split(',').map((value) => value.trim()).filter(Boolean)
            : [],
      }
    }),
    recipes: storedRecipes.map((recipe) => {
      const normalizedRecipe = { ...recipe }
      delete normalizedRecipe.method
      const instructions = Array.isArray(recipe.instructions)
        ? recipe.instructions.filter((step): step is string => typeof step === 'string').join('\n')
        : typeof recipe.instructions === 'string'
          ? recipe.instructions
          : recipe.description ?? ''
      return {
        ...normalizedRecipe,
        instructions,
      }
    }),
    waters: (normalized.waters ?? base.waters).map((water) => ({ ...water })),
    equipment: (normalized.equipment ?? base.equipment).map((item) => ({
      ...item,
      type: item.type === 'Brewer' ? 'Brew method' : item.type,
    })),
  }
}

function readData(): AppData {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === null) throw new Error('Local journal is no longer available.')
    const parsed: unknown = JSON.parse(saved)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('Local journal is not an object.')
    }
    return normalizeJournalData(parsed as StoredAppData)
  } catch (error) {
    console.error('Could not read saved coffee journal data.', error)
    throw new Error('Could not read your local journal. Your local data has not been deleted.')
  }
}

function hasLocalJournal(): boolean {
  return localStorage.getItem(STORAGE_KEY) !== null
}

function formatCurrency(value: number, currency: string) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(value)
}

function formatElevationRange(min?: number, max?: number) {
  if (min !== undefined && max !== undefined) {
    return min === max ? min.toLocaleString() : `${min.toLocaleString()}–${max.toLocaleString()}`
  }
  if (min !== undefined) return `≥ ${min.toLocaleString()}`
  if (max !== undefined) return `≤ ${max.toLocaleString()}`
  return ''
}

function formatDate(value: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime()) ? 'Invalid date' : new Intl.DateTimeFormat(undefined, options).format(date)
}

function dateInputValue() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function equipmentItemLabel(type: string) {
  return type === 'Brew method' ? 'Brewer' : type
}

function recordAddedAt(existing?: { addedAt?: string }) {
  return existing ? existing.addedAt : dateInputValue()
}

function uid() {
  return crypto.randomUUID()
}

function csvCell(value: unknown) {
  const text = value == null ? '' : Array.isArray(value) ? value.join('; ') : String(value)
  const safe = /^\s*[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

function createCsv(rows: Record<string, unknown>[], columns: string[] = []) {
  const headers = columns.length ? columns : rows.length ? Object.keys(rows[0]) : []
  return [headers.map(csvCell).join(','), ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(','))].join('\r\n')
}

async function responseError(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { error?: unknown }
    if (typeof body.error === 'string') return body.error
  } catch {
    // Keep the caller's fallback when the response is not JSON.
  }
  return fallback
}

async function readCloudJournal(response: Response): Promise<{ data: StoredAppData | null; version: number | null }> {
  const result = await response.json() as { data: StoredAppData | null; version: unknown }
  if (
    (result.data === null && result.version !== null) ||
    (result.data !== null && (typeof result.version !== 'number' || !Number.isSafeInteger(result.version) || result.version < 0))
  ) throw new Error('The cloud journal version is invalid. Reload and try again.')
  if (result.version === null || typeof result.version === 'number') return { data: result.data, version: result.version }
  throw new Error('The cloud journal version is invalid. Reload and try again.')
}

async function savedJournalVersion(response: Response): Promise<number> {
  const result = await response.json() as { version: unknown }
  if (typeof result.version !== 'number' || !Number.isSafeInteger(result.version) || result.version < 0) {
    throw new Error('The cloud did not confirm the journal version. Reload and check your recovery copy.')
  }
  return result.version
}

async function getCurrentUser(): Promise<JournalUser | null> {
  const response = await fetch('/api/auth/me')
  if (response.status === 401) return null
  if (!response.ok) throw new Error(await responseError(response, 'Could not check your sign-in.'))
  const result = await response.json() as { user: JournalUser }
  return result.user
}

function NavItem({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean
  label: string
  count?: string
  onClick: () => void
}) {
  return (
    <button className={`nav-item${active ? ' active' : ''}`} onClick={onClick} type="button">
      <span>{label}</span>
      {count && <span className="nav-count">{count}</span>}
    </button>
  )
}

function JournalApp({
  initialJournal,
  initialVersion,
  recoveredDraft,
  user,
  onSignOut,
  onDeleteAccount,
  onOpenCloud,
  syncWarning,
}: {
  initialJournal: AppData
  initialVersion: number | null
  recoveredDraft: JournalDraft | null
  user: JournalUser
  onSignOut: () => Promise<void>
  onDeleteAccount: () => Promise<void>
  onOpenCloud: () => void
  syncWarning: string
}) {
  const [data, setData] = useState<AppData>(() => ({
    ...initialData(),
    ...initialJournal,
    temperatureUnit: initialJournal.temperatureUnit === 'F' ? 'F' : 'C',
  }))
  const [activeSection, setActiveSection] = useState<Section>('coffee')
  const [modal, setModal] = useState<Modal>(null)
  const [editingRecord, setEditingRecord] = useState<EditTarget | null>(null)
  const [selectedBeanId, setSelectedBeanId] = useState<string | null>(null)
  const [viewBrewId, setViewBrewId] = useState<string | null>(null)
  const [viewRecord, setViewRecord] = useState<DetailTarget | null>(null)
  const [returnToBrewId, setReturnToBrewId] = useState<string | null>(null)
  const [selectedEquipmentKind, setSelectedEquipmentKind] = useState<EquipmentKind>('Grinder')
  const [brewNotes, setBrewNotes] = useState<string[]>([])
  const [brewTasting, setBrewTasting] = useState<Tasting>({})
  const [compareStart, setCompareStart] = useState<CompareStart | null>(null)
  const [viewComparisonId, setViewComparisonId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [brewDose, setBrewDose] = useState(15)
  const [brewWater, setBrewWater] = useState(250)
  const [bagWeightInput, setBagWeightInput] = useState('')
  const [saveError, setSaveError] = useState('')
  const [refreshError, setRefreshError] = useState('')
  const [retrySave, setRetrySave] = useState(0)
  const [signOutError, setSignOutError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [saving, setSaving] = useState(Boolean(recoveredDraft))
  const [draftError, setDraftError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [draftKey] = useState(() => newDraftKey(user.id))
  const versionRef = useRef(initialVersion)
  const savedDataRef = useRef<AppData | null>(recoveredDraft ? null : data)
  const recoveredDraftRef = useRef(recoveredDraft)
  const conflictRef = useRef(false)
  const modalRef = useRef(modal)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const pendingSaveTimer = useRef<number | null>(null)
  const pendingSaveCount = useRef(0)
  const refreshAfterSave = useRef(false)
  const refreshInProgress = useRef(false)
  const dataRef = useRef(data)
  const saveErrorRef = useRef(saveError)
  const manualBeanName = useRef(false)
  const manualElevationTouched = useRef(false)

  useLayoutEffect(() => {
    dataRef.current = data
    if (data === savedDataRef.current) return
    try {
      writeDraft(localStorage, { key: draftKey, data, version: versionRef.current, savedAt: Date.now() }, recoveredDraftRef.current ?? undefined)
      recoveredDraftRef.current = null
      // oxlint-disable-next-line react/set-state-in-effect -- Synchronize the storage warning before the page can close.
      setDraftError('')
    } catch (error) {
      console.error('Could not preserve a journal recovery copy.', error)
      setDraftError('A recovery copy could not be saved in this browser. Keep this page open until cloud saving succeeds.')
    }
    setSaving(true)
  }, [data, draftKey])

  useLayoutEffect(() => {
    modalRef.current = modal
  }, [modal])

  useEffect(() => {
    saveErrorRef.current = saveError
  }, [saveError])

  const saveJournal = useCallback((snapshot: AppData) => {
    pendingSaveCount.current += 1
    const queuedSave = saveQueue.current.catch(() => undefined).then(async () => {
      try {
        if (conflictRef.current) throw new Error('Your journal changed elsewhere. Your local recovery copy has been preserved.')
        const response = await fetch('/api/journal', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            ...(versionRef.current === null ? { 'If-None-Match': '*' } : { 'If-Match': String(versionRef.current) }),
          },
          body: JSON.stringify(snapshot),
        })
        if (response.status === 412) {
          conflictRef.current = true
          setConflict(true)
        }
        if (!response.ok) throw new Error(await responseError(response, 'Could not save your journal.'))
        versionRef.current = await savedJournalVersion(response)
        savedDataRef.current = snapshot
        try {
          if (dataRef.current === snapshot) {
            localStorage.removeItem(draftKey)
          } else {
            writeDraft(localStorage, { key: draftKey, data: dataRef.current, version: versionRef.current, savedAt: Date.now() })
          }
          const recovered = recoveredDraftRef.current
          if (recovered && dataRef.current === snapshot) {
            const current = readDrafts(localStorage, user.id).find((draft) => draft.key === recovered.key)
            if (
              current && current.savedAt === recovered.savedAt && current.version === recovered.version &&
              JSON.stringify(current.data) === JSON.stringify(recovered.data)
            ) localStorage.removeItem(recovered.key)
            recoveredDraftRef.current = null
          }
          setDraftError('')
        } catch (error) {
          console.error('Could not update the journal recovery copy.', error)
          setDraftError('Could not update the browser recovery copy. Check browser storage before closing this page.')
        }
      } finally {
        pendingSaveCount.current -= 1
      }
    })
    saveQueue.current = queuedSave
    return queuedSave
  }, [draftKey, user.id])

  const refreshJournal = useCallback(async () => {
    if (document.visibilityState !== 'visible' || refreshInProgress.current || modalRef.current) return
    if (saveErrorRef.current) {
      refreshAfterSave.current = true
      return
    }
    if (pendingSaveTimer.current !== null || pendingSaveCount.current > 0) {
      refreshAfterSave.current = true
      return
    }

    refreshInProgress.current = true
    const dataAtRequest = dataRef.current
    setRefreshError('')
    try {
      const response = await fetch('/api/journal', { cache: 'no-store' })
      if (!response.ok) throw new Error(await responseError(response, 'Could not refresh your journal.'))

      const result = await readCloudJournal(response)
      if (
        document.visibilityState !== 'visible'
        || modalRef.current
        || dataRef.current !== dataAtRequest
        || pendingSaveTimer.current !== null
        || pendingSaveCount.current > 0
        || saveErrorRef.current
      ) {
        if (document.visibilityState === 'visible' && !saveErrorRef.current) refreshAfterSave.current = true
        return
      }

      if (result.data) {
        const nextData = normalizeJournalData(result.data)
        savedDataRef.current = nextData
        versionRef.current = result.version
        setData(nextData)
      } else {
        versionRef.current = null
      }
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : 'Could not refresh your journal.')
    } finally {
      refreshInProgress.current = false
    }
  }, [])

  const refreshAfterPendingSave = useCallback(() => {
    if (
      !refreshAfterSave.current
      || document.visibilityState !== 'visible'
      || pendingSaveTimer.current !== null
      || pendingSaveCount.current > 0
      || saveErrorRef.current
    ) return
    refreshAfterSave.current = false
    void refreshJournal()
  }, [refreshJournal])

  useEffect(() => {
    if (data === savedDataRef.current || conflictRef.current) return

    const timer = window.setTimeout(() => {
      pendingSaveTimer.current = null
      void saveJournal(data).then(() => {
        saveErrorRef.current = ''
        setSaveError('')
        if (dataRef.current === savedDataRef.current) setSaving(false)
        refreshAfterPendingSave()
      }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Could not save your journal.'
        saveErrorRef.current = message
        setSaveError(message)
        setSaving(false)
      })
    }, 500)
    pendingSaveTimer.current = timer

    return () => {
      window.clearTimeout(timer)
      if (pendingSaveTimer.current === timer) pendingSaveTimer.current = null
    }
  }, [data, refreshAfterPendingSave, retrySave, saveJournal])

  useEffect(() => {
    if (modal) return
    const timer = window.setTimeout(() => void refreshJournal(), 0)
    return () => window.clearTimeout(timer)
  }, [modal, refreshJournal])

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dataRef.current === savedDataRef.current && pendingSaveCount.current === 0) return
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [])

  useEffect(() => {
    const handleReturn = () => {
      if (document.visibilityState === 'visible') void refreshJournal()
    }
    document.addEventListener('visibilitychange', handleReturn)
    window.addEventListener('focus', handleReturn)
    window.addEventListener('pageshow', handleReturn)
    return () => {
      document.removeEventListener('visibilitychange', handleReturn)
      window.removeEventListener('focus', handleReturn)
      window.removeEventListener('pageshow', handleReturn)
    }
  }, [refreshJournal])

  async function saveBeforeSignOut() {
    setSignOutError('')
    setSigningOut(true)
    try {
      if (pendingSaveTimer.current !== null) {
        window.clearTimeout(pendingSaveTimer.current)
        pendingSaveTimer.current = null
      }
      await saveQueue.current
      while (dataRef.current !== savedDataRef.current) await saveJournal(dataRef.current)
      saveErrorRef.current = ''
      setSaveError('')
      await onSignOut()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save your journal before signing out.'
      saveErrorRef.current = message
      setSaveError(message)
      setSaving(false)
      setSignOutError(message)
    } finally {
      setSigningOut(false)
    }
  }

  async function deleteAccount() {
    const confirmed = window.confirm(
      `Permanently delete the account for ${user.email} and all journal data? This cannot be undone.`,
    )
    if (!confirmed) return

    setDeleteError('')
    setDeleteBusy(true)
    if (pendingSaveTimer.current !== null) {
      window.clearTimeout(pendingSaveTimer.current)
      pendingSaveTimer.current = null
    }

    try {
      await saveQueue.current.catch((error: unknown) => {
        console.error('A journal save failed before account deletion.', error)
      })
      await onDeleteAccount()
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete the account.')
      setDeleteBusy(false)
      setRetrySave((current) => current + 1)
    }
  }

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!modal && !viewBrewId && !viewRecord && !viewComparisonId && !compareStart) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModal(null)
        setEditingRecord(null)
        setViewBrewId(null)
        setViewRecord(null)
        setReturnToBrewId(null)
        setViewComparisonId(null)
        setCompareStart(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [modal, viewBrewId, viewRecord, viewComparisonId, compareStart])

  const beansById = useMemo(() => new Map(data.beans.map((bean) => [bean.id, bean])), [data.beans])
  const sortedBeans = useMemo(() => sortBeansByFinished(data.beans), [data.beans])
  const watersById = useMemo(() => new Map(data.waters.map((water) => [water.id, water])), [data.waters])
  const recipesById = useMemo(() => new Map(data.recipes.map((recipe) => [recipe.id, recipe])), [data.recipes])
  const profilesById = useMemo(() => new Map(data.profiles.map((profile) => [profile.id, profile])), [data.profiles])
  const equipmentById = useMemo(() => new Map(data.equipment.map((item) => [item.id, item])), [data.equipment])
  const editingBean = editingRecord?.kind === 'coffee' ? beansById.get(editingRecord.id) : undefined
  const bagWeightWarning = editingBean ? getBagWeightWarning(editingBean.id, bagWeightInput ? Number(bagWeightInput) : undefined, data.brews) : undefined
  const editingWater = editingRecord?.kind === 'water' ? watersById.get(editingRecord.id) : undefined
  const editingRecipe = editingRecord?.kind === 'recipe' ? recipesById.get(editingRecord.id) : undefined
  const editingEquipment = editingRecord?.kind === 'equipment' ? equipmentById.get(editingRecord.id) : undefined
  const editingProfile = editingRecord?.kind === 'profile' ? profilesById.get(editingRecord.id) : undefined
  const editingBrew = editingRecord?.kind === 'brew'
    ? data.brews.find((brew) => brew.id === editingRecord.id)
    : undefined
  const missingEquipmentKinds = equipmentKinds.filter((kind) => !data.equipment.some((item) => item.type === kind && !item.retired))
  const usableProfiles = data.profiles.filter((profile) => isProfileUsable(profile, equipmentById))
  const selectableBrewProfiles = data.profiles.filter((profile) => isProfileUsable(profile, equipmentById) || profile.id === editingBrew?.profileId)
  const setupSteps = [
    { id: 'equipment' as const, label: 'Gear', instruction: 'Add a brewer, kettle, grinder, and scale.', complete: missingEquipmentKinds.length === 0 },
    { id: 'profile' as const, label: 'Gear profile', instruction: "Choose the gear you'll use for your brews.", complete: usableProfiles.length > 0 },
    { id: 'recipes' as const, label: 'Recipe', instruction: 'Save the method and steps you want to follow.', complete: data.recipes.length > 0 },
    { id: 'water' as const, label: 'Water', instruction: 'Add the water you brew with.', complete: data.waters.length > 0 },
    { id: 'bags' as const, label: 'Coffee beans', instruction: 'Add the beans you want to brew.', complete: data.beans.length > 0 },
  ]
  const completedSetupSteps = setupSteps.filter((step) => step.complete).length
  const nextSetupStepIndex = setupSteps.findIndex((step) => !step.complete)

  const sortedBrews = useMemo(
    () => [...data.brews].sort((a, b) => b.brewedAt.localeCompare(a.brewedAt)),
    [data.brews],
  )
  const previousBrew = getLatestBrew(data.brews)
  const defaultBrew = editingBrew ?? previousBrew
  const defaultBrewDose = defaultBrew && defaultBrew.beansG > 0 ? defaultBrew.beansG : 15
  const defaultBrewWater = defaultBrew && defaultBrew.waterG > 0 ? defaultBrew.waterG : 250
  const defaultBrewTemperature = getDefaultBrewTemperature(defaultBrew, data.temperatureUnit)
  const defaultBrewDrawdown = getDrawdownFields(defaultBrew?.drawdownSeconds)
  const defaultBrewGrindSize = defaultBrew?.grindSize ?? ''
  const defaultWaterId = [editingBrew?.waterId, previousBrew?.waterId, data.waters[0]?.id]
    .find((id): id is string => Boolean(id && watersById.has(id))) ?? ''
  const defaultRecipeId = [editingBrew?.recipeId, previousBrew?.recipeId, data.recipes[0]?.id]
    .find((id): id is string => Boolean(id && recipesById.has(id))) ?? ''
  const defaultProfileId = [editingBrew?.profileId, previousBrew?.profileId, usableProfiles[0]?.id]
    .find((id): id is string => Boolean(id && selectableBrewProfiles.some((profile) => profile.id === id))) ?? ''
  const brewableBeans = data.beans.filter((bean) => !bean.finished || bean.id === editingBrew?.beanId)
  const defaultBeanId = getDefaultBeanId({
    editingBeanId: editingBrew?.beanId,
    selectedBeanId,
    previousBeanId: previousBrew?.beanId,
    brewableBeanIds: brewableBeans.map((bean) => bean.id),
  })
  const selectedBean = selectedBeanId ? beansById.get(selectedBeanId) : undefined
  const selectedBeanElevation = selectedBean ? formatElevationRange(selectedBean.elevationMin, selectedBean.elevationMax) : ''
  const selectedBeanBrews = selectedBean ? sortedBrews.filter((brew) => brew.beanId === selectedBean.id) : []
  const selectedBrew = viewBrewId ? data.brews.find((brew) => brew.id === viewBrewId) : undefined
  const viewedWater = viewRecord?.kind === 'water' ? watersById.get(viewRecord.id) : undefined
  const viewedRecipe = viewRecord?.kind === 'recipe' ? recipesById.get(viewRecord.id) : undefined
  const viewedEquipment = viewRecord?.kind === 'equipment' ? equipmentById.get(viewRecord.id) : undefined
  const viewedProfile = viewRecord?.kind === 'profile' ? profilesById.get(viewRecord.id) : undefined
  const changeSection = (section: Section) => {
    setActiveSection(section)
    setViewBrewId(null)
    setViewRecord(null)
    setReturnToBrewId(null)
    if (section === 'coffee') setSelectedBeanId(null)
  }

  const openModal = (next: Modal, edit?: EditTarget) => {
    const brewToEdit = edit?.kind === 'brew' ? data.brews.find((brew) => brew.id === edit.id) : undefined
    const brewDefaults = brewToEdit ?? previousBrew
    if (next === 'coffee') {
      const editingCoffee = edit?.kind === 'coffee'
        ? data.beans.find((bean) => bean.id === edit.id)
        : undefined
      setBagWeightInput(editingCoffee?.weightG?.toString() ?? '')
      manualBeanName.current = Boolean(
        editingCoffee && editingCoffee.name !== getGeneratedBeanName(editingCoffee, FIELD_LIMITS.text),
      )
      manualElevationTouched.current = Boolean(
        editingCoffee && (editingCoffee.elevationMin !== undefined || editingCoffee.elevationMax !== undefined),
      )
    }
    setViewBrewId(null)
    setViewRecord(null)
    setReturnToBrewId(null)
    setEditingRecord(edit ?? null)
    setBrewNotes((brewToEdit?.notes ?? []).map(normalizeTastingNote))
    setBrewTasting(brewToEdit?.tasting ?? {})
    setBrewDose(next === 'brew' && brewDefaults && brewDefaults.beansG > 0 ? brewDefaults.beansG : 15)
    setBrewWater(next === 'brew' && brewDefaults && brewDefaults.waterG > 0 ? brewDefaults.waterG : 250)
    setModal(next)
  }

  const updateGeneratedBeanName = (form: HTMLFormElement) => {
    if (manualBeanName.current) return
    const formData = new FormData(form)
    const generatedName = getGeneratedBeanName({
      country: String(formData.get('country') ?? ''),
      region: String(formData.get('region') ?? ''),
      farm: String(formData.get('farm') ?? ''),
      process: String(formData.get('process') ?? ''),
    }, FIELD_LIMITS.text)
    const nameInput = form.elements.namedItem('name')
    if (nameInput instanceof HTMLInputElement) nameInput.value = generatedName
  }

  const updateCoffeeOrigin = (form: HTMLFormElement) => {
    updateGeneratedBeanName(form)
    if (manualElevationTouched.current) return

    const formData = new FormData(form)
    const estimate = estimateCoffeeOriginElevation(
      String(formData.get('country') ?? ''),
      String(formData.get('region') ?? ''),
    )
    const minimumInput = form.elements.namedItem('elevationMin')
    const maximumInput = form.elements.namedItem('elevationMax')
    if (minimumInput instanceof HTMLInputElement && maximumInput instanceof HTMLInputElement) {
      minimumInput.value = estimate ? String(estimate.min) : ''
      maximumInput.value = estimate ? String(estimate.max) : ''
    }
  }

  const closeModal = () => {
    setModal(null)
    setEditingRecord(null)
  }

  const openRecordDetails = (record: DetailTarget) => {
    setViewBrewId(null)
    setViewRecord(record)
    setReturnToBrewId(null)
  }

  const openRelatedRecordFromBrew = (brewId: string, record: DetailTarget) => {
    setViewBrewId(null)
    setViewRecord(record)
    setReturnToBrewId(brewId)
  }

  const returnToBrew = () => {
    if (!returnToBrewId) return
    const brew = data.brews.find((currentBrew) => currentBrew.id === returnToBrewId)
    setViewRecord(null)
    setViewBrewId(brew?.id ?? null)
    setReturnToBrewId(null)
    if (!brew) setToast('This brew is no longer available.')
  }

  const closeRecordDetails = () => {
    setViewRecord(null)
    setReturnToBrewId(null)
  }

  const openEditModal = (record: EditTarget) => {
    setViewBrewId(null)
    setViewRecord(null)
    if (record.kind === 'equipment') {
      const item = data.equipment.find((gear) => gear.id === record.id)
      const kind = item && equipmentKinds.find((equipmentKind) => equipmentKind === item.type)
      if (!kind) {
        setToast('This gear item is no longer available.')
        return
      }
      setSelectedEquipmentKind(kind)
    }
    openModal(record.kind, record)
  }

  const openEquipmentModal = (kind: EquipmentKind) => {
    setSelectedEquipmentKind(kind)
    openModal('equipment')
  }

  const openSetupStep = (step: SetupStepId) => {
    if (step === 'equipment') {
      changeSection('equipment')
      if (missingEquipmentKinds[0]) openEquipmentModal(missingEquipmentKinds[0])
      return
    }

    if (step === 'profile') {
      changeSection('equipment')
      if (missingEquipmentKinds[0]) openEquipmentModal(missingEquipmentKinds[0])
      else if (!usableProfiles.length) openModal('profile')
      return
    }

    if (step === 'recipes') {
      changeSection('recipes')
      if (!data.recipes.length) openModal('recipe')
      return
    }

    if (step === 'water') {
      changeSection('water')
      if (!data.waters.length) openModal('water')
      return
    }

    changeSection('coffee')
    if (!data.beans.length) openModal('coffee')
  }

  const pushToast = (message: string) => {
    setToast(message)
    closeModal()
  }

  const openBrewForm = (beanId?: string) => {
    const linkedBeanId = beanId ?? selectedBeanId
    const linkedBean = data.beans.find((bean) => bean.id === linkedBeanId)
    if (!linkedBeanId || !linkedBean) {
      setToast('Open a coffee bag before logging a brew.')
      setActiveSection('coffee')
      setSelectedBeanId(null)
      return
    }
    if (linkedBean.finished) {
      setToast('Mark this coffee bag active before logging another brew.')
      return
    }
    if (!data.waters.length || !data.recipes.length || !data.profiles.length) {
      pushToast('Add water, a recipe, and a gear profile before brewing.')
      if (!data.waters.length) setActiveSection('water')
      else if (!data.recipes.length) setActiveSection('recipes')
      else setActiveSection('equipment')
      return
    }
    if (!usableProfiles.length) {
      setToast('Reactivate gear or create a profile with active gear before brewing.')
      setActiveSection('equipment')
      return
    }
    setSelectedBeanId(linkedBeanId)
    openModal('brew')
  }

  const openCompare = (start: CompareStart) => {
    if (!data.beans.some((bean) => !bean.finished)) {
      setToast('Add an active coffee bag before comparing.')
      return
    }
    if (!data.waters.length || !data.recipes.length || !usableProfiles.length) {
      setToast('Add water, a recipe, and a gear profile with active gear before comparing.')
      return
    }
    setCompareStart(start)
  }

  const saveComparison = (brews: [Brew, Brew], comparison: Comparison) => {
    // The preferred cup goes first so the next brew starts from its settings.
    const ordered = (getBrewScore(brews[1]) ?? -1) > (getBrewScore(brews[0]) ?? -1) ? [brews[1], brews[0]] : brews
    setData((current) => {
      const allBrews = [...ordered, ...current.brews]
      const latestBrew = getLatestBrew(allBrews)
      return {
        ...current,
        beans: brews.reduce((beans, brew) => beans.map((bean) => reconcileBagAfterBrew(bean, undefined, brew)), current.beans),
        brews: allBrews,
        comparisons: [comparison, ...current.comparisons],
        lastUsedRecipeId: latestBrew?.recipeId ?? '',
        lastUsedProfileId: latestBrew?.profileId ?? '',
        lastUsedBeanId: latestBrew?.beanId ?? '',
        lastUsedWaterId: latestBrew?.waterId ?? '',
      }
    })
    setCompareStart(null)
    setViewComparisonId(comparison.id)
    pushToast('Comparison saved to your journal')
  }

  const saveBean = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (formHasBlankRequiredText(event.currentTarget)) {
      setToast('Please fill in all required text fields.')
      return
    }
    if (editingRecord?.kind === 'coffee' && !editingBean) {
      setToast('This coffee bag is no longer available.')
      return
    }
    const weightValue = getFormText(form, 'weightG')
    const priceValue = getFormText(form, 'price')
    const weightG = weightValue ? Number(weightValue) : undefined
    if (editingBean && editingBean.weightG !== weightG) {
      const brewed = getBagWeightWarning(editingBean.id, weightG, data.brews)
      if (brewed !== undefined && !window.confirm(`You’ve already brewed ${brewed} g from this bag. This weight is lower, so remaining coffee will show 0 g. Save anyway?`)) {
        event.currentTarget.querySelector<HTMLInputElement>('[name="weightG"]')?.focus()
        return
      }
    }
    const elevationMinValue = getFormText(form, 'elevationMin')
    const elevationMaxValue = getFormText(form, 'elevationMax')
    const elevationMin = elevationMinValue ? Number(elevationMinValue) : undefined
    const elevationMax = elevationMaxValue ? Number(elevationMaxValue) : undefined
    if (elevationMin !== undefined && elevationMax !== undefined && elevationMin > elevationMax) {
      setToast('Elevation minimum must be less than or equal to maximum.')
      return
    }
    const varietals = getFormTags(form, 'varietals')
    if (varietals.length > FIELD_LIMITS.tags || varietals.some((value) => value.length > FIELD_LIMITS.tag)) {
      setToast(`Use up to ${FIELD_LIMITS.tags} varietals, with no more than ${FIELD_LIMITS.tag} characters each.`)
      return
    }
    if (!varietals.length) {
      setToast('Add at least one varietal.')
      return
    }
    const notes = getFormTags(form, 'notes')
    if (notes.length > FIELD_LIMITS.tags || notes.some((value) => value.length > FIELD_LIMITS.tag)) {
      setToast(`Use up to ${FIELD_LIMITS.tags} tasting notes, with no more than ${FIELD_LIMITS.tag} characters each.`)
      return
    }
    const bean: CoffeeBean = {
      id: editingBean?.id ?? uid(),
      name: getFormText(form, 'name'),
      roaster: getFormText(form, 'roaster'),
      country: getFormText(form, 'country'),
      region: getFormText(form, 'region'),
      process: getFormText(form, 'process'),
      elevationMin,
      elevationMax,
      varietals,
      notes,
      farm: getFormText(form, 'farm'),
      remarks: getFormText(form, 'remarks'),
      price: priceValue ? Number(priceValue) : undefined,
      weightG,
      remainingG: getRemainingBagWeight(editingBean, weightG, data.brews),
      finished: Boolean(editingBean?.finished),
      storage: getFormText(form, 'storage'),
      roastedAt: getFormText(form, 'roastedAt'),
      purchasedAt: editingBean?.purchasedAt,
      color: editingBean?.color ?? beanColors[data.beans.length % beanColors.length],
      addedAt: recordAddedAt(editingBean),
    }
    setData((current) => ({
      ...current,
      beans: editingBean
        ? current.beans.map((currentBean) => currentBean.id === bean.id ? bean : currentBean)
        : [bean, ...current.beans],
    }))
    pushToast(editingBean ? 'Coffee bag updated' : 'Coffee added to your shelf')
  }

  const toggleBeanFinished = (beanId: string) => {
    const bean = data.beans.find((currentBean) => currentBean.id === beanId)
    if (!bean) {
      setToast('This coffee bag is no longer available.')
      return
    }
    const finished = !bean.finished
    setData((current) => ({
      ...current,
      beans: current.beans.map((currentBean) => {
        if (currentBean.id !== beanId) return currentBean
        if (finished) return { ...currentBean, finished: true }
        const remainingG = getReactivatedBagWeight(currentBean, current.brews)
        return { ...currentBean, finished: false, remainingG }
      }),
    }))
    setToast(finished ? 'Coffee bag marked finished' : 'Coffee bag marked active')
  }

  const saveWater = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (formHasBlankRequiredText(event.currentTarget)) {
      setToast('Please fill in all required text fields.')
      return
    }
    if (editingRecord?.kind === 'water' && !editingWater) {
      setToast('This water entry is no longer available.')
      return
    }
    const water: WaterProduct = {
      id: editingWater?.id ?? uid(),
      name: getFormText(form, 'name'),
      description: getFormText(form, 'description'),
      addedAt: recordAddedAt(editingWater),
    }
    setData((current) => ({
      ...current,
      waters: editingWater
        ? current.waters.map((currentWater) => currentWater.id === water.id ? water : currentWater)
        : [water, ...current.waters],
    }))
    pushToast(editingWater ? 'Water updated' : 'Water added to your pantry')
  }

  const saveRecipe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (formHasBlankRequiredText(event.currentTarget)) {
      setToast('Please fill in all required text fields.')
      return
    }
    if (editingRecord?.kind === 'recipe' && !editingRecipe) {
      setToast('This recipe is no longer available.')
      return
    }
    const recipe: Recipe = {
      id: editingRecipe?.id ?? uid(),
      name: getFormText(form, 'name'),
      description: getFormText(form, 'description'),
      instructions: getFormText(form, 'instructions'),
      addedAt: recordAddedAt(editingRecipe),
    }
    setData((current) => ({
      ...current,
      recipes: editingRecipe
        ? current.recipes.map((currentRecipe) => currentRecipe.id === recipe.id ? recipe : currentRecipe)
        : [recipe, ...current.recipes],
    }))
    pushToast(editingRecipe ? 'Recipe updated' : 'Recipe saved')
  }

  const saveEquipmentProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (formHasBlankRequiredText(event.currentTarget)) {
      setToast('Please fill in all required text fields.')
      return
    }
    if (editingRecord?.kind === 'profile' && !editingProfile) {
      setToast('This gear profile is no longer available.')
      return
    }
    const equipmentIds = equipmentKinds.map((type) => String(form.get(type) ?? ''))
    const selectedEquipment = equipmentIds.map((id) => data.equipment.find((item) => item.id === id))
    if (selectedEquipment.some((item, index) => !item || item.type !== equipmentKinds[index] || (item.retired && !editingProfile?.equipmentIds.includes(item.id)))) {
      setToast('Choose one active item for each kind of gear.')
      return
    }
    const items = selectedEquipment.filter((item): item is EquipmentItem => Boolean(item))
    const profile: EquipmentProfile = {
      id: editingProfile?.id ?? uid(),
      name: getFormText(form, 'name'),
      equipmentIds: items.map((item) => item.id),
      addedAt: recordAddedAt(editingProfile),
    }
    setData((current) => ({
      ...current,
      profiles: editingProfile
        ? current.profiles.map((currentProfile) => currentProfile.id === profile.id ? profile : currentProfile)
        : [profile, ...current.profiles],
    }))
    pushToast(editingProfile ? 'Gear profile updated' : 'Gear profile created')
  }

  const saveEquipmentItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (formHasBlankRequiredText(event.currentTarget)) {
      setToast('Please fill in all required text fields.')
      return
    }
    if (editingRecord?.kind === 'equipment' && !editingEquipment) {
      setToast('This gear item is no longer available.')
      return
    }
    const purchasedAt = getFormText(form, 'purchasedAt') || undefined
    if (purchasedAt && purchasedAt > dateInputValue()) {
      setToast('Purchase date cannot be in the future.')
      return
    }
    const priceValue = getFormText(form, 'price')
    const item: EquipmentItem = {
      id: editingEquipment?.id ?? uid(),
      type: selectedEquipmentKind,
      name: getFormText(form, 'name'),
      retired: editingEquipment?.retired,
      price: priceValue === '' ? undefined : Number(priceValue),
      purchasedAt,
      addedAt: recordAddedAt(editingEquipment),
    }
    setData((current) => ({
      ...current,
      equipment: editingEquipment
        ? current.equipment.map((currentItem) => currentItem.id === item.id ? item : currentItem)
        : [item, ...current.equipment],
    }))
    const gearLabel = equipmentItemLabel(selectedEquipmentKind)
    pushToast(editingEquipment ? `${gearLabel} updated` : `${gearLabel} added to your gear`)
  }
  const saveBrew = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (formHasOverlongText(event.currentTarget)) {
      setToast('One or more fields exceed their character limit.')
      return
    }
    if (editingRecord?.kind === 'brew' && !editingBrew) {
      setToast('This brew is no longer available.')
      return
    }
    const beanId = String(form.get('beanId') ?? '')
    const brewBean = data.beans.find((bean) => bean.id === beanId)
    if (!brewBean) {
      setToast('This coffee bag is no longer available.')
      return
    }
    if (brewBean.finished && editingBrew?.beanId !== brewBean.id) {
      setToast('Mark this coffee bag active before logging another brew.')
      return
    }
    const beansG = Number(form.get('beansG'))
    if (!hasEnoughCoffeeForBrew(brewBean, editingBrew, beansG)) {
      setToast('The coffee dose exceeds the amount available in this bag.')
      return
    }
    const profileId = String(form.get('profileId') ?? '')
    const profile = profilesById.get(profileId)
    if (!profile || (!isProfileUsable(profile, equipmentById) && editingBrew?.profileId !== profileId)) {
      setToast('Choose a gear profile with active gear before brewing.')
      return
    }
    const grindSetting = getFormText(form, 'grindSize')
    const temperatureInput = getFormText(form, 'temperatureC')
    const drawdownMinutes = getFormText(form, 'drawdownMinutes')
    const drawdownSeconds = getFormText(form, 'drawdownSeconds')
    const brew: Brew = {
      id: editingBrew?.id ?? uid(),
      brewedAt: String(form.get('brewedAt')),
      beanId,
      waterId: String(form.get('waterId')),
      recipeId: String(form.get('recipeId')),
      profileId,
      beansG,
      waterG: Number(form.get('waterG')),
      temperatureC: temperatureInput ? getStoredBrewTemperature(Number(temperatureInput), data.temperatureUnit, defaultBrew) : 0,
      drawdownSeconds: drawdownMinutes || drawdownSeconds
        ? Number(drawdownMinutes || 0) * 60 + Number(drawdownSeconds || 0)
        : null,
      grindSize: grindSetting ? Number(grindSetting) : null,
      notes: brewNotes,
      comments: getFormText(form, 'comments'),
      rating: 0,
      score: getFormText(form, 'score') ? Number(getFormText(form, 'score')) : undefined,
      tasting: cleanTasting(brewTasting),
      nextSteps: getFormText(form, 'nextSteps'),
    }
    setData((current) => {
      const beans = current.beans.map((bean) => reconcileBagAfterBrew(bean, editingBrew, brew))
      const brews = editingBrew
        ? current.brews.map((currentBrew) => currentBrew.id === brew.id ? brew : currentBrew)
        : [brew, ...current.brews]
      const latestBrew = getLatestBrew(brews)
      return {
        ...current,
        beans,
        brews,
        lastUsedRecipeId: latestBrew?.recipeId ?? '',
        lastUsedProfileId: latestBrew?.profileId ?? '',
        lastUsedBeanId: latestBrew?.beanId ?? '',
        lastUsedWaterId: latestBrew?.waterId ?? '',
      }
    })
    pushToast(editingBrew ? 'Brew updated' : 'Brew saved to your journal')
  }

  const exportData = async () => {
    try {
      const zip = new JSZip()
      const datasets: Record<string, { rows: Record<string, unknown>[]; headers: string[] }> = {
        'coffee-bags.csv': { rows: data.beans, headers: ['id', 'name', 'roaster', 'country', 'region', 'process', 'elevationMin', 'elevationMax', 'varietals', 'notes', 'farm', 'remarks', 'price', 'weightG', 'remainingG', 'finished', 'storage', 'roastedAt', 'purchasedAt', 'color', 'addedAt'] },
        'water.csv': { rows: data.waters, headers: ['id', 'name', 'addedAt', 'description'] },
        'recipes.csv': { rows: data.recipes, headers: ['id', 'name', 'description', 'instructions', 'addedAt'] },
        'gear.csv': { rows: data.equipment.map((item) => ({ ...item, type: equipmentItemLabel(item.type), retired: Boolean(item.retired) })), headers: ['id', 'type', 'name', 'price', 'purchasedAt', 'addedAt', 'retired'] },
        'gear-profiles.csv': { rows: data.profiles.map(({ id, name, equipmentIds, addedAt }) => ({ id, name, gearIds: equipmentIds, addedAt })), headers: ['id', 'name', 'gearIds', 'addedAt'] },
        'brews.csv': { rows: data.brews.map((brew) => ({ ...brew, score: getBrewScore(brew), ...Object.fromEntries(TASTING_ATTRIBUTES.flatMap(({ key }) => [[`${key}Intensity`, brew.tasting?.[key]?.intensity], [`${key}Quality`, brew.tasting?.[key]?.quality], [`${key}Note`, brew.tasting?.[key]?.note]])) })), headers: ['id', 'brewedAt', 'beanId', 'waterId', 'recipeId', 'profileId', 'beansG', 'waterG', 'temperatureC', 'drawdownSeconds', 'grindSize', 'notes', 'comments', 'score', ...TASTING_ATTRIBUTES.flatMap(({ key }) => [`${key}Intensity`, `${key}Quality`, `${key}Note`]), 'nextSteps'] },
        'comparisons.csv': { rows: data.comparisons.map(({ id, createdAt, brewIds }) => ({ id, createdAt, brewA: brewIds[0], brewB: brewIds[1] })), headers: ['id', 'createdAt', 'brewA', 'brewB'] },
        'profile.csv': { rows: [{ currency: data.currency, temperatureUnit: data.temperatureUnit }], headers: ['currency', 'temperatureUnit'] },
      }
      for (const [fileName, dataset] of Object.entries(datasets)) zip.file(fileName, createCsv(dataset.rows, dataset.headers))
      const blob = await zip.generateAsync({ type: 'blob' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      const exportedAt = new Date()
      const timestamp = `${exportedAt.getFullYear()}-${String(exportedAt.getMonth() + 1).padStart(2, '0')}-${String(exportedAt.getDate()).padStart(2, '0')}_${String(exportedAt.getHours()).padStart(2, '0')}-${String(exportedAt.getMinutes()).padStart(2, '0')}-${String(exportedAt.getSeconds()).padStart(2, '0')}`
      link.href = url
      link.download = `coflog-data-${timestamp}.zip`
      link.style.display = 'none'
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setToast('Your CSV export is ready')
    } catch (error) {
      console.error('Could not export coffee journal data.', error)
      setToast('Export failed. Please try again.')
    }
  }

  const updatePreferences = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const currency = String(formData.get('currency'))
    if (!getCurrencyOptions(data.currency).some((option) => option.code === currency)) {
      setToast('Choose a valid currency.')
      return
    }
    const temperatureUnitValue = String(formData.get('temperatureUnit'))
    if (temperatureUnitValue !== 'C' && temperatureUnitValue !== 'F') {
      setToast('Choose a temperature unit.')
      return
    }
    const temperatureUnit: TemperatureUnit = temperatureUnitValue
    const hasEntries = data.beans.some((bean) => bean.price != null) || data.equipment.some((item) => item.price != null)
    if (hasEntries && currency !== data.currency && !window.confirm('Existing prices will not be converted. Continue with the new display currency?')) return
    setData((current) => ({ ...current, currency, temperatureUnit }))
    pushToast('Preferences updated')
  }

  const deleteBrew = (id: string) => {
    const brew = data.brews.find((item) => item.id === id)
    if (!brew) {
      setToast('This brew is no longer available.')
      return
    }
    const compared = findComparisonForBrew(data.comparisons, data.brews, id)
    if (!window.confirm(compared ? 'Delete this brew from your journal? Its comparison will be removed too.' : 'Delete this brew from your journal?')) return
    setData((current) => {
      const brews = current.brews.filter((currentBrew) => currentBrew.id !== id)
      const latestBrew = getLatestBrew(brews)
      return {
        ...current,
        beans: current.beans.map((bean) => reconcileBagAfterBrew(bean, brew, undefined)),
        brews,
        comparisons: current.comparisons.filter((comparison) => !comparison.brewIds.includes(id)),
        lastUsedRecipeId: latestBrew?.recipeId ?? '',
        lastUsedProfileId: latestBrew?.profileId ?? '',
        lastUsedBeanId: latestBrew?.beanId ?? '',
        lastUsedWaterId: latestBrew?.waterId ?? '',
      }
    })
    setViewBrewId(null)
    setViewRecord(null)
    setToast('Brew deleted')
  }

  const deleteBean = (id: string) => {
    const bean = beansById.get(id)
    if (!bean) {
      setToast('This coffee bag is no longer available.')
      return
    }
    const linkedBrews = data.brews.filter((brew) => brew.beanId === id).length
    if (linkedBrews) {
      setToast(`Delete its ${linkedBrews} brew${linkedBrews === 1 ? '' : 's'} before deleting this coffee bag.`)
      return
    }
    if (!window.confirm(`Delete "${bean.name}" from your coffee bags?`)) return
    setData((current) => ({
      ...current,
      beans: current.beans.filter((currentBean) => currentBean.id !== id),
      lastUsedBeanId: current.lastUsedBeanId === id ? '' : current.lastUsedBeanId,
    }))
    if (selectedBeanId === id) setSelectedBeanId(null)
    setToast('Coffee bag deleted')
  }

  const duplicateBean = (id: string) => {
    const bean = beansById.get(id)
    if (!bean) {
      setToast('This coffee bag is no longer available.')
      return
    }
    if (!window.confirm(`Duplicate "${bean.name}" as a new coffee bag? Roast and purchase dates will be cleared.`)) return

    const duplicate: CoffeeBean = {
      ...bean,
      id: uid(),
      name: getUniqueCopyName(bean.name, data.beans.map((existingBean) => existingBean.name), FIELD_LIMITS.text),
      remainingG: bean.weightG,
      finished: false,
      roastedAt: '',
      purchasedAt: '',
      color: beanColors[data.beans.length % beanColors.length],
      addedAt: dateInputValue(),
    }
    setData((current) => ({ ...current, beans: [duplicate, ...current.beans] }))
    setSelectedBeanId(duplicate.id)
    setToast('Coffee bag duplicated')
  }

  const deleteWater = (id: string) => {
    const water = watersById.get(id)
    if (!water) {
      setToast('This water entry is no longer available.')
      return
    }
    const linkedBrews = data.brews.filter((brew) => brew.waterId === id).length
    if (linkedBrews) {
      setToast(`Delete its ${linkedBrews} brew${linkedBrews === 1 ? '' : 's'} before deleting this water entry.`)
      return
    }
    if (!window.confirm(`Delete "${water.name}"?`)) return
    setData((current) => ({
      ...current,
      waters: current.waters.filter((currentWater) => currentWater.id !== id),
      lastUsedWaterId: current.lastUsedWaterId === id ? '' : current.lastUsedWaterId,
    }))
    setViewRecord(null)
    setToast('Water deleted')
  }

  const deleteRecipe = (id: string) => {
    const recipe = recipesById.get(id)
    if (!recipe) {
      setToast('This recipe is no longer available.')
      return
    }
    const linkedBrews = data.brews.filter((brew) => brew.recipeId === id).length
    if (linkedBrews) {
      setToast(`Delete its ${linkedBrews} brew${linkedBrews === 1 ? '' : 's'} before deleting this recipe.`)
      return
    }
    if (!window.confirm(`Delete "${recipe.name}"?`)) return
    setData((current) => ({
      ...current,
      recipes: current.recipes.filter((currentRecipe) => currentRecipe.id !== id),
      lastUsedRecipeId: current.lastUsedRecipeId === id ? '' : current.lastUsedRecipeId,
    }))
    setViewRecord(null)
    setToast('Recipe deleted')
  }

  const deleteEquipmentItem = (id: string) => {
    const item = equipmentById.get(id)
    if (!item) {
      setToast('This gear item is no longer available.')
      return
    }
    const linkedProfiles = data.profiles.filter((profile) => profile.equipmentIds.includes(id)).length
    if (linkedProfiles) {
      setToast(`Remove this gear item from its ${linkedProfiles} profile${linkedProfiles === 1 ? '' : 's'} before deleting it.`)
      return
    }
    if (!window.confirm(`Delete "${item.name}" from your gear?`)) return
    setData((current) => ({
      ...current,
      equipment: current.equipment.filter((currentItem) => currentItem.id !== id),
    }))
    setViewRecord(null)
    setToast('Gear item deleted')
  }

  const toggleEquipmentRetired = (id: string) => {
    const item = equipmentById.get(id)
    if (!item) {
      setToast('This gear item is no longer available.')
      return
    }
    const retired = !item.retired
    setData((current) => ({
      ...current,
      equipment: current.equipment.map((gear) => gear.id === id ? { ...gear, retired } : gear),
    }))
    setToast(retired ? 'Gear retired' : 'Gear marked active')
  }

  const deleteProfile = (id: string) => {
    const profile = profilesById.get(id)
    if (!profile) {
      setToast('This gear profile is no longer available.')
      return
    }
    const linkedBrews = data.brews.filter((brew) => brew.profileId === id).length
    if (linkedBrews) {
      setToast(`Delete its ${linkedBrews} brew${linkedBrews === 1 ? '' : 's'} before deleting this gear profile.`)
      return
    }
    if (!window.confirm(`Delete the "${profile.name}" gear profile?`)) return
    setData((current) => ({
      ...current,
      profiles: current.profiles.filter((currentProfile) => currentProfile.id !== id),
      lastUsedProfileId: current.lastUsedProfileId === id ? '' : current.lastUsedProfileId,
    }))
    setViewRecord(null)
    setToast('Gear profile deleted')
  }

  const duplicateProfile = (id: string) => {
    const profile = profilesById.get(id)
    if (!profile) {
      setToast('This gear profile is no longer available.')
      return
    }
    if (!isProfileUsable(profile, equipmentById)) {
      setToast('Reactivate or replace retired gear before duplicating this profile.')
      return
    }
    if (!window.confirm(`Duplicate the "${profile.name}" gear profile?`)) return

    const duplicate: EquipmentProfile = {
      ...profile,
      id: uid(),
      name: getUniqueCopyName(profile.name, data.profiles.map((existingProfile) => existingProfile.name), FIELD_LIMITS.text),
      addedAt: dateInputValue(),
    }
    setData((current) => ({ ...current, profiles: [duplicate, ...current.profiles] }))
    setViewRecord({ kind: 'profile', id: duplicate.id })
    setToast('Gear profile duplicated')
  }

  const openBeanDetails = (beanId: string) => {
    setSelectedBeanId(beanId)
    setActiveSection('coffee')
  }

  const openBrewDetails = (brewId: string) => {
    setViewBrewId(brewId)
    setReturnToBrewId(null)
  }

  const renderBrewRows = (items: Brew[]) => (
    items.map((brew, index) => {
      // Items are one bag's brews, newest first, so the next item is the brew before this one.
      const previous = items[index + 1]
      const changes = previous ? getBrewChanges(previous, brew, { recipes: recipesById, waters: watersById, profiles: profilesById, temperatureUnit: data.temperatureUnit }) : []
      const scoreChange = previous ? getScoreChange(previous, brew) : undefined
      const summaryId = `brew-summary-${brew.id}`
      return (
        <article className="brew-row" key={brew.id}>
          <button aria-describedby={summaryId} aria-label={`View ${formatDate(brew.brewedAt)} brew details`} className="brew-row-main" onClick={() => openBrewDetails(brew.id)} type="button">
            <span className="brew-date">{formatDate(brew.brewedAt, { month: 'short', day: '2-digit' })}</span>
            <span className="brew-summary" id={summaryId}>
              <span className="brew-changes">{findComparisonForBrew(data.comparisons, data.brews, brew.id) && <span className="compared-label">Compared</span>}{!previous ? <span>First brew</span> : changes.length ? changes.map((change) => <span key={change}>{change}</span>) : <span>Same settings</span>}</span>
              <span className="brew-note-preview">{brew.comments || (brew.notes.length ? brew.notes.map(tastingNoteLabel).join(', ') : 'No flavour notes')}</span>
              {brew.nextSteps && <span className="brew-next">Next time: {brew.nextSteps}</span>}
            </span>
            <span className="brew-rating">
              <span><span className="brew-rating-label">Score</span> {getBrewScore(brew)?.toFixed(1) ?? '—'}</span>
              {scoreChange !== undefined && <span className="brew-score-change">{scoreChange === 0 ? 'Same' : `${scoreChange > 0 ? '▲' : '▼'} ${Math.abs(scoreChange).toFixed(1)}`}</span>}
            </span>
          </button>
        </article>
      )
    })
  )

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <nav className="primary-nav" aria-label="Main navigation">
          <NavItem active={activeSection === 'coffee'} label="Coffee bags" count={String(data.beans.length)} onClick={() => changeSection('coffee')} />
          <NavItem active={activeSection === 'water'} label="Water" count={String(data.waters.length)} onClick={() => changeSection('water')} />
          <NavItem active={activeSection === 'recipes'} label="Recipes" count={String(data.recipes.length)} onClick={() => changeSection('recipes')} />
          <NavItem active={activeSection === 'equipment'} label="Gear" count={String(data.equipment.length)} onClick={() => changeSection('equipment')} />
        </nav>

        <div className="sidebar-bottom">
          <button className="profile-button" onClick={() => openModal('settings')} type="button">
            Settings
          </button>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="topbar-brand">
            <strong className="topbar-brand-name">coflog</strong>
          </div>
          <div className="topbar-actions">
            <button aria-label="Settings" className="settings-button" onClick={() => openModal('settings')} title="Settings" type="button"><Settings aria-hidden="true" size={20} /></button>
          </div>
        </header>

        {(syncWarning || saveError || refreshError || draftError) && (
          <div className="storage-warning" role="alert">
            <span>{saveError || draftError || refreshError || syncWarning}</span>
            {saveError && draftError && <span>{draftError}</span>}
            {saveError && !conflict && <button className="text-button" onClick={() => setRetrySave((attempt) => attempt + 1)} type="button">Retry save</button>}
            {conflict && <button className="text-button" onClick={() => {
              const message = draftError
                ? 'Browser recovery is unavailable. Export your journal from Settings first, or your unsaved changes will be lost. Open the cloud copy anyway?'
                : 'Open the cloud journal? Your unsaved recovery copy will remain in this browser.'
              if (window.confirm(message)) onOpenCloud()
            }} type="button">Open cloud copy</button>}
            {!saveError && refreshError && <button className="text-button" onClick={() => void refreshJournal()} type="button">Retry refresh</button>}
          </div>
        )}
        {saving && !saveError && <div className="storage-warning" role="status">Saving your journal…</div>}

        {activeSection === 'coffee' && (
          <div className="page-content">
            {selectedBean ? (
              <>
                <button className="back-link" onClick={() => setSelectedBeanId(null)} type="button">Back</button>
                <section className="bean-detail-card">
                  <div className="bean-detail-hero">
                    <div className="bean-detail-summary">
                      <div className="bean-detail-summary-top">
                        <div>
                          <span className="coffee-badge">{selectedBean.roastedAt ? `Roasted ${formatDate(selectedBean.roastedAt, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Roast date not set'}</span>
                          <h1>{selectedBean.name}</h1>
                          <p>{selectedBean.roaster}</p>
                        </div>
                      </div>
                      <div className="bean-tasting-notes">{selectedBean.notes.length ? selectedBean.notes.map((note) => <span key={note}>{note}</span>) : <span className="muted">No notes</span>}</div>
                    </div>
                  </div>
                  <div className="bean-details-content">
                    <div className="bean-detail-grid">
                      <DetailItem label="Country" value={selectedBean.country} />
                      <DetailItem label="Region" value={selectedBean.region} />
                      <DetailItem label="Farm" value={selectedBean.farm} />
                      <DetailItem label="Processing" value={selectedBean.process} />
                      <DetailItem label="Elevation" value={selectedBeanElevation ? `${selectedBeanElevation} masl` : ''} />
                      <DetailItem label="Varietal" value={selectedBean.varietals.join(', ')} />
                    </div>
                    <div className="bean-purchase-grid">
                      <DetailItem label="Price" value={selectedBean.price !== undefined ? formatCurrency(selectedBean.price, data.currency) : ''} />
                      <DetailItem label="Bag weight" value={selectedBean.weightG !== undefined ? `${selectedBean.weightG} g` : ''} />
                      <DetailItem label="Status" value={selectedBean.finished ? 'Finished' : selectedBean.remainingG !== undefined ? `${selectedBean.remainingG} g remaining` : 'Active'} />
                      <DetailItem label="Storage method" value={selectedBean.storage} />
                    </div>
                    {selectedBean.remarks && <div className="bean-remarks"><span>Notes</span><p>{selectedBean.remarks}</p></div>}
                    <div className="bean-detail-actions">
                      <button className="button button-outline" onClick={() => openEditModal({ kind: 'coffee', id: selectedBean.id })} type="button">Edit</button>
                      <button className="button button-outline" onClick={() => duplicateBean(selectedBean.id)} type="button">Duplicate</button>
                      <button className="button button-outline" onClick={() => deleteBean(selectedBean.id)} type="button">Delete</button>
                    </div>
                    <div className="bean-status-action">
                      <button className="button button-outline" onClick={() => toggleBeanFinished(selectedBean.id)} type="button">{selectedBean.finished ? 'Mark active' : 'Mark finished'}</button>
                    </div>
                  </div>
                </section>
                <section className="panel bag-brews-panel">
                  <div className="panel-heading recent-heading"><h2>{selectedBeanBrews.length} {selectedBeanBrews.length === 1 ? 'brew' : 'brews'}</h2><div className="heading-actions"><button className="button button-outline" disabled={selectedBean.finished} onClick={() => openCompare({ beanId: selectedBean.id })} type="button">Compare</button><button className="button button-dark" disabled={selectedBean.finished} onClick={() => openBrewForm(selectedBean.id)} title={selectedBean.finished ? 'Mark this bag active to log another brew' : undefined} type="button">Log brew</button></div></div>
                  {selectedBeanBrews.length ? <div className="brew-list">{renderBrewRows(selectedBeanBrews)}</div> : <EmptyState title="No brews yet" text="" />}
                </section>
              </>
            ) : (
              <>
                {completedSetupSteps < setupSteps.length && <section aria-labelledby="setup-progress-title" className="setup-progress">
                  <div className="setup-progress-heading">
                    <div>
                      <h2 id="setup-progress-title">Getting started</h2>
                      <p>Complete these steps to log your first brew.</p>
                    </div>
                    <strong>{completedSetupSteps} of {setupSteps.length} complete</strong>
                  </div>
                  <div
                    aria-label="Getting started progress"
                    aria-valuemax={setupSteps.length}
                    aria-valuemin={0}
                    aria-valuenow={completedSetupSteps}
                    aria-valuetext={`${completedSetupSteps} of ${setupSteps.length} steps complete`}
                    className="setup-progress-track"
                    role="progressbar"
                  >
                    <span style={{ width: `${(completedSetupSteps / setupSteps.length) * 100}%` }} />
                  </div>
                  <div className="setup-progress-steps">
                    {setupSteps.map((step, index) => (
                      <button
                        aria-label={`Step ${index + 1} of ${setupSteps.length}: ${step.label}. ${step.instruction} ${step.complete ? 'Complete' : 'Needs setup'}`}
                        className={`setup-progress-step${step.complete ? ' is-complete' : ''}${index === nextSetupStepIndex ? ' is-next' : ''}`}
                        key={step.id}
                        onClick={() => openSetupStep(step.id)}
                        type="button"
                      >
                        <span aria-hidden="true" className="setup-progress-mark">{step.complete ? '✓' : index + 1}</span>
                        <span className="setup-progress-copy">
                          <span className="setup-progress-label">{step.label}</span>
                          <small>{step.instruction}</small>
                        </span>
                        <span className="setup-progress-action">{step.complete ? 'Done' : <ArrowRight aria-hidden="true" size={16} />}</span>
                      </button>
                    ))}
                  </div>
                </section>}
                {completedSetupSteps === setupSteps.length && data.beans.length === 1 && data.brews.length === 0 && (
                  <section aria-labelledby="first-brew-hint-title" className="first-brew-hint">
                    <h2 id="first-brew-hint-title">Ready for your first brew?</h2>
                    <p>Select your coffee bag below, then choose Log brew to record your first brew.{data.beans[0].finished && ' Mark the bag active first.'}</p>
                  </section>
                )}
                <PageTitle incomplete={!data.beans.length} title="Coffee bags" action={<div className="heading-actions">{data.beans.length > 0 && <button className="button button-outline" onClick={() => openCompare({})} type="button">Compare</button>}<button className="button button-dark" onClick={() => openModal('coffee')} type="button">Add bag</button></div>} />
                {data.beans.length ? <div className="coffee-grid">
                  {sortedBeans.map((bean) => <CoffeeCard bean={bean} key={bean.id} onOpen={() => openBeanDetails(bean.id)} brewCount={data.brews.filter((brew) => brew.beanId === bean.id).length} />)}
                </div> : <div className="panel empty-panel bag-empty-panel"><EmptyState title="No coffee bags" text="Add a bag to start." /><button className="button button-dark" onClick={() => openModal('coffee')} type="button">Add bag</button></div>}
              </>
            )}
          </div>
        )}

        {activeSection === 'water' && (
          <div className="page-content">
            <PageTitle incomplete={!data.waters.length} title="Water" action={<button className="button button-dark" onClick={() => openModal('water')} type="button">Add water</button>} />
            {data.waters.length ? (
              <section aria-label="Saved water" className="recipe-grid">
                {data.waters.map((water) => (
                  <button
                    aria-label={`View ${water.name} water details`}
                    className="panel recipe-card recipe-card-button"
                    key={water.id}
                    onClick={() => openRecordDetails({ kind: 'water', id: water.id })}
                    type="button"
                  >
                    <h2>{water.name}</h2>
                    {water.id === previousBrew?.waterId && (
                      <span className="recipe-card-footer"><span className="default-pill">Last used</span></span>
                    )}
                  </button>
                ))}
              </section>
            ) : (
              <section aria-label="Saved water" className="panel empty-panel water-empty-panel">
                <EmptyState title="No water saved" text="Add water to use in a brew." />
                <button className="button button-dark" onClick={() => openModal('water')} type="button">Add water</button>
              </section>
            )}
          </div>
        )}

        {activeSection === 'recipes' && (
          <div className="page-content">
            <PageTitle incomplete={!data.recipes.length} title="Recipes" action={<button className="button button-dark" onClick={() => openModal('recipe')} type="button">Add recipe</button>} />
            <section className="recipe-grid">
              {data.recipes.map((recipe) => <RecipeCard isLastUsed={recipe.id === previousBrew?.recipeId} key={recipe.id} onOpen={() => openRecordDetails({ kind: 'recipe', id: recipe.id })} recipe={recipe} />)}
              {!data.recipes.length && <div className="panel empty-panel recipe-empty-panel"><EmptyState title="No recipes added" text="Add a recipe before brewing." /><button className="button button-dark" onClick={() => openModal('recipe')} type="button">Add recipe</button></div>}
            </section>
          </div>
        )}

        {activeSection === 'equipment' && (
          <div className="page-content">
            <PageTitle title="Gear" />
            <section className="gear-inventory-grid">
              {equipmentKinds.map((kind) => {
                const items = sortEquipmentByRetirement(data.equipment.filter((item) => item.type === kind))
                const Icon = equipmentIcons[kind]
                return <div className="panel gear-kind-panel" key={kind}>
                  <div className="gear-kind-heading"><div className="gear-kind-heading-copy"><span aria-hidden="true" className="gear-kind-icon"><Icon size={16} /></span><span><strong>{equipmentLabels[kind]}{missingEquipmentKinds.includes(kind) && <RequirementMark label={equipmentLabels[kind]} />}</strong></span></div><button aria-label={`Add ${equipmentItemLabel(kind)}`} className="round-link" onClick={() => openEquipmentModal(kind)} type="button">+</button></div>
                  {items.map((item) => <button aria-label={`View ${item.name} ${equipmentItemLabel(kind).toLowerCase()} details${item.retired ? ', retired' : ''}`} className={`gear-item-row gear-item-button${item.retired ? ' gear-item-retired' : ''}`} key={item.id} onClick={() => openRecordDetails({ kind: 'equipment', id: item.id })} type="button"><span><strong>{item.name}</strong></span>{item.retired && <span>Retired</span>}</button>)}
                  {!items.length && <p className="gear-empty">None saved.</p>}
                </div>
              })}
            </section>
            <section className="panel profile-section">
              <div className="panel-heading"><h2>Gear profiles{!usableProfiles.length && <RequirementMark label="Gear profile" />}</h2><button className="button button-outline" disabled={missingEquipmentKinds.length > 0} onClick={() => openModal('profile')} type="button">Create profile</button></div>
              {data.profiles.map((profile) => {
                const containsRetiredGear = !isProfileUsable(profile, equipmentById)
                return <button aria-label={`View ${profile.name} gear profile details${containsRetiredGear ? ', contains retired gear' : ''}`} className={`profile-card profile-card-button${containsRetiredGear ? ' profile-card-retired' : ''}`} key={profile.id} onClick={() => openRecordDetails({ kind: 'profile', id: profile.id })} type="button"><span className="profile-card-heading"><strong>{profile.name}</strong>{containsRetiredGear && <span className="profile-card-status">Contains retired gear</span>}</span><span className="gear-tags">{profile.equipmentIds.map((id) => equipmentById.get(id)).filter((item): item is EquipmentItem => Boolean(item)).map((item) => <span key={item.id}>{equipmentItemLabel(item.type)}: {item.name}{item.retired ? ' (Retired)' : ''}</span>)}</span>{profile.id === previousBrew?.profileId && <span className="profile-card-footer"><span className="default-pill last-used-pill">Last used</span></span>}</button>
              })}
              {!data.profiles.length && <EmptyState title="No profiles" text="Add one of each gear type to create a profile." />}
            </section>
          </div>
        )}

      </main>

      <nav className="mobile-nav" aria-label="Mobile navigation">
        <NavItem active={activeSection === 'coffee'} label="Bags" onClick={() => changeSection('coffee')} />
        <NavItem active={activeSection === 'water'} label="Water" onClick={() => changeSection('water')} />
        <NavItem active={activeSection === 'recipes'} label="Recipes" onClick={() => changeSection('recipes')} />
        <NavItem active={activeSection === 'equipment'} label="Gear" onClick={() => changeSection('equipment')} />
      </nav>

      {compareStart && <CompareSession data={data} onClose={() => setCompareStart(null)} onSave={saveComparison} start={compareStart} userId={user.id} />}

      {data.comparisons.filter((comparison) => comparison.id === viewComparisonId).map((comparison) => (
        <ModalShell key={comparison.id} onClose={() => setViewComparisonId(null)} title="Comparison">
          <ComparisonResults comparison={comparison} data={data} />
        </ModalShell>
      ))}

      {selectedBrew && (
        <ModalShell title={`Brew · ${formatDate(selectedBrew.brewedAt, { month: 'short', day: 'numeric', year: 'numeric' })}`} onClose={() => setViewBrewId(null)}>
          <div className="record-detail">
            <BrewDetails
              brew={selectedBrew}
              bean={beansById.get(selectedBrew.beanId)}
              onOpenProfile={() => openRelatedRecordFromBrew(selectedBrew.id, { kind: 'profile', id: selectedBrew.profileId })}
              onOpenRecipe={() => openRelatedRecordFromBrew(selectedBrew.id, { kind: 'recipe', id: selectedBrew.recipeId })}
              profile={profilesById.get(selectedBrew.profileId)}
              recipe={recipesById.get(selectedBrew.recipeId)}
              temperatureUnit={data.temperatureUnit}
              water={watersById.get(selectedBrew.waterId)}
            />
            {findComparisonForBrew(data.comparisons, data.brews, selectedBrew.id) && <button className="button button-outline" onClick={() => { setViewComparisonId(findComparisonForBrew(data.comparisons, data.brews, selectedBrew.id)?.id ?? null); setViewBrewId(null) }} type="button">View comparison</button>}
            <RecordDetailActions
              onDelete={() => deleteBrew(selectedBrew.id)}
              onEdit={() => openEditModal({ kind: 'brew', id: selectedBrew.id })}
            />
          </div>
        </ModalShell>
      )}

      {viewedWater && (
        <ModalShell title={`Water · ${viewedWater.name}`} onClose={() => setViewRecord(null)}>
          <div className="record-detail">
            <div className="record-fact-grid">
              <DetailItem label="Used in brews" value={String(data.brews.filter((brew) => brew.waterId === viewedWater.id).length)} />
            </div>
            {viewedWater.description && <section className="record-detail-section"><div className="eyebrow">DESCRIPTION</div><p className="record-detail-text">{viewedWater.description}</p></section>}
            <RecordDetailActions
              onDelete={() => deleteWater(viewedWater.id)}
              onEdit={() => openEditModal({ kind: 'water', id: viewedWater.id })}
            />
          </div>
        </ModalShell>
      )}

      {viewedRecipe && (
        <ModalShell
          headerAction={returnToBrewId && <button className="back-link back-to-brew" onClick={returnToBrew} type="button">Back to brew</button>}
          title={`Recipe · ${viewedRecipe.name}`}
          onClose={closeRecordDetails}
        >
          <div className="record-detail">
            <div className="record-fact-grid">
              <DetailItem label="Used in brews" value={String(data.brews.filter((brew) => brew.recipeId === viewedRecipe.id).length)} />
            </div>
            {viewedRecipe.description && <section className="record-detail-section"><div className="eyebrow">ABOUT THIS RECIPE</div><p>{viewedRecipe.description}</p></section>}
            <section className="record-detail-section">
              <div className="eyebrow">BREW INSTRUCTIONS</div>
              <p className="record-detail-text">{viewedRecipe.instructions || 'No brew instructions added yet.'}</p>
            </section>
            {!returnToBrewId && (
              <RecordDetailActions
                onDelete={() => deleteRecipe(viewedRecipe.id)}
                onEdit={() => openEditModal({ kind: 'recipe', id: viewedRecipe.id })}
              />
            )}
          </div>
        </ModalShell>
      )}

      {viewedEquipment && (
        <ModalShell title={`${viewedEquipment.type} · ${viewedEquipment.name}`} onClose={() => setViewRecord(null)}>
          <div className="record-detail">
            <div className="record-fact-grid">
              <DetailItem label="Price" value={typeof viewedEquipment.price === 'number' ? formatCurrency(viewedEquipment.price, data.currency) : ''} />
              <DetailItem label="Purchased" value={viewedEquipment.purchasedAt ? formatDate(viewedEquipment.purchasedAt, { month: 'short', day: 'numeric', year: 'numeric' }) : ''} />
              <DetailItem label="Status" value={viewedEquipment.retired ? 'Retired' : 'Active'} />
              <DetailItem label="In gear profiles" value={String(data.profiles.filter((profile) => profile.equipmentIds.includes(viewedEquipment.id)).length)} />
              <DetailItem label="Used in brews" value={String(data.brews.filter((brew) => profilesById.get(brew.profileId)?.equipmentIds.includes(viewedEquipment.id)).length)} />
            </div>
            <RecordDetailActions
              onDelete={() => deleteEquipmentItem(viewedEquipment.id)}
              onEdit={() => openEditModal({ kind: 'equipment', id: viewedEquipment.id })}
            />
            <div className="bean-status-action">
              <button className="button button-outline" onClick={() => toggleEquipmentRetired(viewedEquipment.id)} type="button">{viewedEquipment.retired ? 'Mark active' : 'Retire gear'}</button>
            </div>
          </div>
        </ModalShell>
      )}

      {viewedProfile && (
        <ModalShell
          headerAction={returnToBrewId && <button className="back-link back-to-brew" onClick={returnToBrew} type="button">Back to brew</button>}
          title={`Gear profile · ${viewedProfile.name}`}
          onClose={closeRecordDetails}
        >
          <div className="record-detail">
            <div className="record-fact-grid">
              <DetailItem label="Used in brews" value={String(data.brews.filter((brew) => brew.profileId === viewedProfile.id).length)} />
              <DetailItem label="Status" value={!isProfileUsable(viewedProfile, equipmentById) ? (viewedProfile.id === previousBrew?.profileId ? 'Last used · Contains retired gear' : 'Contains retired gear') : (viewedProfile.id === previousBrew?.profileId ? 'Last used' : 'Saved profile')} />
            </div>
            <section className="record-detail-section">
              <div className="eyebrow">GEAR IN THIS PROFILE</div>
              <div className="gear-tags record-detail-gear">{viewedProfile.equipmentIds.map((id) => equipmentById.get(id)).filter((item): item is EquipmentItem => Boolean(item)).map((item) => <span key={item.id}>{equipmentItemLabel(item.type)}: {item.name}{item.retired ? ' (Retired)' : ''}</span>)}</div>
            </section>
            {!returnToBrewId && (
              <RecordDetailActions
                onDuplicate={() => duplicateProfile(viewedProfile.id)}
                onDelete={() => deleteProfile(viewedProfile.id)}
                onEdit={() => openEditModal({ kind: 'profile', id: viewedProfile.id })}
              />
            )}
          </div>
        </ModalShell>
      )}

      {modal && (
        <ModalShell title={modalTitle(modal, selectedEquipmentKind, editingRecord !== null)} onClose={closeModal}>
          {modal === 'brew' && (
            <form className="form-grid brew-form" onSubmit={saveBrew}>
              <section aria-label="Usually prefilled brew settings" className="brew-form-section">
                <div className="brew-form-section-heading">
                  <h3>Setup</h3>
                  <p>Defaults from your previous brew. Adjust if needed.</p>
                </div>
                <input name="beanId" type="hidden" value={defaultBeanId ?? ''} />
                <Field label="Brew date"><input defaultValue={editingBrew?.brewedAt ?? dateInputValue()} max="9999-12-31" name="brewedAt" required type="date" /></Field>
                <Field label="Gear profile"><select defaultValue={defaultProfileId} name="profileId" required>{selectableBrewProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}{isProfileUsable(profile, equipmentById) ? '' : ' (contains retired gear)'}</option>)}</select></Field>
                <Field label="Recipe"><select defaultValue={defaultRecipeId} name="recipeId" required>{data.recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}</select></Field>
                <Field label="Water"><select defaultValue={defaultWaterId} name="waterId" required>{data.waters.map((water) => <option key={water.id} value={water.id}>{water.name}</option>)}</select></Field>
                <Field label="Grind setting"><input defaultValue={defaultBrewGrindSize} max={FIELD_LIMITS.grindSize} min="0" name="grindSize" placeholder="e.g. 24" required step="any" type="number" /></Field>
                <Field label="Water temperature" unit={`°${data.temperatureUnit}`}><input defaultValue={defaultBrewTemperature} min={data.temperatureUnit === 'F' ? 32 : 0} max={data.temperatureUnit === 'F' ? 212 : 100} name="temperatureC" required step={data.temperatureUnit === 'F' ? 1 : 0.1} type="number" /></Field>
                <div className="form-row two-col">
                  <Field label="Coffee dose" unit="g"><input defaultValue={defaultBrewDose} max={FIELD_LIMITS.coffeeDoseG} min="0.1" name="beansG" onChange={(event) => setBrewDose(Number(event.target.value))} required step="0.1" type="number" /></Field>
                  <Field label="Water" unit="g"><input defaultValue={defaultBrewWater} max={FIELD_LIMITS.waterWeightG} min="1" name="waterG" onChange={(event) => setBrewWater(Number(event.target.value))} required step="1" type="number" /></Field>
                </div>
                <div className="ratio-preview"><span>BREW RATIO</span><strong>1 : {brewDose > 0 ? (brewWater / brewDose).toFixed(1) : '—'}</strong><small>Water to coffee</small></div>
                <div className="field field-optional">
                  <span className="field-label">Drawdown</span>
                  <div className="drawdown-fields">
                    <label className="drawdown-input">
                      <input aria-label="Drawdown minutes" defaultValue={defaultBrewDrawdown.minutes} max={FIELD_LIMITS.drawdownMinutes} min="0" name="drawdownMinutes" step="1" type="number" />
                      <span aria-hidden="true">min</span>
                    </label>
                    <label className="drawdown-input">
                      <input aria-label="Drawdown seconds" defaultValue={defaultBrewDrawdown.seconds} max="59" min="0" name="drawdownSeconds" step="1" type="number" />
                      <span aria-hidden="true">sec</span>
                    </label>
                  </div>
                </div>
              </section>
              <section aria-label="Details for this brew" className="brew-form-section">
                <div className="brew-form-section-heading">
                  <h3>This brew</h3>
                  <p>Add the details that change from cup to cup.</p>
                </div>
                <TastingFields noteMaxLength={FIELD_LIMITS.tastingNote} onChange={setBrewTasting} value={brewTasting} />
                <Field label="Flavour notes" optional><textarea defaultValue={editingBrew?.comments ?? ''} maxLength={FIELD_LIMITS.longText} name="comments" placeholder="What stood out in this cup?" rows={4} /></Field>
                <div aria-labelledby="brew-descriptors-label" className="field field-optional" role="group">
                  <span className="field-label" id="brew-descriptors-label">Flavours <span className="field-hint">Stop at any level</span></span>
                  <FlavourPicker key={editingBrew?.id ?? 'new'} onChange={setBrewNotes} selected={brewNotes} />
                </div>
                <Field label="Overall score" optional unit="out of 10"><input defaultValue={editingBrew ? getBrewScore(editingBrew) ?? '' : ''} inputMode="decimal" max="10" min="0" name="score" placeholder="e.g. 7.5" step="0.5" type="number" /></Field>
                <Field label="Next time, I’ll..." optional><input defaultValue={editingBrew?.nextSteps ?? ''} maxLength={FIELD_LIMITS.longText} name="nextSteps" placeholder="Try a finer grind..." /></Field>
              </section>
              <FormActions onCancel={closeModal} submitLabel={editingBrew ? 'Save changes' : 'Save brew'} />
            </form>
          )}

          {modal === 'coffee' && (
            <form className="form-grid" onSubmit={saveBean}>
              <CountryRegionFields
                country={editingBean?.country ?? ''}
                onChange={updateCoffeeOrigin}
                region={editingBean?.region ?? ''}
              />
              <Field label="Farm" optional><input defaultValue={editingBean?.farm ?? ''} maxLength={FIELD_LIMITS.text} name="farm" onChange={(event) => { if (event.currentTarget.form) updateGeneratedBeanName(event.currentTarget.form) }} placeholder="Farm or producer" /></Field>
              <Field label="Elevation" optional unit="masl">
                <div className="range-inputs">
                  <input aria-label="Minimum elevation" defaultValue={editingBean?.elevationMin ?? ''} max={FIELD_LIMITS.elevationMasl} min="0" name="elevationMin" onChange={() => { manualElevationTouched.current = true }} placeholder="From" type="number" />
                  <input aria-label="Maximum elevation" defaultValue={editingBean?.elevationMax ?? ''} max={FIELD_LIMITS.elevationMasl} min="0" name="elevationMax" onChange={() => { manualElevationTouched.current = true }} placeholder="To" type="number" />
                </div>
              </Field>
              <TagInput initialValues={editingBean?.varietals ?? []} label="Varietal" name="varietals" placeholder="Type a varietal (Enter or comma to add)" suggestions={coffeeVarietalSuggestions} />
              <Field label="Processing"><input defaultValue={editingBean?.process ?? ''} list="coffee-processing-options" maxLength={FIELD_LIMITS.text} name="process" onChange={(event) => { if (event.currentTarget.form) updateGeneratedBeanName(event.currentTarget.form) }} placeholder="Washed" required /></Field>
              <datalist id="coffee-processing-options">
                {coffeeProcessingOptions.map((option) => <option key={option} value={option} />)}
              </datalist>
              <Field label="Roaster"><input defaultValue={editingBean?.roaster ?? ''} maxLength={FIELD_LIMITS.text} name="roaster" placeholder="e.g. September Coffee" required /></Field>
              <Field label="Bag name"><input defaultValue={editingBean?.name ?? ''} maxLength={FIELD_LIMITS.text} name="name" onChange={() => { manualBeanName.current = true }} placeholder="Generated from origin and processing" required /></Field>
              <TagInput initialValues={editingBean?.notes ?? []} label="Tasting notes" name="notes" placeholder="Type a tasting note (Enter or comma to add)" required={false} suggestions={coffeeTastingNoteSuggestions} />
              <div className="form-row two-col">
                <Field label="Price" optional unit={data.currency}><input defaultValue={editingBean?.price ?? ''} max={FIELD_LIMITS.coffeeBagPrice} min="0" name="price" placeholder="25.00" step="0.01" type="number" /></Field>
                <Field label="Bag weight" optional unit="g"><input defaultValue={editingBean?.weightG ?? ''} max={FIELD_LIMITS.coffeeBagWeightG} min="1" name="weightG" onChange={(event) => setBagWeightInput(event.currentTarget.value)} placeholder="250" type="number" /></Field>
              </div>
              {bagWeightWarning !== undefined && <p className="form-hint bag-weight-warning" role="status">You’ve already brewed {bagWeightWarning} g from this bag. This weight is lower, so remaining coffee will show 0 g.</p>}
              <Field label="Roast date"><input defaultValue={editingBean?.roastedAt ?? ''} max="9999-12-31" name="roastedAt" required type="date" /></Field>
              <Field label="Storage method"><input defaultValue={editingBean?.storage ?? data.beans[0]?.storage ?? ''} maxLength={FIELD_LIMITS.text} name="storage" placeholder="Airtight canister, freezer..." required /></Field>
              <Field label="Additional remarks" optional><textarea defaultValue={editingBean?.remarks ?? ''} maxLength={FIELD_LIMITS.longText} name="remarks" placeholder="Anything else to remember about this bag?" rows={2} /></Field>
              <FormActions onCancel={closeModal} submitLabel={editingBean ? 'Save changes' : 'Add to shelf'} />
            </form>
          )}

          {modal === 'water' && (
            <form className="form-grid" onSubmit={saveWater}>
              <Field label="Water name / kind"><input autoFocus defaultValue={editingWater?.name ?? ''} maxLength={FIELD_LIMITS.text} name="name" placeholder="e.g. Filtered tap water" required /></Field>
              <Field label="Description" optional><textarea defaultValue={editingWater?.description ?? ''} maxLength={FIELD_LIMITS.longText} name="description" placeholder="A short note about this water..." rows={2} /></Field>
              <FormActions onCancel={closeModal} submitLabel={editingWater ? 'Save changes' : 'Add water'} />
            </form>
          )}

          {modal === 'recipe' && (
            <form className="form-grid" onSubmit={saveRecipe}>
              <Field label="Recipe name"><input autoFocus defaultValue={editingRecipe?.name ?? ''} maxLength={FIELD_LIMITS.text} name="name" placeholder="My morning pour over" required /></Field>
              <Field label="Description" optional><textarea defaultValue={editingRecipe?.description ?? ''} maxLength={FIELD_LIMITS.longText} name="description" placeholder="A short note about this recipe..." rows={2} /></Field>
              <Field label="Brew instructions" optional><textarea defaultValue={editingRecipe?.instructions ?? ''} maxLength={FIELD_LIMITS.recipeInstructions} name="instructions" placeholder={'Rinse filter and preheat brewer\nBloom with 45 g water for 30 seconds\nPour to 250 g in slow circles'} rows={5} /></Field>
              <FormActions onCancel={closeModal} submitLabel={editingRecipe ? 'Save changes' : 'Save recipe'} />
            </form>
          )}

          {modal === 'equipment' && (
            <form className="form-grid" onSubmit={saveEquipmentItem}>
              <Field label={`${equipmentItemLabel(selectedEquipmentKind)} name`}><input autoFocus defaultValue={editingEquipment?.name ?? ''} maxLength={FIELD_LIMITS.text} name="name" placeholder={equipmentExamples[selectedEquipmentKind]} required /></Field>
              <Field label="Purchase price" optional unit={data.currency}><input defaultValue={editingEquipment?.price ?? ''} max={FIELD_LIMITS.equipmentPrice} min="0" name="price" placeholder="0.00" step="0.01" type="number" /></Field>
              <Field label="Purchase date" optional><input defaultValue={editingEquipment?.purchasedAt ?? ''} max={dateInputValue()} name="purchasedAt" onFocus={(event) => { event.currentTarget.max = dateInputValue() }} type="date" /></Field>
              <p className="form-hint">Gear profiles are built from your saved items.</p>
              <FormActions onCancel={closeModal} submitLabel={editingEquipment ? 'Save changes' : `Add ${equipmentItemLabel(selectedEquipmentKind).toLowerCase()}`} />
            </form>
          )}

          {modal === 'profile' && (
            <form className="form-grid" onSubmit={saveEquipmentProfile}>
              <Field label="Profile name"><input autoFocus defaultValue={editingProfile?.name ?? ''} maxLength={FIELD_LIMITS.text} name="name" placeholder="Everyday pour over" required /></Field>
              {equipmentKinds.map((kind) => <Field key={kind} label={equipmentItemLabel(kind)}><select defaultValue={editingProfile?.equipmentIds.find((id) => data.equipment.some((item) => item.id === id && item.type === kind)) ?? ''} name={kind} required><option disabled value="">Choose your {equipmentItemLabel(kind).toLowerCase()}</option>{data.equipment.filter((item) => item.type === kind && (!item.retired || editingProfile?.equipmentIds.includes(item.id))).map((item) => <option key={item.id} value={item.id}>{item.name}{item.retired ? ' (Retired)' : ''}</option>)}</select></Field>)}
              <p className="form-hint">A profile needs one saved brewer, kettle, grinder, and scale.</p>
              <FormActions onCancel={closeModal} submitLabel={editingProfile ? 'Save changes' : 'Save profile'} />
            </form>
          )}

          {modal === 'settings' && (
            <div className="settings-layout">
              <form className="form-grid settings-preferences" onSubmit={updatePreferences}>
                <section aria-labelledby="settings-preferences-title" className="settings-section">
                  <h3 id="settings-preferences-title">Preferences</h3>
                  <Field label="Temperature"><select defaultValue={data.temperatureUnit} name="temperatureUnit"><option value="C">Celsius (°C)</option><option value="F">Fahrenheit (°F)</option></select></Field>
                  <CurrencySelector currentCurrency={data.currency} />
                  <p className="form-hint">Changing currency won’t convert existing values.</p>
                </section>
                <FormActions onCancel={closeModal} submitLabel="Save preferences" />
              </form>
              <section aria-labelledby="settings-account-title" className="settings-section settings-account">
                <h3 id="settings-account-title">Account</h3>
                <div className="settings-account-email"><span>Signed in as</span><strong>{user.email}</strong></div>
                <button
                  className="button button-outline"
                  disabled={deleteBusy || signingOut}
                  onClick={() => {
                    void saveBeforeSignOut()
                  }}
                  type="button"
                >
                  {signingOut ? 'Saving and signing out…' : 'Sign out'}
                </button>
                {signOutError && <p className="form-error" role="alert">{signOutError}</p>}
              </section>
              <section aria-labelledby="settings-data-title" className="settings-section settings-data">
                <h3 id="settings-data-title">Data</h3>
                <p>Download your journal as CSV files in a ZIP. Includes coffee bags, brews, comparisons, water, recipes, gear, gear profiles, and preferences.</p>
                <button className="button button-outline" disabled={deleteBusy} onClick={() => void exportData()} type="button">Export data</button>
              </section>
              <section aria-labelledby="settings-danger-title" className="settings-section settings-danger">
                <h3 id="settings-danger-title">Danger zone</h3>
                <p id="settings-delete-warning">Permanently remove your account, journal, and sign-in data. This can’t be undone.</p>
                <button
                  aria-describedby="settings-delete-warning"
                  className="button button-outline settings-delete-button"
                  disabled={deleteBusy}
                  onClick={() => void deleteAccount()}
                  type="button"
                >
                  {deleteBusy ? 'Deleting account…' : 'Delete account'}
                </button>
                {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
              </section>
              <section aria-labelledby="settings-community-title" className="settings-section settings-community">
                <h3 id="settings-community-title">Community</h3>
                <p>Coflog is open source — contributions and bug reports are welcome.</p>
                <a href="https://github.com/bobby-cmyk/coflog" rel="noreferrer" target="_blank">View the repository on GitHub</a>
              </section>
            </div>
          )}
        </ModalShell>
      )}
      {toast && <div className="toast" role="status"><Check size={16} /> {toast}</div>}
    </div>
  )
}

function CoffeeCard({
  bean,
  brewCount,
  onOpen,
}: {
  bean: CoffeeBean
  brewCount: number
  onOpen: () => void
}) {
  const percent = bean.weightG && bean.remainingG !== undefined
    ? Math.max(0, Math.min(100, Math.round((bean.remainingG / bean.weightG) * 100)))
    : undefined
  const varietalsId = useId()
  return (
    <article className={`coffee-card coffee-${bean.color}${bean.finished ? ' coffee-card-finished' : ''}`}>
      <button aria-describedby={bean.varietals.length ? varietalsId : undefined} aria-label={`Open ${bean.name}, ${brewCount} brews`} className="coffee-card-open" onClick={onOpen} type="button">
        <div className="coffee-card-top"><span className="coffee-badge">{bean.roastedAt ? `Roasted ${formatDate(bean.roastedAt, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Roast date not set'}</span><span className="bag-brew-count">{brewCount} {brewCount === 1 ? 'brew' : 'brews'}</span></div>
        <div className="coffee-card-copy">
          <span className="coffee-roaster">{bean.roaster}</span>
          <h3>{bean.name}</h3>
          {bean.varietals.length > 0 && <p className="coffee-card-varietals" id={varietalsId}>{bean.varietals.join(', ')}</p>}
          <div className="tasting-preview">{bean.notes.slice(0, 3).map((note) => <span key={note}>{note}</span>)}</div>
        </div>
        <div className="coffee-card-bottom"><span className="bag-weight">{bean.weightG !== undefined ? `${bean.weightG} g bag` : 'Weight not recorded'}</span><span className="remaining-tag">{bean.finished ? 'Finished' : bean.remainingG !== undefined ? `${bean.remainingG}g left` : 'Active'}</span></div>
        {percent !== undefined && <div className="bean-progress"><span style={{ width: `${bean.finished ? 0 : percent}%` }} /></div>}
      </button>
    </article>
  )
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return <div className="bean-detail-item"><span>{label}</span><strong>{value || 'Not recorded'}</strong></div>
}

function RecipeCard({
  recipe,
  isLastUsed,
  onOpen,
}: {
  recipe: Recipe
  isLastUsed: boolean
  onOpen: () => void
}) {
  return (
    <button aria-label={`View ${recipe.name} recipe details`} className="panel recipe-card recipe-card-button" onClick={onOpen} type="button">
      <h2>{recipe.name}</h2>
      {recipe.description && <p className="recipe-description">{recipe.description}</p>}
      {isLastUsed && <span className="recipe-card-footer"><span className="default-pill">Last used</span></span>}
    </button>
  )
}

function BrewDetails({
  brew,
  bean,
  recipe,
  profile,
  temperatureUnit,
  water,
  onOpenRecipe,
  onOpenProfile,
}: {
  brew: Brew
  bean?: CoffeeBean
  recipe?: Recipe
  profile?: EquipmentProfile
  temperatureUnit: TemperatureUnit
  water?: WaterProduct
  onOpenRecipe: () => void
  onOpenProfile: () => void
}) {
  const score = getBrewScore(brew)
  return (
    <div className="brew-detail">
      <div className="brew-detail-score">
        <span>Overall score</span>
        <strong>{score ?? '—'}<small> / 10</small></strong>
      </div>
      <section className="brew-detail-section">
        <h3 className="brew-detail-heading">Tasting</h3>
        <TastingSummary tasting={brew.tasting ?? {}} />
      </section>
      <section className="brew-detail-section">
        <h3 className="brew-detail-heading">Flavours</h3>
        {brew.notes.length
          ? <div className="bean-tasting-notes">{brew.notes.map((note) => <span key={note}>{tastingNoteLabel(note)}</span>)}</div>
          : <p>—</p>}
        <dl className="brew-written">
          <dt>Flavour notes</dt>
          <dd>{brew.comments || '—'}</dd>
          <dt>Next time</dt>
          <dd>{brew.nextSteps || '—'}</dd>
        </dl>
      </section>
      <section className="brew-detail-section">
        <div className="eyebrow">COFFEE & WATER</div>
        <div className="brew-source-grid">
          <DetailItem label="Coffee bag" value={bean ? `${bean.name} · ${bean.roaster}` : ''} />
          <DetailItem label="Water source" value={water?.name ?? ''} />
        </div>
      </section>
      <section className="brew-detail-section">
        <div className="eyebrow">BREW PARAMETERS</div>
        <div className="brew-parameter-grid">
          <DetailItem label="Coffee dose" value={`${brew.beansG} g`} />
          <DetailItem label="Water weight" value={`${brew.waterG} g`} />
          <DetailItem label="Ratio" value={`1 : ${brew.beansG ? (brew.waterG / brew.beansG).toFixed(1) : '—'}`} />
          <DetailItem label="Temperature" value={formatTemperature(brew.temperatureC, temperatureUnit)} />
          <DetailItem label="Drawdown" value={formatDrawdown(brew.drawdownSeconds)} />
          <DetailItem label="Grind setting" value={brew.grindSize === null ? '' : String(brew.grindSize)} />
        </div>
      </section>
      <section className="brew-detail-section">
        <h3>Recipe</h3>
        {recipe
          ? <button className="brew-related-link" onClick={onOpenRecipe} type="button">{recipe.name}</button>
          : <p>Recipe unavailable</p>}
      </section>
      <section className="brew-detail-section">
        <h3>Gear Profile</h3>
        {profile
          ? <button className="brew-related-link" onClick={onOpenProfile} type="button">{profile.name}</button>
          : <p>Profile unavailable</p>}
      </section>
    </div>
  )
}

function PageTitle({ title, action, incomplete = false }: { title: string; action?: ReactNode; incomplete?: boolean }) {
  return <div className="page-title-row"><h1>{title}{incomplete && <RequirementMark label={title} />}</h1>{action}</div>
}

function RequirementMark({ label }: { label: string }) {
  return <span aria-label={`${label} required`} className="requirement-mark" role="img" title={`${label} required`}>!</span>
}

function EmptyState({ title, text }: { title: string; text?: string }) {
  return <div className="empty-state"><strong>{title}</strong>{text && <p>{text}</p>}</div>
}

function TagInput({ initialValues, label, name, placeholder, required = true, suggestions = [] }: { initialValues: string[]; label: string; name: string; placeholder: string; required?: boolean; suggestions?: string[] }) {
  const [values, setValues] = useState(() => trimTags(initialValues))
  const [draft, setDraft] = useState('')
  const [limitMessage, setLimitMessage] = useState('')
  const availableSuggestions = suggestions.filter((suggestion) => !values.some((value) => value.toLowerCase() === suggestion.toLowerCase()))

  const addValues = (value: string) => {
    const { additions, duplicates } = getTagAdditions(values, value)
    if (!additions.length && !duplicates.length) return
    if (additions.some((item) => item.length > FIELD_LIMITS.tag)) {
      setLimitMessage(`Each item can be up to ${FIELD_LIMITS.tag} characters.`)
      return
    }
    if (values.length + additions.length > FIELD_LIMITS.tags) {
      setLimitMessage(`You can add up to ${FIELD_LIMITS.tags} items.`)
      return
    }
    setValues([...values, ...additions])
    setDraft('')
    setLimitMessage(duplicates.length ? `Already added: ${duplicates.join(', ')}.` : '')
  }

  return (
    <div className={`field${required ? '' : ' field-optional'}`}>
      <label className="field-label" htmlFor={`${name}-entry`}>{label}</label>
      <div className="tag-input-control">
        {values.length > 0 && <div className="tag-input-chips">{values.map((value) => (
          <span className="tag-input-chip" key={value}>
            {value}
            <button aria-label={`Remove ${value}`} onClick={() => { setValues((current) => current.filter((item) => item !== value)); setLimitMessage('') }} type="button">×</button>
          </span>
        ))}</div>}
        <input
          id={`${name}-entry`}
          list={availableSuggestions.length ? `${name}-suggestions` : undefined}
          name={`${name}Entry`}
          onBlur={() => addValues(draft)}
          onChange={(event) => { setDraft(event.target.value); setLimitMessage('') }}
          aria-describedby={`${name}-limits`}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ',') {
              event.preventDefault()
              addValues(draft)
            } else if (event.key === 'Backspace' && !draft && values.length) {
              setValues((current) => current.slice(0, -1))
            }
          }}
          placeholder={placeholder}
          required={required && values.length === 0}
          maxLength={FIELD_LIMITS.tags * (FIELD_LIMITS.tag + 2)}
          title={`Up to ${FIELD_LIMITS.tags} items, ${FIELD_LIMITS.tag} characters each`}
          type="text"
          value={draft}
        />
        <p className="form-hint" id={`${name}-limits`} role="status">
          {limitMessage || `Up to ${FIELD_LIMITS.tags} items, ${FIELD_LIMITS.tag} characters each.`}
        </p>
        {availableSuggestions.length > 0 && (
          <datalist id={`${name}-suggestions`}>
            {availableSuggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
          </datalist>
        )}
        <input name={name} type="hidden" value={values.join(', ')} />
      </div>
    </div>
  )
}

function CountryRegionFields({
  country,
  onChange,
  region,
}: {
  country: string
  onChange: (form: HTMLFormElement) => void
  region: string
}) {
  const [countryValue, setCountryValue] = useState(country)
  const matchingCountry = Object.keys(coffeeOriginRegions).find(
    (name) => name.toLocaleLowerCase() === countryValue.trim().toLocaleLowerCase(),
  )
  const regions = matchingCountry ? coffeeOriginRegions[matchingCountry] : []

  const updateGeneratedName = (form: HTMLFormElement | null) => {
    if (form) onChange(form)
  }

  return (
    <>
      <Field label="Country">
        <input
          autoFocus
          defaultValue={country}
          list="coffee-country-options"
          maxLength={FIELD_LIMITS.text}
          name="country"
          onChange={(event) => {
            setCountryValue(event.currentTarget.value)
            updateGeneratedName(event.currentTarget.form)
          }}
          placeholder="Colombia"
          required
        />
      </Field>
      <datalist id="coffee-country-options">
        {Object.keys(coffeeOriginRegions).map((name) => <option key={name} value={name} />)}
      </datalist>
      <Field label="Region">
        <input
          defaultValue={region}
          list="coffee-region-options"
          maxLength={FIELD_LIMITS.text}
          name="region"
          onChange={(event) => updateGeneratedName(event.currentTarget.form)}
          placeholder="Huila"
          required
        />
      </Field>
      <datalist id="coffee-region-options">
        {regions.map((name) => <option key={name} value={name} />)}
      </datalist>
    </>
  )
}

function Field({ label, unit, hint, optional = false, children }: { label: string; unit?: string; hint?: string; optional?: boolean; children: ReactNode }) {
  return <label className={`field${optional ? ' field-optional' : ''}`}><span className="field-label">{label}{hint && <span className="field-hint">{hint}</span>}{unit && <span className="field-unit">{unit}</span>}</span>{children}</label>
}

function CurrencySelector({ currentCurrency }: { currentCurrency: string }) {
  const options = useMemo(() => getCurrencyOptions(currentCurrency), [currentCurrency])

  return (
    <Field label="Currency"><select defaultValue={currentCurrency} name="currency">
      {options.map(({ code, name }) => <option key={code} value={code}>{code} — {name}</option>)}
    </select></Field>
  )
}

function FormActions({ onCancel, submitLabel }: { onCancel: () => void; submitLabel: string }) {
  return <div className="form-actions"><button className="button button-light" onClick={onCancel} type="button">Cancel</button><button className="button button-dark" type="submit">{submitLabel} <ArrowRight size={15} /></button></div>
}

function RecordDetailActions({ onEdit, onDelete, onDuplicate }: { onEdit: () => void; onDelete: () => void; onDuplicate?: () => void }) {
  return (
    <div className="record-detail-actions">
      <button className="button button-outline" onClick={onEdit} type="button">Edit</button>
      {onDuplicate && <button className="button button-outline" onClick={onDuplicate} type="button">Duplicate</button>}
      <button className="button button-danger" onClick={onDelete} type="button">Delete</button>
    </div>
  )
}

function ModalShell({ title, onClose, children, headerAction }: { title: string; onClose: () => void; children: ReactNode; headerAction?: ReactNode }) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section aria-labelledby="modal-title" aria-modal="true" className="modal" role="dialog">
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <div className="modal-header-actions">
            {headerAction}
            <button aria-label="Close dialog" className="modal-close" onClick={onClose} type="button">×</button>
          </div>
        </header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  )
}

function modalTitle(modal: Exclude<Modal, null>, equipmentKind: EquipmentKind, editing = false) {
  if (modal === 'equipment') return `${editing ? 'Edit' : 'Add'} ${equipmentItemLabel(equipmentKind).toLowerCase()}`
  if (editing) return ({
    brew: 'Edit brew',
    coffee: 'Edit coffee bag',
    water: 'Edit water',
    recipe: 'Edit recipe',
    profile: 'Edit gear profile',
    settings: 'Settings',
  })[modal]
  return ({ brew: 'Brew', coffee: 'Add coffee bag', water: 'Add water', recipe: 'Add recipe', profile: 'Gear profile', settings: 'Settings' })[modal]
}

function App() {
  const [loginToken, setLoginToken] = useState<string | null>(() => new URL(window.location.href).searchParams.get('token') || null)
  const [status, setStatus] = useState<AppStatus>('loading')
  const [user, setUser] = useState<JournalUser | null>(null)
  const [journal, setJournal] = useState<AppData | null>(null)
  const [journalVersion, setJournalVersion] = useState<number | null>(null)
  const [recoveryDrafts, setRecoveryDrafts] = useState<JournalDraft[]>([])
  const [recoveredDraft, setRecoveredDraft] = useState<JournalDraft | null>(null)
  const [localJournal, setLocalJournal] = useState<AppData | null>(null)
  const [email, setEmail] = useState('')
  const [loginCode, setLoginCode] = useState<string[]>(() => Array.from({ length: 6 }, () => ''))
  const [hasLoginCode, setHasLoginCode] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [codeError, setCodeError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0)
  const [importWarning, setImportWarning] = useState('')
  const hasInitialLinkToken = useRef(loginToken !== null)
  const verifiedLoginToken = useRef<string | null>(null)

  useEffect(() => {
    if (!resendCooldownSeconds) return
    const timeout = window.setTimeout(() => {
      setResendCooldownSeconds((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearTimeout(timeout)
  }, [resendCooldownSeconds])

  const loadJournalFor = useCallback(async (nextUser: JournalUser, ignoreDrafts = false) => {
    setStatus('loading')
    const response = await fetch('/api/journal')
    if (response.status === 401) {
      setUser(null)
      setStatus('signed-out')
      return
    }
    if (!response.ok) throw new Error(await responseError(response, 'Could not load your journal.'))

    const result = await readCloudJournal(response)
    setUser(nextUser)
    setJournalVersion(result.version)
    setRecoveredDraft(null)
    let localJournalWarning = ''
    let hasImportableLocalJournal = false
    try {
      if (hasLocalJournal()) {
        const localOwnerId = localStorage.getItem(LOCAL_OWNER_KEY)
        if (localOwnerId && localOwnerId !== nextUser.id) {
          localJournalWarning = 'A local journal copy associated with another account was not imported.'
        } else if (result.data) {
          if (localOwnerId === null) localStorage.setItem(LOCAL_OWNER_KEY, nextUser.id)
          localJournalWarning = 'A local journal copy remains in this browser and was not imported. Back it up before clearing browser data.'
        } else {
          hasImportableLocalJournal = true
        }
      }
    } catch (storageError) {
      console.error('Could not safely check the old local journal.', storageError)
      localJournalWarning = 'This browser has an older local journal that could not be safely associated with an account.'
    }

    let drafts: JournalDraft[] = []
    if (!ignoreDrafts) {
      try {
        drafts = readDrafts(localStorage, nextUser.id)
      } catch (storageError) {
        console.error('Could not read journal recovery copies.', storageError)
        localJournalWarning = 'This browser could not read its recovery copies. They have not been deleted.'
      }
    }

    if (result.data) {
      setJournal(normalizeJournalData(result.data))
      setLocalJournal(null)
      setImportWarning(localJournalWarning)
      setRecoveryDrafts(drafts)
      setStatus(drafts.length ? 'recovering' : 'ready')
      return
    }

    if (hasImportableLocalJournal) {
      try {
        setLocalJournal(readData())
        setStatus('importing')
      } catch (readError) {
        setError(readError instanceof Error ? readError.message : 'Could not read your local journal.')
        setStatus('local-error')
      }
      return
    }
    setJournal(initialData())
    setLocalJournal(null)
    setImportWarning(localJournalWarning)
    setRecoveryDrafts(drafts)
    setStatus(drafts.length ? 'recovering' : 'ready')
  }, [])

  const checkSession = useCallback(async () => {
    try {
      const currentUser = await getCurrentUser()
      if (!currentUser) {
        setUser(null)
        setStatus('signed-out')
        return
      }
      await loadJournalFor(currentUser)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not connect.')
      setStatus('error')
    }
  }, [loadJournalFor])

  useEffect(() => {
    if (!loginToken) return
    const url = new URL(window.location.href)
    if (!url.searchParams.has('token')) return
    url.searchParams.delete('token')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }, [loginToken])

  useEffect(() => {
    if (hasInitialLinkToken.current) return
    let cancelled = false
    getCurrentUser().then((currentUser) => {
      if (cancelled) return
      if (!currentUser) {
        setUser(null)
        setStatus('signed-out')
        return
      }
      return loadJournalFor(currentUser)
    }).catch((requestError: unknown) => {
      if (cancelled) return
      setError(requestError instanceof Error ? requestError.message : 'Could not connect.')
      setStatus('error')
    })
    return () => { cancelled = true }
  }, [loadJournalFor])

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setCodeError('')
    setNotice('')
    try {
      const response = await fetch('/api/auth/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get('Retry-After')) || 30
          setResendCooldownSeconds(retryAfter)
        }
        throw new Error(await responseError(response, 'Could not send a sign-in link.'))
      }
      const result = await response.json() as { message?: string; user?: JournalUser }
      if (result.user) {
        try {
          await loadJournalFor(result.user)
        } catch (requestError) {
          setError(requestError instanceof Error ? requestError.message : 'Could not load your journal.')
          setStatus('error')
        }
        return
      }
      setNotice(result.message ?? 'Check your inbox. Use the link in your browser, or enter the code here.')
      setLoginCode(Array.from({ length: 6 }, () => ''))
      setHasLoginCode(true)
      setResendCooldownSeconds(30)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not send a sign-in link.')
    } finally {
      setBusy(false)
    }
  }

  async function verifyLoginCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setCodeError('')
    try {
      const response = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code: loginCode.join('') }),
      })
      if (!response.ok) throw new Error(await responseError(response, 'This sign-in code is invalid or has expired.'))
      const result = await response.json() as { user: JournalUser }
      setLoginCode(Array.from({ length: 6 }, () => ''))
      setHasLoginCode(false)
      try {
        await loadJournalFor(result.user)
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Could not load your journal.')
        setStatus('error')
      }
    } catch (requestError) {
      setCodeError(requestError instanceof Error ? requestError.message : 'Could not verify this sign-in code.')
    } finally {
      setBusy(false)
    }
  }

  const verifyLink = useCallback(async () => {
    if (!loginToken) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: loginToken }),
      })
      if (!response.ok) throw new Error(await responseError(response, 'This sign-in link is invalid or has expired.'))
      const result = await response.json() as { user: JournalUser }
      setLoginToken(null)
      try {
        await loadJournalFor(result.user)
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'Could not load your journal.')
        setStatus('error')
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not verify this sign-in link.')
      setLoginToken(null)
      setStatus('signed-out')
    } finally {
      setBusy(false)
    }
  }, [loginToken, loadJournalFor])

  useEffect(() => {
    if (!loginToken || verifiedLoginToken.current === loginToken) return
    verifiedLoginToken.current = loginToken
    void verifyLink()
  }, [loginToken, verifyLink])

  async function finishFirstJournal(nextJournal: AppData, journalUser: JournalUser) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/journal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
        body: JSON.stringify(nextJournal),
      })
      if (!response.ok) throw new Error(await responseError(response, 'Could not save your journal.'))
      const version = await savedJournalVersion(response)

      try {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem(LOCAL_OWNER_KEY)
      } catch (storageError) {
        console.error('Could not clear the old local journal after saving it.', storageError)
        try {
          localStorage.setItem(LOCAL_OWNER_KEY, journalUser.id)
        } catch (ownerError) {
          console.error('Could not protect the old local journal from another account.', ownerError)
        }
        setImportWarning('Your journal was saved, but this browser could not clear its old local copy. Avoid sharing this browser profile.')
      }
      setJournal(nextJournal)
      setJournalVersion(version)
      setLocalJournal(null)
      setStatus('ready')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not save your journal.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    const response = await fetch('/api/auth/logout', { method: 'POST' })
    if (!response.ok) throw new Error(await responseError(response, 'Could not sign out.'))
    setUser(null)
    setJournal(null)
    setRecoveredDraft(null)
    setLocalJournal(null)
    setImportWarning('')
    setStatus('signed-out')
  }

  async function continueWithoutLocalJournal(journalUser: JournalUser) {
    setBusy(true)
    setError('')
    try {
      if (localStorage.getItem(STORAGE_KEY) === null) {
        throw new Error('The local journal is no longer available. Try again.')
      }
      const ownerId = localStorage.getItem(LOCAL_OWNER_KEY)
      if (ownerId && ownerId !== journalUser.id) {
        throw new Error('The local journal belongs to another account. Try again.')
      }
      if (!ownerId) localStorage.setItem(LOCAL_OWNER_KEY, journalUser.id)

      const response = await fetch('/api/journal', { cache: 'no-store' })
      if (!response.ok) throw new Error(await responseError(response, 'Could not load your journal.'))
      const result = await readCloudJournal(response)
      const nextJournal = result.data ? normalizeJournalData(result.data) : initialData()
      let version = result.version
      if (!result.data) {
        const saveResponse = await fetch('/api/journal', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'If-None-Match': '*' },
          body: JSON.stringify(nextJournal),
        })
        if (!saveResponse.ok) throw new Error(await responseError(saveResponse, 'Could not save your journal.'))
        version = await savedJournalVersion(saveResponse)
      }

      setJournal(nextJournal)
      setJournalVersion(version)
      setLocalJournal(null)
      setImportWarning('Your unreadable local journal was not imported and remains in this browser. Back it up before clearing browser data.')
      setStatus('ready')
    } catch (continueError) {
      setError(continueError instanceof Error ? continueError.message : 'Could not open your journal.')
    } finally {
      setBusy(false)
    }
  }

  async function signOutFromLocalError() {
    setBusy(true)
    setError('')
    try {
      await signOut()
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Could not sign out.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteAccount(userId: string) {
    const response = await fetch('/api/account', { method: 'DELETE' })
    if (!response.ok) throw new Error(await responseError(response, 'Could not delete the account.'))

    let notice = 'Your account and journal have been permanently deleted.'
    try {
      const localOwnerId = localStorage.getItem(LOCAL_OWNER_KEY)
      if (!localOwnerId || localOwnerId === userId) {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem(LOCAL_OWNER_KEY)
      }
      for (const draft of readDrafts(localStorage, userId)) localStorage.removeItem(draft.key)
      localStorage.removeItem(compareDraftKey(userId))
    } catch (error) {
      console.error('Could not clear the local journal after account deletion.', error)
      notice = 'Your account was deleted, but this browser could not clear its saved local journal. Clear this site’s browser data to remove that copy.'
    }

    setUser(null)
    setJournal(null)
    setLocalJournal(null)
    setImportWarning('')
    setEmail('')
    setError('')
    setNotice(notice)
    setStatus('signed-out')
  }

  if (status === 'loading') {
    return <AuthPage loading />
  }

  if (status === 'error') {
    return <AuthPage error={error} onRetry={() => { setError(''); setStatus('loading'); void checkSession() }} />
  }

  if (status === 'local-error' && user) {
    return (
      <LocalJournalErrorPage
        busy={busy}
        error={error}
        onRetry={() => { setError(''); setStatus('loading'); void checkSession() }}
        onContinue={() => void continueWithoutLocalJournal(user)}
        onSignOut={() => void signOutFromLocalError()}
      />
    )
  }

  if (status === 'signed-out') {
    return (
      <AuthPage
        busy={busy}
        resendCooldownSeconds={resendCooldownSeconds}
        email={email}
        codeSent={hasLoginCode}
        loginCode={loginCode}
        error={error}
        codeError={codeError}
        notice={notice}
        onEmailChange={setEmail}
        onChangeEmail={() => {
          setHasLoginCode(false)
          setLoginCode(Array.from({ length: 6 }, () => ''))
          setCodeError('')
          setNotice('')
          setError('')
          setResendCooldownSeconds(0)
        }}
        onLoginCodeChange={setLoginCode}
        onRequestLink={requestLink}
        onVerifyCode={verifyLoginCode}
      />
    )
  }

  if (status === 'importing' && user && localJournal) {
    return (
      <ImportPage
        busy={busy}
        error={error}
        journal={localJournal}
        user={user}
        onImport={() => void finishFirstJournal(localJournal, user)}
        onStartFresh={() => void finishFirstJournal(initialData(), user)}
        onOpenCloud={() => {
          setError('')
          void loadJournalFor(user).catch((requestError: unknown) => {
            setError(requestError instanceof Error ? requestError.message : 'Could not load your journal.')
            setStatus('error')
          })
        }}
      />
    )
  }

  if (status === 'recovering' && user && journal) {
    return (
      <RecoveryPage
        drafts={recoveryDrafts}
        onOpenCloud={() => { setRecoveredDraft(null); setStatus('ready') }}
        onRecover={(draft) => {
          setJournal(draft.data)
          setJournalVersion(draft.version)
          setRecoveredDraft(draft)
          setStatus('ready')
        }}
        onDiscard={(draft) => {
          if (!window.confirm('Delete this recovery copy from this browser? This cannot be undone.')) return
          try {
            localStorage.removeItem(draft.key)
            setRecoveryDrafts((current) => current.filter((item) => item.key !== draft.key))
          } catch (discardError) {
            setError(discardError instanceof Error ? discardError.message : 'Could not delete the recovery copy.')
          }
        }}
        error={error}
      />
    )
  }

  if (status === 'ready' && user && journal) {
    return (
      <JournalApp
        key={`${user.id}:${journalVersion ?? 'new'}:${recoveredDraft?.key ?? 'cloud'}`}
        initialJournal={journal}
        initialVersion={journalVersion}
        recoveredDraft={recoveredDraft}
        user={user}
        onSignOut={signOut}
        onDeleteAccount={() => deleteAccount(user.id)}
        onOpenCloud={() => {
          setError('')
          void loadJournalFor(user, true).catch((requestError: unknown) => {
            setError(requestError instanceof Error ? requestError.message : 'Could not load your journal.')
            setStatus('error')
          })
        }}
        syncWarning={importWarning}
      />
    )
  }

  return <AuthPage error="Your journal could not be opened. Please try again." onRetry={() => { setError(''); setStatus('loading'); void checkSession() }} />
}

function LocalJournalErrorPage({
  busy,
  error,
  onRetry,
  onContinue,
  onSignOut,
}: {
  busy: boolean
  error: string
  onRetry: () => void
  onContinue: () => void
  onSignOut: () => void
}) {
  return (
    <main className="auth-page">
      <section className="auth-card import-card">
        <h1>Local journal unavailable</h1>
        <p className="auth-copy">Your local copy could not be read. You can retry, or continue without importing it. Your local copy will remain in this browser.</p>
        {error && <p className="auth-message error" role="alert">{error}</p>}
        <button className="button button-dark auth-submit" disabled={busy} onClick={onRetry} type="button">Retry</button>
        <button className="button button-light auth-submit" disabled={busy} onClick={onContinue} type="button">
          {busy ? 'Please wait…' : 'Continue without local data'}
        </button>
        <button className="button button-light auth-submit" disabled={busy} onClick={onSignOut} type="button">Sign out</button>
      </section>
    </main>
  )
}

function AuthPage({
  loading = false,
  busy = false,
  resendCooldownSeconds = 0,
  email = '',
  codeSent = false,
  loginCode = [],
  notice = '',
  error = '',
  codeError = '',
  onEmailChange,
  onChangeEmail,
  onLoginCodeChange,
  onRequestLink,
  onVerifyCode,
  onRetry,
}: {
  loading?: boolean
  busy?: boolean
  resendCooldownSeconds?: number
  email?: string
  codeSent?: boolean
  loginCode?: string[]
  notice?: string
  error?: string
  codeError?: string
  onEmailChange?: (email: string) => void
  onChangeEmail?: () => void
  onLoginCodeChange?: (code: string[]) => void
  onRequestLink?: (event: FormEvent<HTMLFormElement>) => void
  onVerifyCode?: (event: FormEvent<HTMLFormElement>) => void
  onRetry?: () => void
}) {
  const codeInputRefs = useRef<Array<HTMLInputElement | null>>([])
  const pendingCodeFocus = useRef<number | null>(null)

  useEffect(() => {
    if (pendingCodeFocus.current === null) return
    codeInputRefs.current[pendingCodeFocus.current]?.focus()
    pendingCodeFocus.current = null
  }, [loginCode])

  function updateCodeDigit(index: number, value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6 - index)
    const nextCode = [...loginCode]
    if (!digits) {
      nextCode[index] = ''
      onLoginCodeChange?.(nextCode)
      return
    }

    digits.split('').forEach((digit, offset) => {
      nextCode[index + offset] = digit
    })
    const nextIndex = Math.min(index + digits.length, 5)
    if (nextCode.every((digit, digitIndex) => digit === loginCode[digitIndex])) {
      codeInputRefs.current[nextIndex]?.focus()
      return
    }
    pendingCodeFocus.current = nextIndex
    onLoginCodeChange?.(nextCode)
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="auth-brand">
          <strong className="auth-brand-name">coflog</strong>
          <p className="auth-tagline">Coffee logger for home brewers.</p>
        </div>
        {loading ? (
          <>
            <h1>Opening your journal</h1>
            <p className="auth-copy">Checking your sign-in…</p>
          </>
        ) : onRetry ? (
          <>
            <h1>Connection issue</h1>
            <p className="auth-copy">{error}</p>
            <button className="button button-dark auth-submit" onClick={onRetry} type="button">Retry</button>
          </>
        ) : (
          <>
            <h1>Sign in</h1>
            <form className="auth-form" onSubmit={onRequestLink}>
              <label className="field">
                <span className="field-label">Email</span>
                <input autoComplete="email" autoFocus maxLength={254} name="email" onChange={(event) => onEmailChange?.(event.target.value)} readOnly={codeSent} required type="email" value={email} />
              </label>
              {codeSent && <button className="text-button" onClick={onChangeEmail} type="button">Use a different email</button>}
              {error && <p className="auth-message error" role="alert">{error}</p>}
              <button className="button button-dark auth-submit" disabled={busy || resendCooldownSeconds > 0} type="submit">
                {busy
                  ? (import.meta.env.DEV ? 'Opening…' : 'Sending sign-in email…')
                  : resendCooldownSeconds > 0
                    ? error
                      ? `Try again in ${resendCooldownSeconds}s`
                      : `Sign-in email sent · ${resendCooldownSeconds}s`
                    : (import.meta.env.DEV ? 'Open journal' : 'Send sign-in email')}
              </button>
              {notice && <p className="auth-message success" role="status">{notice}</p>}
            </form>
            {codeSent && (
              <>
                <div className="auth-divider" role="separator" aria-label="or">OR</div>
                <form className="auth-form auth-code-form" onSubmit={onVerifyCode}>
                  <div className="field">
                    <span className="field-label" id="login-code-label">One-time code</span>
                    <div aria-labelledby="login-code-label" className="auth-code-entry" role="group">
                      {Array.from({ length: 6 }, (_, index) => (
                        <input
                          aria-label={`Digit ${index + 1} of 6`}
                          autoComplete={index === 0 ? 'one-time-code' : 'off'}
                          className="auth-code-slot"
                          disabled={busy}
                          id={`login-code-${index + 1}`}
                          inputMode="numeric"
                          key={index}
                          maxLength={6}
                          name={`code-${index + 1}`}
                          onChange={(event) => updateCodeDigit(index, event.target.value)}
                          onFocus={(event) => event.currentTarget.select()}
                          onKeyDown={(event) => {
                            if (event.key === 'Backspace') {
                              event.preventDefault()
                              if (loginCode[index]) {
                                const nextCode = [...loginCode]
                                nextCode[index] = ''
                                onLoginCodeChange?.(nextCode)
                              } else if (index > 0 && loginCode[index - 1]) {
                                const nextCode = [...loginCode]
                                nextCode[index - 1] = ''
                                onLoginCodeChange?.(nextCode)
                                codeInputRefs.current[index - 1]?.focus()
                              }
                            } else if (event.key === 'ArrowLeft' && index > 0) {
                              event.preventDefault()
                              codeInputRefs.current[index - 1]?.focus()
                            } else if (event.key === 'ArrowRight' && index < 5) {
                              event.preventDefault()
                              codeInputRefs.current[index + 1]?.focus()
                            }
                          }}
                          pattern="\d"
                          ref={(element) => { codeInputRefs.current[index] = element }}
                          required
                          type="text"
                          value={loginCode[index] ?? ''}
                        />
                      ))}
                    </div>
                  </div>
                  {codeError && <p className="auth-message error" role="alert">{codeError}</p>}
                  <button className="button button-dark auth-submit" disabled={busy} type="submit">
                    {busy ? 'Checking code…' : 'Sign in with code'}
                  </button>
                  <p className="auth-message">Using the code invalidates the email link.</p>
                </form>
              </>
            )}
          </>
        )}
      </section>
    </main>
  )
}

function ImportPage({
  busy,
  error,
  journal,
  user,
  onImport,
  onStartFresh,
  onOpenCloud,
}: {
  busy: boolean
  error: string
  journal: AppData
  user: JournalUser
  onImport: () => void
  onStartFresh: () => void
  onOpenCloud: () => void
}) {
  return (
    <main className="auth-page">
      <section className="auth-card import-card">
        <h1>Local data</h1>
        <p className="auth-copy">Import into {user.email}?</p>
        <div className="import-summary">
          <span>{journal.beans.length} bags</span>
          <span>{journal.recipes.length} recipes</span>
          <span>{journal.brews.length} brews</span>
        </div>
        {error && <p className="auth-message error" role="alert">{error}</p>}
        <button className="button button-dark auth-submit" disabled={busy} onClick={onImport} type="button">
          {busy ? 'Saving…' : 'Import'}
        </button>
        <button className="button button-light auth-submit" disabled={busy} onClick={onStartFresh} type="button">
          Start empty · clear local data
        </button>
        {error && <button className="button button-light auth-submit" disabled={busy} onClick={onOpenCloud} type="button">Check cloud journal</button>}
      </section>
    </main>
  )
}

function RecoveryPage({ drafts, error, onOpenCloud, onRecover, onDiscard }: {
  drafts: JournalDraft[]
  error: string
  onOpenCloud: () => void
  onRecover: (draft: JournalDraft) => void
  onDiscard: (draft: JournalDraft) => void
}) {
  return (
    <main className="auth-page">
      <section className="auth-card import-card">
        <h1>Recovery copies</h1>
        <p className="auth-copy">These copies may contain unsaved changes from this browser. Opening the cloud journal keeps them here.</p>
        {error && <p className="auth-message error" role="alert">{error}</p>}
        {drafts.map((draft) => (
          <div className="settings-section" key={draft.key}>
            <p>{new Date(draft.savedAt).toLocaleString()} · {draft.data.beans.length} bags · {draft.data.brews.length} brews</p>
            <button className="button button-dark auth-submit" onClick={() => onRecover(draft)} type="button">Open recovery copy</button>
            <button className="button button-light auth-submit" onClick={() => onDiscard(draft)} type="button">Delete recovery copy</button>
          </div>
        ))}
        <button className="button button-light auth-submit" onClick={onOpenCloud} type="button">Open cloud journal</button>
      </section>
    </main>
  )
}

export default App
