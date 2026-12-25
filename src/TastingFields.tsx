import { useState } from 'react'
import { TASTING_ATTRIBUTES, type AttributeTasting, type Tasting } from './model'

const OPEN_KEY = 'coflog-full-tasting-open'
const LEVELS = [1, 2, 3, 4, 5]
const SCALES = [
  { key: 'intensity', label: 'Intensity' },
  { key: 'quality', label: 'Quality' },
] as const

function readOpenPreference(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function writeOpenPreference(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0')
  } catch {
    // The preference is a convenience; logging still works without storage.
  }
}

export function RatingRow({
  text,
  label,
  value,
  onChange,
}: {
  text: string
  label: string
  value: number | undefined
  onChange: (value: number | undefined) => void
}) {
  return (
    <div className="tasting-scale">
      <span>{text}</span>
      {LEVELS.map((level) => (
        <button aria-label={`${label} ${level} of 5`} aria-pressed={value === level} key={level} onClick={() => onChange(value === level ? undefined : level)} type="button">
          {level}
        </button>
      ))}
    </div>
  )
}

export function TastingFields({
  value,
  onChange,
  noteMaxLength,
}: {
  value: Tasting
  onChange: (tasting: Tasting) => void
  noteMaxLength: number
}) {
  // Always open when there is saved detail, so editing never hides it.
  const [initiallyOpen] = useState(() => Object.keys(value).length > 0 || readOpenPreference())
  const [openNotes, setOpenNotes] = useState<ReadonlySet<string>>(() => new Set(TASTING_ATTRIBUTES.filter(({ key }) => value[key]?.note).map(({ key }) => key)))

  const toggleNote = (key: string) => setOpenNotes((current) => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })

  return (
    <details className="full-tasting" open={initiallyOpen}>
      <summary onClick={(event) => writeOpenPreference(!(event.currentTarget.parentElement as HTMLDetailsElement).open)}>
        Full tasting <span className="field-hint">Fragrance to finish, optional</span>
      </summary>
      {TASTING_ATTRIBUTES.map(({ key, label, hint }) => {
        const attribute: AttributeTasting = value[key] ?? {}
        const update = (changes: AttributeTasting) => onChange({ ...value, [key]: { ...attribute, ...changes } })
        return (
          <div aria-label={label} className="tasting-attribute" key={key} role="group">
            <div className="tasting-attribute-heading">
              <strong>{label}</strong>
              {hint && <span className="field-hint">{hint}</span>}
              <button aria-expanded={openNotes.has(key)} aria-label={`${openNotes.has(key) ? 'Hide' : attribute.note ? 'Show' : 'Add'} ${label.toLowerCase()} note`} className="text-button" onClick={() => toggleNote(key)} type="button">
                {openNotes.has(key) ? '− Hide note' : attribute.note ? 'Show note •' : '+ Note'}
              </button>
            </div>
            {SCALES.map((scale) => <RatingRow key={scale.key} label={`${label} ${scale.key}`} onChange={(level) => update({ [scale.key]: level })} text={scale.label} value={attribute[scale.key]} />)}
            {openNotes.has(key) && <label className="field"><textarea aria-label={`${label} note`} maxLength={noteMaxLength} onChange={(event) => update({ note: event.target.value })} rows={2} value={attribute.note ?? ''} /></label>}
          </div>
        )
      })}
    </details>
  )
}

export function TastingSummary({ tasting }: { tasting: Tasting }) {
  return (
    <table className="tasting-table">
      <thead>
        <tr>
          <th scope="col"><span className="visually-hidden">Attribute</span></th>
          {SCALES.map((scale) => <th key={scale.key} scope="col">{scale.label}</th>)}
        </tr>
      </thead>
      {TASTING_ATTRIBUTES.map(({ key, label }) => {
        const attribute: AttributeTasting = tasting[key] ?? {}
        return (
          <tbody key={key}>
            <tr>
              <th scope="row">{label}</th>
              {SCALES.map((scale) => <td key={scale.key}>{attribute[scale.key] === undefined ? '—' : `${attribute[scale.key]} / 5`}</td>)}
            </tr>
            {attribute.note && <tr><td className="tasting-table-note" colSpan={3}>{attribute.note}</td></tr>}
          </tbody>
        )
      })}
    </table>
  )
}
