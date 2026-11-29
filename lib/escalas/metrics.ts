import { areaNeed, countByEventArea, isFilling, requiredAreas } from "@/lib/escalas/staffing"
import {
  isEligible,
  type SuggestArea,
  type SuggestAssignment,
  type SuggestEvent,
  type SuggestServant,
} from "@/lib/escalas/suggest"

/**
 * Métricas da montagem da escala (sem efeitos colaterais), calculadas com os
 * mesmos dados e regras da tela: vaga preenchida = mínimo da área atingido,
 * recusa não conta, candidato = mesma elegibilidade da sugestão automática.
 */

export interface OpenDate {
  event_id: string
  event_date: string
  event_time: string
  title: string
  /** Vagas que faltam nesta área neste evento */
  missing: number
  /** Pessoas da área que ainda podem ser escaladas neste evento */
  candidates: number
}

export type AreaRisk = "ok" | "tight" | "short"

export interface AreaMetrics {
  area_id: string
  name: string
  datesRequired: number
  datesFilled: number
  slotsTotal: number
  slotsFilled: number
  slotsMissing: number
  /** Pessoas ativas da área */
  servantsInArea: number
  /** Pessoas da área já escaladas nela (distintas) */
  servantsUsed: number
  /** Datas ainda abertas, em ordem cronológica */
  openDates: OpenDate[]
  /** Candidatos somados nas datas abertas ÷ vagas faltando (null = nada faltando) */
  coverage: number | null
  /**
   * short = alguma data aberta tem menos candidatos que vagas (não fecha);
   * tight = alguma tem exatamente o necessário (sem folga); ok = folga em todas
   */
  risk: AreaRisk
}

export interface MultiRoleOption {
  area_id: string
  name: string
  risk: AreaRisk
  /** Datas abertas da área em que a pessoa pode ser escalada */
  eventIds: string[]
}

export interface MultiRoleServant {
  id: string
  name: string
  load: number
  maxPerMonth: number | null
  /** Áreas com datas abertas para a pessoa, da mais crítica para a menos */
  options: MultiRoleOption[]
}

export interface ScheduleMetrics {
  overall: {
    slotsTotal: number
    slotsFilled: number
    eventsTotal: number
    eventsComplete: number
    servantsActive: number
    servantsUsed: number
  }
  byArea: AreaMetrics[]
  multiRole: MultiRoleServant[]
}

const RISK_ORDER: Record<AreaRisk, number> = { short: 0, tight: 1, ok: 2 }

export const percent = (part: number, total: number) =>
  total > 0 ? Math.round((Math.min(part, total) / total) * 100) : 100

