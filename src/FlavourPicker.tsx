import { useState, type CSSProperties } from 'react'
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import { flavourGroups, flavourValue, getGroupSelections, tastingNoteLabel } from './flavourWheel'
import { toggleTastingNote } from './journalRules'

export function FlavourPicker({
  selected,
  onChange,
}: {
  selected: string[]
  onChange: (notes: string[]) => void
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())

  const toggleOpen = (key: string) => setOpen((current) => {
    const next = new Set(current)
    if (!next.delete(key)) next.add(key)
    return next
  })

  const choice = (value: string, label: string) => {
    const isSelected = selected.includes(value)
    return (
      <button aria-pressed={isSelected} className="flavour-row flavour-choice" key={value} onClick={() => onChange(toggleTastingNote(selected, value))} type="button">
        <span>{label}</span>
        <span aria-hidden="true" className="flavour-mark">{isSelected && <Check size={12} strokeWidth={3} />}</span>
      </button>
    )
  }

  const branch = (key: string, label: string, picked: number, color?: string) => (
    <button aria-expanded={open.has(key)} className="flavour-row" onClick={() => toggleOpen(key)} type="button">
      {color && <span aria-hidden="true" className="flavour-dot" style={{ backgroundColor: color } as CSSProperties} />}
      <span>{label}</span>
      {picked > 0 && <span className="flavour-count">{picked} picked</span>}
      {open.has(key) ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />}
    </button>
  )

  return (
    <div className="flavour-picker">
      {selected.length > 0 && (
        <div aria-label="Selected flavours" className="flavour-selected" role="group">
          {selected.map((value) => (
            <button aria-label={`Remove ${tastingNoteLabel(value)}`} className="flavour-chip" key={value} onClick={() => onChange(toggleTastingNote(selected, value))} type="button">
              {tastingNoteLabel(value)}
              <X aria-hidden="true" size={12} />
            </button>
          ))}
        </div>
      )}
      <div className="flavour-list">
        {flavourGroups.map((group) => (
          <div key={group.name}>
            {branch(group.name, group.name, getGroupSelections(group, selected).length, group.color)}
            {open.has(group.name) && (
              <div className="flavour-children">
                {choice(group.name, `Any ${group.name.toLowerCase()}`)}
                {group.sections.map((section) => {
                  const key = flavourValue(group, section.name)
                  const values = [key, ...section.notes.map((note) => flavourValue(group, note))]
                  return (
                    <div key={key}>
                      {branch(key, section.name, values.filter((value) => selected.includes(value)).length)}
                      {open.has(key) && (
                        <div className="flavour-children">
                          {choice(key, `Any ${section.name.toLowerCase()}`)}
                          {section.notes.map((note) => choice(flavourValue(group, note), note))}
                        </div>
                      )}
                    </div>
                  )
                })}
                {group.notes.map((note) => choice(flavourValue(group, note), note))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
