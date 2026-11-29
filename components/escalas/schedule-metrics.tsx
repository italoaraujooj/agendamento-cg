"use client"

import { useState } from "react"
import { format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { AlertTriangle, BarChart3, ChevronDown, ChevronRight, ChevronUp, Shuffle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { plural } from "@/lib/plural"
import { percent, type AreaMetrics, type AreaRisk, type ScheduleMetrics as Metrics } from "@/lib/escalas/metrics"

interface ScheduleMetricsProps {
  metrics: Metrics
  /** Abre o evento na visão "Por evento" */
  onSelectEvent: (eventId: string) => void
  /** Filtra os eventos em que a pessoa está disponível */
  onFilterServant: (servantId: string) => void
}

const RISK_STYLE: Record<AreaRisk, { bar: string; chip: string; label: string; title: string }> = {
  short: {
    bar: "bg-destructive",
    chip: "border-destructive/40 text-destructive",
    label: "Falta gente",
    title: "Há datas com menos pessoas disponíveis do que vagas",
  },
  tight: {
    bar: "bg-warning",
    chip: "border-warning/60 text-warning",
    label: "Sem folga",
    title: "Há datas com exatamente o número de pessoas necessário",
  },
  ok: { bar: "bg-primary", chip: "", label: "", title: "" },
}

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="presentation">
      <div className={cn("h-full rounded-full transition-[width]", className ?? "bg-primary")} style={{ width: `${value}%` }} />
    </div>
  )
}

function Stat({ label, part, total, hint }: { label: string; part: number; total: number; hint: string }) {
  const pct = percent(part, total)
  return (
    <div className="rounded-xl bg-muted/50 p-3 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-2xl font-bold tabular-nums">{pct}%</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {part}/{total} {hint}
        </p>
      </div>
      <Bar value={pct} className={pct === 100 ? "bg-success" : undefined} />
    </div>
  )
}

const dateLabel = (date: string, time: string) =>
  `${format(parseISO(date), "EEE dd/MM", { locale: ptBR })} ${time.slice(0, 5)}`