export function buildScheduleMetrics(input: {
  events: SuggestEvent[]
  areas: SuggestArea[]
  servants: SuggestServant[]
  assignments: SuggestAssignment[]
  unavailable: Set<string>
  conflicts: Set<string>
}): ScheduleMetrics {
  const { events, areas, servants, assignments, unavailable, conflicts } = input

  const counts = countByEventArea(assignments)
  const inEvent = new Set<string>()
  const load = new Map<string, number>()
  const usedInArea = new Map<string, Set<string>>()
  for (const a of assignments) {
    inEvent.add(`${a.servant_id}-${a.schedule_event_id}`)
    if (!isFilling(a)) continue
    load.set(a.servant_id, (load.get(a.servant_id) ?? 0) + 1)
    usedInArea.set(a.area_id, (usedInArea.get(a.area_id) ?? new Set()).add(a.servant_id))
  }
  const ctx = { inEvent, unavailable, conflicts, load }

  const active = servants.filter((s) => s.is_active)
  const areaIdsOf = (s: SuggestServant) => new Set([s.area_id, ...(s.servant_areas ?? []).map((sa) => sa.area_id)])
  const members = new Map<string, SuggestServant[]>()
  for (const s of active) {
    for (const id of areaIdsOf(s)) members.set(id, [...(members.get(id) ?? []), s])
  }

  const ordered = [...events].sort((a, b) =>
    `${a.event_date}${a.event_time}`.localeCompare(`${b.event_date}${b.event_time}`)
  )
  // Áreas exigidas por evento (calculado uma vez)
  const required = new Map(ordered.map((ev) => [ev.id, new Set(requiredAreas(ev, areas).map((a) => a.id))]))

  // Quem pode cobrir cada data aberta: `${area_id}-${event_id}` → ids
  const candidatesOf = new Map<string, string[]>()
  const incompleteEvents = new Set<string>()

  const byArea: AreaMetrics[] = areas.map((area) => {
    const need = areaNeed(area)
    const pool = members.get(area.id) ?? []
    let datesRequired = 0
    let datesFilled = 0
    let slotsFilled = 0
    let candidateSum = 0
    const openDates: OpenDate[] = []

    for (const ev of ordered) {
      if (!required.get(ev.id)!.has(area.id)) continue
      datesRequired++
      const have = counts.get(`${ev.id}-${area.id}`) ?? 0
      slotsFilled += Math.min(have, need)
      if (have >= need) {
        datesFilled++
        continue
      }
      incompleteEvents.add(ev.id)
      const ids = pool.filter((s) => isEligible(s, ev.id, ctx)).map((s) => s.id)
      candidatesOf.set(`${area.id}-${ev.id}`, ids)
      candidateSum += ids.length
      openDates.push({
        event_id: ev.id,
        event_date: ev.event_date,
        event_time: ev.event_time,
        title: ev.title,
        missing: need - have,
        candidates: ids.length,
      })
    }

    const slotsTotal = datesRequired * need
    const slotsMissing = slotsTotal - slotsFilled
    const risk: AreaRisk = openDates.some((d) => d.candidates < d.missing)
      ? "short"
      : openDates.some((d) => d.candidates === d.missing)
        ? "tight"
        : "ok"
    const memberIds = new Set(pool.map((s) => s.id))

    return {
      area_id: area.id,
      name: area.name,
      datesRequired,
      datesFilled,
      slotsTotal,
      slotsFilled,
      slotsMissing,
      servantsInArea: pool.length,
      servantsUsed: [...(usedInArea.get(area.id) ?? [])].filter((id) => memberIds.has(id)).length,
      openDates,
      coverage: slotsMissing > 0 ? candidateSum / slotsMissing : null,
      risk,
    }
  })

  const areaMetricsById = new Map(byArea.map((m) => [m.area_id, m]))
  const severity = (m: AreaMetrics) => [RISK_ORDER[m.risk], m.coverage ?? Infinity] as const

  const multiRole: MultiRoleServant[] = active
    .map((s) => {
      const ids = [...areaIdsOf(s)].filter((id) => areaMetricsById.has(id))
      if (ids.length < 2) return null
      if (s.max_per_month != null && (load.get(s.id) ?? 0) >= s.max_per_month) return null
      const options = ids
        .map((id) => {
          const m = areaMetricsById.get(id)!
          const eventIds = m.openDates
            .filter((d) => candidatesOf.get(`${id}-${d.event_id}`)?.includes(s.id))
            .map((d) => d.event_id)
          return { area_id: id, name: m.name, risk: m.risk, eventIds, m }
        })
        .filter((o) => o.eventIds.length > 0)
        .sort((a, b) => {
          const [ra, ca] = severity(a.m)
          const [rb, cb] = severity(b.m)
          return ra - rb || ca - cb || a.name.localeCompare(b.name)
        })
        .map(({ m: _m, ...o }) => o)
      if (options.length === 0) return null
      return {
        id: s.id,
        name: s.name,
        load: load.get(s.id) ?? 0,
        maxPerMonth: s.max_per_month ?? null,
        options,
        _best: severity(areaMetricsById.get(options[0].area_id)!),
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    // Quem pode ajudar a área mais crítica primeiro; depois, quem serviu menos
    .sort((a, b) => a._best[0] - b._best[0] || a._best[1] - b._best[1] || a.load - b.load || a.name.localeCompare(b.name))
    .map(({ _best, ...s }) => s)

  const totalUsed = new Set(
    assignments.filter(isFilling).map((a) => a.servant_id).filter((id) => active.some((s) => s.id === id))
  )

  return {
    overall: {
      slotsTotal: byArea.reduce((n, m) => n + m.slotsTotal, 0),
      slotsFilled: byArea.reduce((n, m) => n + m.slotsFilled, 0),
      eventsTotal: events.length,
      eventsComplete: events.length - incompleteEvents.size,
      servantsActive: active.length,
      servantsUsed: totalUsed.size,
    },
    byArea,
    multiRole,
  }
}
