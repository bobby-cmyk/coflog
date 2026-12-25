import { useEffect, useRef, useState, type FormEvent } from 'react'
import { FlavourPicker } from './FlavourPicker'
import { RatingRow } from './TastingFields'
import { compareDraftKey, convertDraftTemperature, getHigherCup, getSettingDifferences, type CupSettings } from './compare'
import { cleanTasting, getDefaultBrewTemperature, getLatestBrew, getStoredBrewTemperature, hasEnoughCoffeeForBrew, isProfileUsable } from './journalRules'
import { TASTING_ATTRIBUTES, type AppData, type AttributeTasting, type Brew, type Comparison, type CupKey, type Tasting, type TastingAttribute, type TemperatureUnit } from './model'

const CUPS: CupKey[] = ['a', 'b']
const QUESTIONS: Record<TastingAttribute, { intensity: string; more: string }> = {
  fragrance: { intensity: 'How strong does each smell dry?', more: 'smells stronger' },
  aroma: { intensity: 'How strong does each smell wet?', more: 'smells stronger' },
  acidity: { intensity: 'How acidic is each?', more: 'is more acidic' },
  sweetness: { intensity: 'How sweet is each?', more: 'is sweeter' },
  body: { intensity: 'How much body does each have?', more: 'has more body' },
  finish: { intensity: 'How long does each finish last?', more: 'lasts longer' },
}
// Setup, one screen per attribute, flavours, then scores.
const FLAVOUR_STEP = TASTING_ATTRIBUTES.length + 1
const SCORE_STEP = FLAVOUR_STEP + 1

type CupTasting = {
  tasting: Tasting
  notes: string[]
  comments: string
  score: string
  drawdownMinutes: string
  drawdownSeconds: string
}

type Session = {
  step: number
  /** Set once tasting begins; only then is the session worth resuming. */
  started?: boolean
  /** The day tasting began, so a session saved later keeps the day it was brewed. */
  brewedAt?: string
  temperatureUnit: TemperatureUnit
  a: CupSettings
  /** Cup B follows cup A except where it has been changed. */
  changes: Partial<CupSettings>
  cups: Record<CupKey, CupTasting>
  /** One takeaway for the whole comparison. */
  nextSteps?: string
  sourceBrewId?: string
}

export type CompareStart = { beanId?: string }

function emptyCup(): CupTasting {
  return { tasting: {}, notes: [], comments: '', score: '', drawdownMinutes: '', drawdownSeconds: '' }
}

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function readSession(userId: string, unit: TemperatureUnit): Session | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(compareDraftKey(userId)) ?? 'null')
    const session = saved as Session | null
    if (!session || typeof session.step !== 'number' || !session.a || !session.changes || !session.cups?.a || !session.cups.b) return null
    const from = session.temperatureUnit ?? unit
    const convert = (value: string) => convertDraftTemperature(value, from, unit)
    return {
      ...session,
      temperatureUnit: unit,
      a: { ...session.a, temperature: convert(session.a.temperature) },
      changes: session.changes.temperature === undefined ? session.changes : { ...session.changes, temperature: convert(session.changes.temperature) },
    }
  } catch {
    return null
  }
}

function createSession(data: AppData, start: CompareStart): Session {
  const source = getLatestBrew(data.brews)
  const beans = data.beans.filter((bean) => !bean.finished)
  const beanId = [start.beanId, source?.beanId, beans[0]?.id].find((id) => beans.some((bean) => bean.id === id)) ?? ''
  const usable = data.profiles.filter((profile) => isProfileUsable(profile, new Map(data.equipment.map((item) => [item.id, item]))))
  const pick = (preferred: string | undefined, records: { id: string }[]) =>
    records.find((record) => record.id === preferred)?.id ?? records[0]?.id ?? ''
  return {
    step: 0,
    temperatureUnit: data.temperatureUnit,
    a: {
      beanId,
      recipeId: pick(source?.recipeId, data.recipes),
      waterId: pick(source?.waterId, data.waters),
      profileId: pick(source?.profileId, usable),
      grindSize: String(source?.grindSize ?? ''),
      temperature: String(getDefaultBrewTemperature(source, data.temperatureUnit)),
      beansG: String(source && source.beansG > 0 ? source.beansG : 15),
      waterG: String(source && source.waterG > 0 ? source.waterG : 250),
    },
    changes: {},
    cups: { a: emptyCup(), b: emptyCup() },
    sourceBrewId: source?.id,
  }
}

