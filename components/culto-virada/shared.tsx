"use client"

import { Check, Infinity as InfinityIcon, Loader2, Lock, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface PublicItem {
  id: string
  category: string
  name: string
  detail: string | null
  slots: number | null
  taken: number
  families: string[]
  /** Saiu da lista, mas a família já tinha escolhido: pode manter ou tirar. */
  retired?: boolean
}

export interface Category {
  key: string
  label: string
}

export const TOKEN_STORAGE_KEY = "culto-da-virada:token"

export const peopleLabel = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`

/** Texto curto das vagas de um item. `remaining` não conta a escolha da própria família. */
export function slotsLabel(slots: number | null, remaining: number, selected = false) {
  if (slots === null) return "Sem limite de famílias"
  if (slots === 1) return selected || remaining > 0 ? "Só 1 família" : "Já tem quem leve"
  const left = remaining - (selected ? 1 : 0)
  if (left <= 0) return `Todas as ${slots} vagas preenchidas`
  return `${left === 1 ? "Resta" : "Restam"} ${left} de ${slots} vagas`
}

/** Barra de progresso simples na cor do sistema. */
export function ProgressBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** "Etapa 2 de 4: Dados da família" com bolinhas. */
export function StepIndicator({ step, steps }: { step: number; steps: string[] }) {
  return (
    <div className="space-y-2 text-center">
      <div className="flex items-center justify-center gap-1.5" aria-hidden>
        {steps.map((_, i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 rounded-full transition-all",
              i === step ? "w-8 bg-primary" : i < step ? "w-4 bg-primary/50" : "w-4 bg-muted-foreground/25"
            )}
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Etapa {step + 1} de {steps.length}: {steps[step]}
      </p>
    </div>
  )
}

/** Campo numérico com botões de menos e mais (melhor no celular). */
export function CounterInput({
  id,
  label,
  hint,
  value,
  onChange,
  max,
}: {
  id: string
  label: string
  hint?: string
  value: number
  onChange: (v: number) => void
  max: number
}) {
  return (
    <div className="space-y-2">
      {/* Rótulo e dica na mesma linha: os botões ficam alinhados com ou sem dica */}
      <label htmlFor={id} className="flex h-4 items-center gap-1.5 whitespace-nowrap text-sm font-medium leading-none">
        {label}
        {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
      </label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Menos ${label.toLowerCase()}`}
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const n = Number.parseInt(e.target.value, 10)
            onChange(Number.isNaN(n) ? 0 : Math.min(max, Math.max(0, n)))
          }}
          className="h-10 w-full min-w-0 rounded-xl border border-input bg-card text-center text-base font-semibold outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Mais ${label.toLowerCase()}`}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}

/**
 * Card de um item da ceia: nome, quantidade sugerida, quem já vai levar e o
 * botão "Vou levar". `names` já vem com a família atual quando escolhido.
 */
export function ItemCard({
  item,
  names,
  remaining,
  selected,
  selfName,
  onToggle,
  disabled,
  busy,
}: {
  item: PublicItem
  names: string[]
  remaining: number
  selected: boolean
  selfName?: string
  onToggle?: () => void
  disabled?: boolean
  busy?: boolean
}) {
  const soldOut = !selected && item.slots !== null && remaining <= 0
  return (
    <div
      className={cn(
        "rounded-card border p-4 shadow-card transition-colors",
        selected ? "border-primary bg-primary/5 ring-1 ring-primary/30" : soldOut ? "bg-muted/60" : "bg-card"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className={cn("font-semibold leading-snug", soldOut && "text-muted-foreground")}>{item.name}</p>
          {item.detail && <p className="text-sm text-muted-foreground">{item.detail}</p>}
          <p className="flex items-center gap-1 pt-0.5 text-xs text-muted-foreground">
            {!item.retired && item.slots === null && <InfinityIcon className="h-3.5 w-3.5" />}
            {!item.retired && item.slots === 1 && <Lock className="h-3 w-3" />}
            {item.retired ? "Saiu da lista, mas você pode manter" : slotsLabel(item.slots, remaining, selected)}
          </p>
        </div>
        {onToggle && (
          <Button
            type="button"
            variant={selected ? "default" : soldOut ? "secondary" : "outline"}
            onClick={onToggle}
            disabled={soldOut || disabled || busy}
            className={"min-w-32"}
            aria-pressed={selected}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : selected ? (
              <Check className="h-4 w-4" />
            ) : null}
            {soldOut ? "Esgotado" : "Vou levar"}
          </Button>
        )}
      </div>
      {names.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Quem vai levar">
          {names.map((n, i) => {
            const isSelf = selected && selfName !== undefined && i === names.length - 1
            return (
              <li
                key={`${n}-${i}`}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  isSelf ? "border-primary bg-primary text-primary-foreground" : "bg-background text-foreground/80"
                )}
              >
                {isSelf ? `${n || "Você"} (você)` : n}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
