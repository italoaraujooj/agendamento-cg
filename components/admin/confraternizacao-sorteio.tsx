"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Gift, Loader2, PartyPopper, RotateCcw, Shuffle, Trophy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { maskPhone } from "@/lib/masks"

/** Faixas etárias (ECA e Estatuto da Pessoa Idosa). */
const GROUPS = [
  { key: "criancas", label: "Crianças", range: "até 11 anos", test: (age: number) => age <= 11 },
  { key: "adolescentes", label: "Adolescentes", range: "12 a 17", test: (age: number) => age >= 12 && age <= 17 },
  { key: "adultos", label: "Adultos", range: "18 a 59", test: (age: number) => age >= 18 && age <= 59 },
  { key: "idosos", label: "Idosos", range: "60 ou mais", test: (age: number) => age >= 60 },
] as const

type GroupKey = (typeof GROUPS)[number]["key"]

export interface RaffleRegistration {
  id: string
  contact_name: string
  contact_phone: string
  status: string
  confra_participants: { name: string; age: number; phone: string | null }[]
}

interface Candidate {
  key: string
  name: string
  age: number
  group: GroupKey
  phone: string
  contactName: string
}

interface Winner extends Candidate {
  at: string
  groups: GroupKey[]
}

const HISTORY_KEY = "confra-sorteio-historico"
const groupOf = (age: number) => GROUPS.find((g) => g.test(age))!.key
const groupLabel = (key: GroupKey) => GROUPS.find((g) => g.key === key)!.label

/** Inteiro uniforme em [0, n) com crypto, sem viés de módulo. */
function randomInt(n: number) {
  const limit = Math.floor(0x100000000 / n) * n
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % n
}

function drawMany<T>(pool: T[], count: number): T[] {
  const copy = [...pool]
  const out: T[] = []
  while (out.length < count && copy.length > 0) out.push(copy.splice(randomInt(copy.length), 1)[0])
  return out
}

export function ConfraternizacaoSorteio({
  open,
  onOpenChange,
  registrations,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  registrations: RaffleRegistration[]
}) {
  const [selected, setSelected] = useState<Set<GroupKey>>(new Set(GROUPS.map((g) => g.key)))
  const [count, setCount] = useState("1")
  const [noRepeat, setNoRepeat] = useState(true)
  const [history, setHistory] = useState<Winner[]>([])
  const [rolling, setRolling] = useState<string | null>(null)
  const [result, setResult] = useState<Winner[] | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"))
    } catch {
      setHistory([])
    }
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [])

  const saveHistory = (next: Winner[]) => {
    setHistory(next)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  }

  // Só participantes de inscrições confirmadas (pagas ou custeadas)
  const candidates = useMemo<Candidate[]>(
    () =>
      registrations
        .filter((r) => r.status === "paid" || r.status === "sponsored")
        .flatMap((r) =>
          r.confra_participants.map((p, i) => ({
            key: `${r.id}:${i}`,
            name: p.name,
            age: p.age,
            group: groupOf(p.age),
            phone: p.phone ?? r.contact_phone,
            contactName: r.contact_name,
          }))
        ),
    [registrations]
  )

  const drawnKeys = useMemo(() => new Set(history.map((w) => w.key)), [history])
  const countByGroup = (key: GroupKey) =>
    candidates.filter((c) => c.group === key && !(noRepeat && drawnKeys.has(c.key))).length
  const pool = candidates.filter((c) => selected.has(c.group) && !(noRepeat && drawnKeys.has(c.key)))
  const wanted = Math.max(1, Math.min(Number(count) || 1, pool.length || 1))

  const toggle = (key: GroupKey) =>
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const allSelected = selected.size === GROUPS.length

  const draw = () => {
    if (pool.length === 0 || rolling) return
    setResult(null)
    // Suspense: nomes passando antes do resultado
    timer.current = setInterval(() => setRolling(pool[randomInt(pool.length)].name), 70)
    setTimeout(() => {
      if (timer.current) clearInterval(timer.current)
      const at = new Date().toISOString()
      const groups = [...selected]
      const winners = drawMany(pool, wanted).map((c) => ({ ...c, at, groups }))
      setRolling(null)
      setResult(winners)
      saveHistory([...winners, ...history])
    }, 2200)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Gift className="h-5 w-5 text-primary" /> Sorteio
          </DialogTitle>
          <DialogDescription>
            Entre os participantes de inscrições confirmadas (pagas ou custeadas). Escolha o público.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Público</Label>
              <button
                type="button"
                className="text-xs text-primary underline-offset-4 hover:underline"
                onClick={() => setSelected(allSelected ? new Set() : new Set(GROUPS.map((g) => g.key)))}
              >
                {allSelected ? "Limpar" : "Todos"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {GROUPS.map((g) => {
                const on = selected.has(g.key)
                return (
                  <button
                    key={g.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(g.key)}
                    className={`rounded-lg border p-3 text-left transition-colors ${
                      on ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted/50"
                    }`}
                  >
                    <p className="text-sm font-medium">{g.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.range} · {countByGroup(g.key)} {countByGroup(g.key) === 1 ? "pessoa" : "pessoas"}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="raffle-count">Quantos sortear</Label>
              <Input
                id="raffle-count"
                type="number"
                min={1}
                max={Math.max(1, pool.length)}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-24"
              />
            </div>
            <div className="flex items-center gap-2 pb-2">
              <Switch id="raffle-norepeat" checked={noRepeat} onCheckedChange={setNoRepeat} />
              <Label htmlFor="raffle-norepeat" className="font-normal">
                Não repetir quem já foi sorteado
              </Label>
            </div>
          </div>

          <Button size="lg" className="w-full" onClick={draw} disabled={pool.length === 0 || !!rolling}>
            {rolling ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Shuffle className="mr-2 h-4 w-4" />}
            {pool.length === 0
              ? "Ninguém para sortear neste público"
              : `Sortear ${wanted} entre ${pool.length} ${pool.length === 1 ? "pessoa" : "pessoas"}`}
          </Button>

          {(rolling || result) && (
            <div className="rounded-xl border bg-muted/30 p-5 text-center">
              {rolling ? (
                <p className="text-2xl font-bold tracking-tight text-muted-foreground">{rolling}</p>
              ) : (
                <div className="space-y-3">
                  <PartyPopper className="mx-auto h-8 w-8 text-primary" />
                  {result!.map((w) => (
                    <div key={w.key}>
                      <p className="text-2xl font-bold tracking-tight">{w.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {groupLabel(w.group)} · {w.age} anos
                        {w.contactName !== w.name && ` · inscrito por ${w.contactName}`}
                        {w.phone && ` · ${maskPhone(w.phone)}`}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {history.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <Trophy className="h-4 w-4 text-primary" /> Já sorteados ({history.length})
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    if (confirm("Apagar a lista de sorteados? Todos voltam a concorrer.")) saveHistory([])
                  }}
                >
                  <RotateCcw className="mr-1 h-3.5 w-3.5" /> Zerar
                </Button>
              </div>
              <ol className="space-y-1 text-sm">
                {history.map((w, i) => (
                  <li key={`${w.key}-${w.at}`} className="flex justify-between gap-2">
                    <span>
                      {history.length - i}. {w.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {groupLabel(w.group)} ·{" "}
                      {new Date(w.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