export function CompareSession({
  data,
  userId,
  start,
  onClose,
  onSave,
}: {
  data: AppData
  userId: string
  start: CompareStart
  onClose: () => void
  onSave: (brews: [Brew, Brew], comparison: Comparison) => void
}) {
  const [resumed, setResumed] = useState(() => readSession(userId, data.temperatureUnit) !== null)
  const [session, setSession] = useState<Session>(() => readSession(userId, data.temperatureUnit) ?? createSession(data, start))
  const [flavourCup, setFlavourCup] = useState<CupKey>('a')
  const [openNotes, setOpenNotes] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!session.started) return
    try {
      localStorage.setItem(compareDraftKey(userId), JSON.stringify(session))
    } catch {
      // Without storage the session still works; it just cannot be resumed.
    }
  }, [session, userId])

  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [session.step, error])

  const settings: Record<CupKey, CupSettings> = { a: session.a, b: { ...session.a, ...session.changes } }
  const beans = data.beans.filter((bean) => !bean.finished)
  const equipmentById = new Map(data.equipment.map((item) => [item.id, item]))
  const profiles = data.profiles.filter((profile) => isProfileUsable(profile, equipmentById))
  const differences = getSettingDifferences(settings.a, settings.b)
  const dialIn = settings.a.beanId === settings.b.beanId
  const cupName = (cup: CupKey) => data.beans.find((bean) => bean.id === settings[cup].beanId)?.name ?? 'Unknown coffee'
  const cupTitle = (cup: CupKey) => `${cup.toUpperCase()} · ${dialIn ? (cup === 'a' ? 'Original' : differences.length ? `Changed ${differences.join(', ').toLowerCase()}` : 'Same settings') : cupName(cup)}`

  const goTo = (step: number) => {
    setError('')
    setSession((current) => ({ ...current, step, started: current.started || step > 0, brewedAt: current.brewedAt ?? (step > 0 ? today() : undefined) }))
  }
  const updateCup = (cup: CupKey, changes: Partial<CupTasting>) =>
    setSession((current) => ({ ...current, cups: { ...current.cups, [cup]: { ...current.cups[cup], ...changes } } }))
  const updateSetting = (cup: CupKey, key: keyof CupSettings, value: string) =>
    setSession((current) => {
      if (cup === 'a') return { ...current, a: { ...current.a, [key]: value } }
      const changes = { ...current.changes }
      if (value === current.a[key]) delete changes[key]
      else changes[key] = value
      return { ...current, changes }
    })

  const discardDraft = () => {
    try {
      localStorage.removeItem(compareDraftKey(userId))
    } catch {
      // Nothing to clear when storage is unavailable.
    }
  }

  const startOver = () => {
    discardDraft()
    setSession(createSession(data, start))
    setResumed(false)
    setError('')
  }

  // Both cups come out of the same bag when dialling in, so check the second against what the first leaves.
  const getSetupProblem = (): string => {
    for (const cup of CUPS) {
      const value = settings[cup]
      if (!beans.some((bean) => bean.id === value.beanId)) return `Choose an active coffee bag for cup ${cup.toUpperCase()}.`
      if (!data.recipes.some((recipe) => recipe.id === value.recipeId) || !data.waters.some((water) => water.id === value.waterId) || !profiles.some((profile) => profile.id === value.profileId)) {
        return `Choose a recipe, water and gear profile for cup ${cup.toUpperCase()}.`
      }
      if (!(Number(value.beansG) > 0) || !(Number(value.waterG) > 0) || value.grindSize === '' || value.temperature === '') {
        return `Fill in grind, temperature, dose and water for cup ${cup.toUpperCase()}.`
      }
    }
    for (const bean of beans) {
      const dose = CUPS.reduce((total, cup) => total + (settings[cup].beanId === bean.id ? Number(settings[cup].beansG) : 0), 0)
      if (dose > 0 && !hasEnoughCoffeeForBrew(bean, undefined, dose)) return `There isn’t enough coffee left in ${bean.name} for this.`
    }
    return ''
  }

  const submitSetup = (event: FormEvent) => {
    event.preventDefault()
    const problem = getSetupProblem()
    if (problem) setError(problem)
    else goTo(1)
  }

  const submitScores = (event: FormEvent) => {
    event.preventDefault()
    const problem = getSetupProblem()
    if (problem) {
      goTo(0)
      setError(problem)
      return
    }
    const source = data.brews.find((brew) => brew.id === session.sourceBrewId)
    const brewedAt = session.brewedAt ?? today()
    // The takeaway is saved on the preferred cup, or cup A when neither scored higher.
    const takeawayCup: CupKey = Number(session.cups.b.score || -1) > Number(session.cups.a.score || -1) ? 'b' : 'a'
    const toBrew = (cup: CupKey): Brew => {
      const { beanId, recipeId, waterId, profileId, grindSize, temperature, beansG, waterG } = settings[cup]
      const result = session.cups[cup]
      return {
        id: crypto.randomUUID(),
        brewedAt,
        beanId,
        recipeId,
        waterId,
        profileId,
        beansG: Number(beansG),
        waterG: Number(waterG),
        temperatureC: getStoredBrewTemperature(Number(temperature), data.temperatureUnit, source),
        grindSize: Number(grindSize),
        drawdownSeconds: result.drawdownMinutes || result.drawdownSeconds
          ? Number(result.drawdownMinutes || 0) * 60 + Number(result.drawdownSeconds || 0)
          : null,
        notes: result.notes,
        comments: result.comments.trim(),
        rating: 0,
        score: result.score === '' ? undefined : Number(result.score),
        tasting: cleanTasting(result.tasting),
        nextSteps: cup === takeawayCup ? (session.nextSteps ?? '').trim() : '',
      }
    }
    const brews: [Brew, Brew] = [toBrew('a'), toBrew('b')]
    discardDraft()
    onSave(brews, { id: crypto.randomUUID(), createdAt: brewedAt, brewIds: [brews[0].id, brews[1].id] })
  }

  const attribute = TASTING_ATTRIBUTES[session.step - 1]
  const title = session.step === 0 ? 'Compare two cups' : attribute?.label ?? (session.step === FLAVOUR_STEP ? 'Flavours' : 'Scores')

  const select = (cup: CupKey, key: keyof CupSettings, label: string, records: { id: string; name: string }[]) => (
    <label className="field"><span className="field-label">{label}</span>
      <select onChange={(event) => updateSetting(cup, key, event.target.value)} required value={settings[cup][key]}>
        {!records.some((record) => record.id === settings[cup][key]) && <option value="">Choose…</option>}
        {records.map((record) => <option key={record.id} value={record.id}>{record.name}</option>)}
      </select>
    </label>
  )
  const number = (cup: CupKey, key: keyof CupSettings, label: string, limits: { min: number; max: number; step: number | 'any' }) => (
    <label className="field"><span className="field-label">{label}</span>
      <input inputMode="decimal" {...limits} onChange={(event) => updateSetting(cup, key, event.target.value)} required type="number" value={settings[cup][key]} />
    </label>
  )

  return (
    <div aria-label="Compare two cups" aria-modal="true" className="compare-screen" role="dialog">
      <header className="compare-header">
        <button aria-label="Close comparison" className="modal-close" onClick={onClose} type="button">×</button>
        <h2>{title}</h2>
        <span>{session.step > 0 && `${session.step} of ${SCORE_STEP}`}</span>
      </header>
      <div className="compare-scroll" ref={scroller}>
        <div className="compare-column">
          {resumed && <p className="compare-note">Picked up your unfinished comparison of {[...new Set(CUPS.map(cupName))].join(' and ')}. <button className="text-button" onClick={startOver} type="button">Start over</button></p>}
          {error && <p className="compare-note compare-error" role="alert">{error}</p>}

          {session.step === 0 && (
            <form className="compare-step" onInvalidCapture={(event) => {
              const section = (event.target as HTMLElement).closest('details')
              if (section) section.open = true
            }} onSubmit={submitSetup}>
              <p>{dialIn ? 'Same coffee: you’re dialling in. Change one thing on cup B.' : 'Different coffees: you’re learning to tell them apart.'}</p>
              {CUPS.map((cup) => (
                <fieldset className="compare-cup" key={cup}>
                  <legend>Cup {cup.toUpperCase()}</legend>
                  {select(cup, 'beanId', 'Coffee bag', beans)}
                  <details open={cup === 'b' && dialIn}>
                    <summary>{cup === 'a' ? 'Brew settings' : differences.length ? `Changed: ${differences.join(', ')}` : 'Same settings as cup A'}</summary>
                    <div className="compare-settings">
                      {select(cup, 'recipeId', 'Recipe', data.recipes)}
                      {select(cup, 'waterId', 'Water', data.waters)}
                      {select(cup, 'profileId', 'Gear profile', profiles)}
                      {number(cup, 'grindSize', 'Grind setting', { min: 0, max: 1000, step: 'any' })}
                      {number(cup, 'temperature', `Temperature °${data.temperatureUnit}`, data.temperatureUnit === 'F' ? { min: 32, max: 212, step: 1 } : { min: 0, max: 100, step: 0.1 })}
                      {number(cup, 'beansG', 'Coffee dose (g)', { min: 0.1, max: 2000, step: 0.1 })}
                      {number(cup, 'waterG', 'Water (g)', { min: 1, max: 20000, step: 1 })}
                      <label className="field"><span className="field-label">Drawdown min</span><input inputMode="numeric" max="10080" min="0" onChange={(event) => updateCup(cup, { drawdownMinutes: event.target.value })} step="1" type="number" value={session.cups[cup].drawdownMinutes} /></label>
                      <label className="field"><span className="field-label">Drawdown sec</span><input inputMode="numeric" max="59" min="0" onChange={(event) => updateCup(cup, { drawdownSeconds: event.target.value })} step="1" type="number" value={session.cups[cup].drawdownSeconds} /></label>
                    </div>
                  </details>
                </fieldset>
              ))}
              {dialIn && differences.length > 1 && <p className="compare-note">You changed {differences.length} things, so you won’t know which one made the difference.</p>}
              <div className="compare-actions">
                <button className="button button-outline" onClick={onClose} type="button">Cancel</button>
                <button className="button button-dark" type="submit">Start tasting</button>
              </div>
            </form>
          )}

          {attribute && (() => {
            const question = QUESTIONS[attribute.key]
            const rating = (cup: CupKey): AttributeTasting => session.cups[cup].tasting[attribute.key] ?? {}
            const update = (cup: CupKey, changes: AttributeTasting) => updateCup(cup, { tasting: { ...session.cups[cup].tasting, [attribute.key]: { ...rating(cup), ...changes } } })
            const stronger = getHigherCup(rating('a').intensity, rating('b').intensity)
            const preferred = getHigherCup(rating('a').quality, rating('b').quality)
            const scales = [
              { key: 'intensity' as const, title: 'Intensity', prompt: question.intensity, verdict: stronger && (stronger === 'same' ? 'About the same.' : `${stronger.toUpperCase()} ${question.more}.`) },
              { key: 'quality' as const, title: 'Quality', prompt: 'How much do you like it?', verdict: preferred && (preferred === 'same' ? 'You like them equally.' : `You prefer ${preferred.toUpperCase()}.`) },
            ]
            return (
              <div className="compare-step" key={attribute.key}>
                <ul className="compare-key">{CUPS.map((cup) => <li key={cup}>{cupTitle(cup)}</li>)}</ul>
                {scales.map((scale) => (
                  <section className="compare-cup" key={scale.key}>
                    <strong>{scale.title}</strong>
                    <p>{scale.prompt}</p>
                    {CUPS.map((cup) => <RatingRow key={cup} label={`Cup ${cup.toUpperCase()} ${attribute.label} ${scale.key}`} onChange={(level) => update(cup, { [scale.key]: level })} text={`Cup ${cup.toUpperCase()}`} value={rating(cup)[scale.key]} />)}
                    <p aria-live="polite" className="compare-verdict">{scale.verdict}</p>
                  </section>
                ))}
                {CUPS.map((cup) => {
                  const noteKey = `${cup}-${attribute.key}`
                  const noteOpen = openNotes.has(noteKey)
                  const note = rating(cup).note
                  return (
                    <div className="compare-cup-note" key={cup}>
                      <button aria-expanded={noteOpen} className="text-button" onClick={() => setOpenNotes((current) => {
                        const next = new Set(current)
                        if (!next.delete(noteKey)) next.add(noteKey)
                        return next
                      })} type="button">{noteOpen ? '− Hide' : note ? 'Show' : '+ Add'} note for cup {cup.toUpperCase()}{!noteOpen && note ? ' •' : ''}</button>
                      {noteOpen && <label className="field"><textarea aria-label={`Cup ${cup.toUpperCase()} ${attribute.label} note`} maxLength={500} onChange={(event) => update(cup, { note: event.target.value })} rows={2} value={note ?? ''} /></label>}
                    </div>
                  )
                })}
              </div>
            )
          })()}

          {session.step === FLAVOUR_STEP && (
            <div className="compare-step">
              <div aria-label="Cup" className="compare-choice" role="group">
                {CUPS.map((cup) => <button aria-pressed={flavourCup === cup} key={cup} onClick={() => setFlavourCup(cup)} type="button">Cup {cup.toUpperCase()}</button>)}
              </div>
              <strong>{cupTitle(flavourCup)}</strong>
              <FlavourPicker key={flavourCup} onChange={(notes) => updateCup(flavourCup, { notes })} selected={session.cups[flavourCup].notes} />
              <label className="field"><span className="field-label">Flavour notes</span>
                <textarea maxLength={5000} onChange={(event) => updateCup(flavourCup, { comments: event.target.value })} rows={3} value={session.cups[flavourCup].comments} />
              </label>
            </div>
          )}

          {session.step === SCORE_STEP && (
            <form className="compare-step" id="compare-scores" onSubmit={submitScores}>
              {CUPS.map((cup) => (
                <fieldset className="compare-cup" key={cup}>
                  <legend>{cupTitle(cup)}</legend>
                  <label className="field"><span className="field-label">Overall score out of 10</span>
                    <input inputMode="decimal" max="10" min="0" onChange={(event) => updateCup(cup, { score: event.target.value })} step="0.5" type="number" value={session.cups[cup].score} />
                  </label>
                </fieldset>
              ))}
              <label className="field"><span className="field-label">Next time, I’ll...</span>
                <input maxLength={5000} onChange={(event) => setSession((current) => ({ ...current, nextSteps: event.target.value }))} value={session.nextSteps ?? ''} />
              </label>
            </form>
          )}

          {session.step > 0 && (
            <div className="compare-actions">
              <button className="button button-outline" onClick={() => goTo(session.step - 1)} type="button">Back</button>
              {session.step < SCORE_STEP
                ? <button className="button button-dark" key="next" onClick={() => goTo(session.step + 1)} type="button">Next</button>
                : <button className="button button-dark" form="compare-scores" key="save" type="submit">Save comparison</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