function AreaRow({ m, onSelectEvent }: { m: AreaMetrics; onSelectEvent: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const datesPct = percent(m.datesFilled, m.datesRequired)
  const peoplePct = percent(m.servantsUsed, m.servantsInArea)
  const risk = RISK_STYLE[m.risk]
  const done = m.slotsMissing === 0

  return (
    <div className="rounded-xl bg-muted/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={done}
        aria-expanded={done ? undefined : open}
        className="w-full p-3 text-left space-y-2 disabled:cursor-default"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {!done &&
            (open ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            ))}
          <span className="font-semibold">{m.name}</span>
          {m.risk !== "ok" && (
            <Badge variant="outline" className={cn("gap-1 text-xs", risk.chip)} title={risk.title}>
              <AlertTriangle className="h-3 w-3" />
              {risk.label}
            </Badge>
          )}
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">
            {done ? "Completa" : `faltam ${plural(m.slotsMissing, "vaga", "vagas")}`}
          </span>
        </div>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Datas preenchidas</span>
              <span className="tabular-nums">
                {m.datesFilled}/{m.datesRequired} · {datesPct}%
              </span>
            </div>
            <Bar value={datesPct} className={done ? "bg-success" : risk.bar} />
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Pessoas escaladas</span>
              <span className="tabular-nums">
                {m.servantsUsed}/{m.servantsInArea} · {peoplePct}%
              </span>
            </div>
            <Bar value={peoplePct} className="bg-primary/60" />
          </div>
        </div>
      </button>

      {open && !done && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-3">
          {m.openDates.map((d) => (
            <button
              key={d.event_id}
              type="button"
              onClick={() => onSelectEvent(d.event_id)}
              title={`${d.title} — ${plural(d.missing, "vaga", "vagas")}, ${plural(d.candidates, "pessoa disponível", "pessoas disponíveis")}`}
              className={cn(
                "rounded-lg border bg-card px-2 py-1 text-xs transition-colors hover:bg-muted",
                d.candidates < d.missing
                  ? "border-destructive/40"
                  : d.candidates === d.missing
                    ? "border-warning/60"
                    : ""
              )}
            >
              <span className="font-medium first-letter:uppercase">{dateLabel(d.event_date, d.event_time)}</span>
              <span className="ml-1.5 text-muted-foreground tabular-nums">
                −{d.missing} · {d.candidates} disp.
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Painel de métricas da montagem: progresso geral, preenchimento por função e
 * onde encaixar quem serve em mais de uma função.
 */
export function ScheduleMetrics({ metrics, onSelectEvent, onFilterServant }: ScheduleMetricsProps) {
  const [open, setOpen] = useState(false)
  const { overall, byArea, multiRole } = metrics
  // Áreas com mais risco primeiro; completas por último
  const areas = [...byArea].sort(
    (a, b) =>
      Number(a.slotsMissing === 0) - Number(b.slotsMissing === 0) ||
      ({ short: 0, tight: 1, ok: 2 })[a.risk] - ({ short: 0, tight: 1, ok: 2 })[b.risk] ||
      percent(a.datesFilled, a.datesRequired) - percent(b.datesFilled, b.datesRequired) ||
      a.name.localeCompare(b.name)
  )
  const missingTotal = overall.slotsTotal - overall.slotsFilled

  return (
    <Card>
      <CardHeader className="pb-3">
        <button type="button" className="flex items-center gap-2 text-left" onClick={() => setOpen((v) => !v)}>
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="text-base">Métricas da montagem</CardTitle>
          <Badge variant="outline" className="text-xs font-normal">
            {missingTotal === 0 ? "tudo preenchido" : `faltam ${plural(missingTotal, "vaga", "vagas")}`}
          </Badge>
          {open ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground lg:hidden" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground lg:hidden" />
          )}
        </button>
      </CardHeader>
      <CardContent className={cn("space-y-6", !open && "hidden lg:block")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Vagas preenchidas" part={overall.slotsFilled} total={overall.slotsTotal} hint="vagas" />
          <Stat label="Eventos completos" part={overall.eventsComplete} total={overall.eventsTotal} hint="eventos" />
          <Stat label="Pessoas escaladas" part={overall.servantsUsed} total={overall.servantsActive} hint="pessoas" />
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Por função</h3>
          <p className="text-xs text-muted-foreground">
            Clique numa função para ver as datas abertas e numa data para abrir o evento. “disp.” = quem ainda pode
            ser escalado (disponível, sem conflito e dentro do limite do mês).
          </p>
          <div className="grid gap-2 xl:grid-cols-2">
            {areas.map((m) => (
              <AreaRow key={m.area_id} m={m} onSelectEvent={onSelectEvent} />
            ))}
          </div>
        </section>

        {multiRole.length > 0 && (
          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Shuffle className="h-4 w-4 text-muted-foreground" />
              Multifunção: onde alocar
            </h3>
            <p className="text-xs text-muted-foreground">
              Quem serve em mais de uma função e ainda pode ser escalado, com as datas abertas em que está disponível.
              A função mais crítica aparece primeiro. Clique na pessoa para ver os dias dela.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {multiRole.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onFilterServant(s.id)}
                  className="rounded-xl bg-muted/50 p-3 text-left space-y-2 transition-colors hover:bg-muted"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{s.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {s.maxPerMonth != null
                        ? `${s.load}/${s.maxPerMonth} no mês`
                        : plural(s.load, "escala", "escalas")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {s.options.map((o) => (
                      <Badge
                        key={o.area_id}
                        variant="outline"
                        className={cn("text-xs font-normal", RISK_STYLE[o.risk].chip)}
                        title={RISK_STYLE[o.risk].title || undefined}
                      >
                        {o.name} · {plural(o.eventIds.length, "data", "datas")}
                      </Badge>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </CardContent>
    </Card>
  )
}
