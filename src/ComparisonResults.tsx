import { getBiggestDifferences, getHigherCup, getSettingDifferences, type CupSettings } from './compare'
import { tastingNoteLabel } from './flavourWheel'
import { formatDrawdown, formatTemperature, getBrewScore } from './journalRules'
import { TASTING_ATTRIBUTES, type AppData, type Brew, type Comparison, type TastingAttribute } from './model'

function toSettings(brew: Brew): CupSettings {
  return {
    beanId: brew.beanId,
    recipeId: brew.recipeId,
    waterId: brew.waterId,
    profileId: brew.profileId,
    grindSize: String(brew.grindSize),
    temperature: String(brew.temperatureC),
    beansG: String(brew.beansG),
    waterG: String(brew.waterG),
  }
}

export function ComparisonResults({ data, comparison }: { data: AppData; comparison: Comparison }) {
  const [a, b] = comparison.brewIds.map((id) => data.brews.find((brew) => brew.id === id))
  if (!a || !b) return <p>One of these brews is no longer in your journal.</p>
  const cups = [{ label: 'A', brew: a }, { label: 'B', brew: b }]
  const bean = (brew: Brew) => data.beans.find((item) => item.id === brew.beanId)
  const dialIn = a.beanId === b.beanId
  const changed = getSettingDifferences(toSettings(a), toSettings(b))
  const settingValue = (brew: Brew, label: string) => ({
    Coffee: bean(brew)?.name,
    Recipe: data.recipes.find((item) => item.id === brew.recipeId)?.name,
    Water: data.waters.find((item) => item.id === brew.waterId)?.name,
    Gear: data.profiles.find((item) => item.id === brew.profileId)?.name,
    Grind: brew.grindSize,
    Temperature: formatTemperature(brew.temperatureC, data.temperatureUnit),
    Dose: `${brew.beansG} g`,
    'Water weight': `${brew.waterG} g`,
  } as Record<string, string | number | null | undefined>)[label] ?? '—'
  const biggest = getBiggestDifferences(a, b)
  const scoreA = getBrewScore(a)
  const scoreB = getBrewScore(b)
  const verdict = scoreA === undefined || scoreB === undefined ? '' : scoreA === scoreB ? 'You scored them the same.' : `You preferred cup ${scoreA > scoreB ? 'A' : 'B'}.`

  const rows = (keys: readonly TastingAttribute[]) => (
    <table className="tasting-table">
      <thead><tr><th scope="col">Intensity · Quality</th><th scope="col">A</th><th scope="col">B</th></tr></thead>
      {keys.map((key) => {
        const winner = getHigherCup(a.tasting?.[key]?.intensity, b.tasting?.[key]?.intensity)
        return (
          <tbody key={key}>
            <tr>
              <th scope="row">{TASTING_ATTRIBUTES.find((item) => item.key === key)?.label}{winner && <small>{winner === 'same' ? 'Same' : `Stronger in ${winner.toUpperCase()}`}</small>}</th>
              {cups.map(({ label, brew }) => <td key={label}>{brew.tasting?.[key]?.intensity ?? '—'} · {brew.tasting?.[key]?.quality ?? '—'}</td>)}
            </tr>
            {cups.map(({ label, brew }) => brew.tasting?.[key]?.note && <tr key={label}><td className="tasting-table-note" colSpan={3}>{label}: {brew.tasting[key].note}</td></tr>)}
          </tbody>
        )
      })}
    </table>
  )

  return (
    <div className="comparison-results">
      <div className="comparison-scores">
        {cups.map(({ label, brew }) => (
          <div key={label}>
            <span>{label} · {bean(brew)?.name ?? 'Unknown coffee'}</span>
            <strong>{getBrewScore(brew) ?? '—'}<small> / 10</small></strong>
          </div>
        ))}
      </div>
      {verdict && <p><strong>{verdict}</strong></p>}
      {cups.map(({ label, brew }) => brew.nextSteps && <p key={label}>Next time: {brew.nextSteps}</p>)}
      {(a.drawdownSeconds !== null || b.drawdownSeconds !== null) && <p>Drawdown: {formatDrawdown(a.drawdownSeconds) || '—'} → {formatDrawdown(b.drawdownSeconds) || '—'}</p>}
      {changed.length > 0 && (
        <section>
          <h3>What was different</h3>
          {changed.map((label) => <p key={label}>{label}: {settingValue(a, label)} → {settingValue(b, label)}</p>)}
        </section>
      )}
      <section>
        <h3>Biggest differences</h3>
        {biggest.length ? rows(biggest.slice(0, 3)) : <p>No differences recorded.</p>}
        <details>
          <summary>All attributes</summary>
          {rows(TASTING_ATTRIBUTES.map((item) => item.key))}
        </details>
      </section>
      <section>
        <h3>Flavours</h3>
        {cups.map(({ label, brew }) => (
          <div className="comparison-flavours" key={label}>
            <strong>{label}</strong>
            <p>You: {brew.notes.map(tastingNoteLabel).join(', ') || '—'}</p>
            {!dialIn && <p>Roaster: {bean(brew)?.notes.join(', ') || '—'}</p>}
            {brew.comments && <p>{brew.comments}</p>}
          </div>
        ))}
      </section>
    </div>
  )
}
