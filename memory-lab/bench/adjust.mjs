// A pure postprocessing example. Authentication and source validation belong to the host.
// Input must contain the retained, authorized decisions for one color and one own turn.
export function compile(rows, stamp) {
  const actual = new Map()
  const expected = new Map()
  const seen = new Set()
  for (const r of rows) {
    if (r.stamp !== stamp) return null
    if (seen.has(r.ref)) throw new Error('Duplicated source')
    seen.add(r.ref)
    if (!r.prior.has(r.played)) throw new Error('Played move absent from legal policy')
    actual.set(r.played, (actual.get(r.played) ?? 0) + 1)
    let total = 0
    for (const [move, p] of r.prior) {
      if (!(Number.isFinite(p) && p >= 0)) throw new Error('Invalid probability')
      expected.set(move, (expected.get(move) ?? 0) + p)
      total += p
    }
    if (Math.abs(total - 1) > 1e-6) throw new Error('Invalid mass')
  }
  return { actual, expected, stamp, support: seen.size }
}

export function adjust(prior, history, stamp) {
  if (!history?.support || history.stamp !== stamp) return prior
  const out = new Map()
  let total = 0
  for (const [move, p] of prior) {
    const weighted = p * (1 + (history.actual.get(move) ?? 0)) / (1 + (history.expected.get(move) ?? 0))
    out.set(move, weighted)
    total += weighted
  }
  if (!(total > 0 && Number.isFinite(total))) throw new Error('Invalid forecast')
  for (const [move, weight] of out) out.set(move, weight / total)
  return out
}
