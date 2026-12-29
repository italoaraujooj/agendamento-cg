"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { AlertCircle, ArrowLeft, ArrowRight, HandHeart, Loader2, Search, Sparkles, UtensilsCrossed, Users } from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { maskPhone } from "@/lib/masks"
import { cn } from "@/lib/utils"
import { EventHeader, type EventInfo } from "@/components/confraternizacao/shared"
import {
  CounterInput,
  ItemCard,
  ProgressBar,
  StepIndicator,
  TOKEN_STORAGE_KEY,
  peopleLabel,
  type Category,
  type PublicItem,
} from "@/components/culto-virada/shared"

interface Summary {
  event: EventInfo & { expectedPeople: number }
  open: boolean
  categories: Category[]
  items: PublicItem[]
  totals: { families: number; people: number; slots: number; taken: number }
  max_choices: number
  max_per_group: number
}

interface Existing {
  contact_name: string
  contact_phone: string
  adults: number
  teens: number
  children: number
  brings_nothing: boolean
  status: "confirmed" | "cancelled"
  choices: { item_id: string; name: string; detail: string | null; category: string }[]
}

const STEPS = ["Apresentação", "Dados da família", "O que vou levar", "Confirmação"]
type Filter = "all" | "available" | "mine"

export default function CultoDaViradaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <CultoDaViradaPorLink />
    </Suspense>
  )
}

/** Recomeça do zero ao trocar entre inscrição nova e alteração (mesma rota). */
function CultoDaViradaPorLink() {
  const editToken = useSearchParams().get("editar")
  return <CultoDaVirada key={editToken ?? "nova"} editToken={editToken} />
}

function CultoDaVirada({ editToken }: { editToken: string | null }) {
  const router = useRouter()
  const stepsRef = useRef<HTMLDivElement>(null)

  const [summary, setSummary] = useState<Summary | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [savedToken, setSavedToken] = useState<string | null>(null)

  const [step, setStep] = useState(0)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [adults, setAdults] = useState(1)
  const [teens, setTeens] = useState(0)
  const [children, setChildren] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  // "Desta vez não consigo levar nada": confirma presença sem itens
  const [bringsNothing, setBringsNothing] = useState(false)
  // Na alteração: o que a família já tinha (já conta nas vagas ocupadas)
  const [original, setOriginal] = useState<{ name: string; ids: Set<string>; choices: Existing["choices"] } | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [search, setSearch] = useState("")
  const [website, setWebsite] = useState("") // honeypot
  const [submitting, setSubmitting] = useState(false)

  const loadSummary = async () => {
    const r = await fetch("/api/culto-da-virada/resumo", { cache: "no-store" })
    if (!r.ok) throw new Error()
    const fresh: Summary = await r.json()
    setSummary(fresh)
    return fresh
  }

  /** Inscrição como está no servidor agora (pelo link de alteração). */
  const fetchExisting = async () => {
    const r = await fetch(`/api/culto-da-virada/inscricoes/${editToken}`, { cache: "no-store" })
    const json = await r.json()
    if (!r.ok) throw new Error(json.error || "Inscrição não encontrada")
    const reg: Existing = json.registration
    if (reg.status !== "confirmed") throw new Error("Esta inscrição foi cancelada")
    return reg
  }

  /** Guarda o que a família já tem no servidor e devolve os ids. */
  const applyOriginal = (reg: Existing) => {
    const ids = new Set(reg.choices.map((c) => c.item_id))
    setOriginal({ name: reg.contact_name, ids, choices: reg.choices })
    return ids
  }

  useEffect(() => {
    setSavedToken(localStorage.getItem(TOKEN_STORAGE_KEY))
    const load = async () => {
      try {
        await loadSummary()
        if (editToken) {
          const reg = await fetchExisting()
          setName(reg.contact_name)
          setPhone(maskPhone(reg.contact_phone))
          setAdults(reg.adults)
          setTeens(reg.teens)
          setChildren(reg.children)
          setSelected([...applyOriginal(reg)])
          setBringsNothing(reg.brings_nothing)
          setStep(1)
        }
      } catch (err) {
        // TypeError = sem conexão: a mensagem do navegador vem em inglês
        const message = err instanceof Error && !(err instanceof TypeError) ? err.message : ""
        setLoadError(message || "Não foi possível carregar a página.")
      }
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editToken])

  const people = adults + teens + children
  const maxChoices = summary?.max_choices ?? 6
  const maxPerGroup = summary?.max_per_group ?? 50

  /** Itens da lista + os que a família já tinha e a organização ocultou depois. */
  const items = useMemo<PublicItem[]>(() => {
    if (!summary) return []
    const listed = new Set(summary.items.map((i) => i.id))
    const retired = (original?.choices ?? [])
      .filter((c) => !listed.has(c.item_id))
      .map((c) => ({ id: c.item_id, category: c.category, name: c.name, detail: c.detail, slots: null, taken: 0, families: [], retired: true }))
    return [...summary.items, ...retired]
  }, [summary, original])

  /** Vagas livres para esta família (desconta a própria escolha anterior). */
  const remainingOf = (item: PublicItem) => {
    if (item.slots === null) return Infinity
    return item.slots - item.taken + (original?.ids.has(item.id) ? 1 : 0)
  }

  /** Nomes exibidos: tira a própria escolha anterior e põe a atual no fim. */
  const namesOf = (item: PublicItem) => {
    const names = [...item.families]
    if (original?.ids.has(item.id)) {
      const i = names.lastIndexOf(original.name)
      if (i >= 0) names.splice(i, 1)
    }
    if (selected.includes(item.id)) names.push(name.trim())
    return names
  }

  const toggle = (id: string) => {
    if (selected.includes(id)) return setSelected(selected.filter((x) => x !== id))
    if (selected.length >= maxChoices) return toast.error(`Escolha no máximo ${maxChoices} itens`)
    // Escolher um item desfaz o "não consigo levar nada"
    setBringsNothing(false)
    setSelected([...selected, id])
  }

  const visibleByCategory = useMemo(() => {
    if (!summary) return []
    const q = search
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim()
    return summary.categories
      .map((c) => ({
        ...c,
        items: items.filter((i) => {
          if (i.category !== c.key) return false
          if (filter === "mine" && !selected.includes(i.id)) return false
          if (filter === "available" && !selected.includes(i.id) && remainingOf(i) <= 0) return false
          if (!q) return true
          const hay = `${i.name} ${i.detail ?? ""}`.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
          return hay.includes(q)
        }),
      }))
      .filter((c) => c.items.length > 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, items, filter, search, selected, original])

  const validateFamily = () => {
    if (name.trim().length < 3) return { field: "name", message: "Informe seu nome ou o nome da família" }
    if (phone.replace(/\D/g, "").length < 10) return { field: "phone", message: "Informe um telefone com DDD" }
    if (people < 1) return { field: "adults", message: "Informe quantas pessoas vão participar" }
    return null
  }

  const goTo = (next: number) => {
    if (next >= 2) {
      const err = validateFamily()
      if (err) {
        document.getElementById(err.field)?.focus()
        return toast.error(err.message)
      }
    }
    if (next >= 3 && selected.length === 0 && !bringsNothing)
      return toast.error("Escolha pelo menos um item ou marque que desta vez não consegue levar nada")
    showStep(next)
  }

  /** Troca a etapa e rola até o começo dela (no celular o cabeçalho ocupa meia tela). */
  const showStep = (next: number) => {
    setStep(next)
    requestAnimationFrame(() => stepsRef.current?.scrollIntoView({ block: "start" }))
  }

  const submit = async () => {
    const err = validateFamily()
    if (err) return toast.error(err.message)
    if (selected.length === 0 && !bringsNothing) return toast.error("Escolha pelo menos um item para levar")

    setSubmitting(true)
    try {
      const res = await fetch(editToken ? `/api/culto-da-virada/inscricoes/${editToken}` : "/api/culto-da-virada/inscricoes", {
        method: editToken ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contact_name: name.trim(),
          contact_phone: phone,
          adults,
          teens,
          children,
          item_ids: bringsNothing ? [] : selected,
          brings_nothing: bringsNothing,
          website,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 409) {
          // Alguém pegou a última vaga: atualiza a lista e volta para a escolha
          // e desmarca o que esgotou ou saiu da lista
          // A inscrição pode ter sido alterada em outro aparelho: relê o que já é dela
          const [fresh, current] = await Promise.all([
            loadSummary().catch(() => null),
            editToken ? fetchExisting().catch(() => null) : null,
          ])
          const owned = current ? applyOriginal(current) : original?.ids
          if (fresh) {
            const free = new Set(fresh.items.filter((i) => i.slots === null || i.taken < i.slots).map((i) => i.id))
            setSelected((s) => s.filter((id) => free.has(id) || owned?.has(id)))
          }
          showStep(2)
        }
        throw new Error(data.error || "Erro ao enviar inscrição")
      }
      const token = editToken ?? data.access_token
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
      router.push(`/culto-da-virada/inscricao/${token}${editToken ? "?alterada=1" : ""}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao enviar inscrição")
      setSubmitting(false)
    }
  }

  if (loadError) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto mb-4 h-12 w-12 text-destructive" />
        <p className="mb-6 text-muted-foreground">{loadError}</p>
        {editToken ? (
          <Button variant="outline" asChild>
            <Link href="/culto-da-virada">Ir para a inscrição</Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={() => window.location.reload()}>
            Tentar de novo
          </Button>
        )}
      </div>
    )
  }

  if (!summary) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const header = <EventHeader event={summary.event} icon={Sparkles} subtitle="Uma noite de gratidão, comunhão e esperança" />

  if (!summary.open) {
    return (
      <div className="container mx-auto max-w-xl space-y-6 px-4 py-10">
        {header}
        <Card>
          <CardContent className="text-center text-muted-foreground">
            As inscrições estão encerradas. Se você já se inscreveu, use o link que recebeu ao concluir a inscrição.
          </CardContent>
        </Card>
      </div>
    )
  }

  const selectedItems = items.filter((i) => selected.includes(i.id))
  const progressTaken = summary.totals.taken - (original ? [...original.ids].filter((id) => summary.items.some((i) => i.id === id && i.slots !== null)).length : 0) + selectedItems.filter((i) => i.slots !== null).length

  return (
    <div className="container mx-auto max-w-2xl space-y-6 px-4 py-6 md:py-10">
      {header}
      <div ref={stepsRef} className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))] lg:scroll-mt-6">
        <StepIndicator step={step} steps={STEPS} />
      </div>

      {/* Honeypot: escondido de pessoas, preenchido por robôs */}
      <input
        type="text"
        name="website"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
      />

      {step === 0 && (
        <Card>
          <CardContent className="space-y-4 text-[15px] leading-relaxed">
            {savedToken && !editToken && (
              <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
                Você já fez uma inscrição neste aparelho.{" "}
                <Link
                  href={`/culto-da-virada/inscricao/${savedToken}`}
                  className="font-medium text-primary underline underline-offset-4"
                >
                  Ver ou alterar minha inscrição
                </Link>
              </div>
            )}
            <p className="text-center italic text-muted-foreground">“Até aqui nos ajudou o Senhor.” 1 Samuel 7:12</p>
            <p>Queridas famílias,</p>
            <p>
              Estamos preparando uma noite especial de celebração, gratidão ao Senhor e comunhão entre irmãos! Depois do
              Culto da Virada, vamos compartilhar uma ceia montada com a colaboração de todos.
            </p>
            <p>
              Não há valor de inscrição: cada família leva algo para a mesa. Para organizar esse momento com carinho e
              excelência, pedimos que confirmem a presença e escolham o que vão levar.
            </p>
            <div className="rounded-xl border bg-muted/40 p-4">
              <p className="font-medium">Como funciona:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                <li>cada família escolhe pelo menos um prato da lista (salgado ou sobremesa);</li>
                <li>cada item tem um número limitado de famílias, para a mesa ficar variada: quando esgota, escolha outro;</li>
                <li>arroz, farofa, refrigerantes e descartáveis ficam por conta da organização.</li>
              </ul>
            </div>
            <p>Pedimos apenas um preenchimento por família, contando também seus convidados.</p>
            <p className="font-medium">Que possamos começar 2027 juntos, celebrando a fidelidade do nosso Deus!</p>

            <div className="flex justify-end pt-2">
              <Button size="lg" onClick={() => goTo(1)}>
                Continuar <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" /> Dados da família
            </CardTitle>
            {editToken && <CardDescription>Você está alterando uma inscrição já feita.</CardDescription>}
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault()
                goTo(2)
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="name">Seu nome ou da família</Label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Família Silva"
                    autoComplete="name"
                    maxLength={80}
                  />
                  <p className="text-xs text-muted-foreground">Aparece na lista de quem vai levar cada item.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="phone">Telefone (WhatsApp)</Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(maskPhone(e.target.value))}
                    placeholder="(83) 99999-9999"
                    autoComplete="tel"
                  />
                  <p className="text-xs text-muted-foreground">Só a organização vê.</p>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-medium">Quantos vão participar, contando você e seus convidados?</p>
                <div className="grid gap-4 sm:grid-cols-3">
                  <CounterInput id="adults" label="Adultos" value={adults} onChange={setAdults} max={maxPerGroup} />
                  <CounterInput id="teens" label="Adolescentes" hint="12 a 17 anos" value={teens} onChange={setTeens} max={maxPerGroup} />
                  <CounterInput id="children" label="Crianças" hint="0 a 11 anos" value={children} onChange={setChildren} max={maxPerGroup} />
                </div>
                <p className="text-sm text-muted-foreground">Total: {peopleLabel(people)}</p>
              </div>

              <div className="flex justify-between gap-3 pt-2">
                <Button type="button" variant="outline" onClick={() => (editToken ? router.push(`/culto-da-virada/inscricao/${editToken}`) : goTo(0))}>
                  <ArrowLeft className="h-4 w-4" /> Voltar
                </Button>
                <Button type="submit">
                  Continuar <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UtensilsCrossed className="h-5 w-5 text-primary" /> O que vou levar
              </CardTitle>
              <CardDescription>
                Cada família pode levar um ou mais itens, de acordo com suas possibilidades e com o tamanho do grupo.
                Toque em “Vou levar” para escolher.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between gap-3 text-sm">
                <span>
                  {progressTaken} de {summary.totals.slots} escolhas
                </span>
                <span className="text-muted-foreground">
                  {Math.max(0, summary.totals.slots - progressTaken)} vagas livres
                </span>
              </div>
              <ProgressBar value={progressTaken} max={summary.totals.slots} />
            </CardContent>
          </Card>

          <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 space-y-2 bg-background/95 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:top-0">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="Filtrar itens">
              {(
                [
                  ["all", "Todos"],
                  ["available", "Disponíveis"],
                  ["mine", `Escolhidos${selected.length ? ` (${selected.length})` : ""}`],
                ] as [Filter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "whitespace-nowrap rounded-lg px-1 py-2 text-[13px] sm:text-sm font-medium transition-colors",
                    filter === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar item" aria-label="Buscar item" className="pl-9" />
            </div>
          </div>

          {visibleByCategory.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {filter === "mine" ? "Você ainda não escolheu nenhum item." : "Nenhum item encontrado."}
            </p>
          )}

          {visibleByCategory.map((c) => (
            <section key={c.key} className="space-y-3">
              <h2 className="pt-2 text-sm font-semibold uppercase tracking-wider text-primary">{c.label}</h2>
              {c.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  names={namesOf(item)}
                  remaining={remainingOf(item)}
                  selected={selected.includes(item.id)}
                  selfName={name.trim()}
                  onToggle={() => toggle(item.id)}
                />
              ))}
            </section>
          ))}

          <label
            htmlFor="brings-nothing"
            className="flex cursor-pointer items-start gap-3 rounded-card border border-dashed border-input bg-card p-4 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
          >
            <Checkbox
              id="brings-nothing"
              checked={bringsNothing}
              onCheckedChange={(v) => {
                const on = v === true
                if (on && selected.length > 0) toast("Os itens que você tinha escolhido foram desmarcados")
                if (on) setSelected([])
                setBringsNothing(on)
              }}
              className="mt-0.5 size-5 rounded-[6px]"
            />
            <span className="space-y-1">
              <span className="block font-medium">Desta vez não consigo levar nada</span>
              <span className="block text-sm text-muted-foreground">
                Sem problema! Confirme sua presença do mesmo jeito: queremos muito você com a gente. Isso fica só
                entre você e a organização.
              </span>
            </span>
          </label>

          <div className="sticky bottom-[var(--bottom-nav-h)] z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" onClick={() => goTo(1)}>
                <ArrowLeft className="h-4 w-4" /> Voltar
              </Button>
              <span className="min-w-0 text-center text-xs text-muted-foreground sm:text-sm">
                {bringsNothing
                  ? "Sem item desta vez"
                  : `${selected.length} ${selected.length === 1 ? "item" : "itens"}`}
                {!bringsNothing && (
                  <span className="hidden min-[360px]:inline">{selected.length === 1 ? " escolhido" : " escolhidos"}</span>
                )}
              </span>
              <Button onClick={() => goTo(3)}>
                Continuar <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Confira antes de enviar</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-muted-foreground">Nome / família</p>
                <p className="font-medium">{name.trim()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Telefone</p>
                <p className="font-medium">{phone}</p>
              </div>
            </div>
            <div>
              <p className="text-muted-foreground">Participantes</p>
              <p className="font-medium">
                {peopleLabel(people)}: {adults} {adults === 1 ? "adulto" : "adultos"}, {teens}{" "}
                {teens === 1 ? "adolescente" : "adolescentes"} e {children} {children === 1 ? "criança" : "crianças"}
              </p>
            </div>
            <div>
              <p className="mb-2 text-muted-foreground">Vou levar</p>
              {bringsNothing && (
                <div className="flex gap-3 rounded-xl bg-primary/5 p-3">
                  <HandHeart className="h-5 w-5 shrink-0 text-primary" />
                  <p>Desta vez não consigo levar nada. Tudo bem: o importante é você estar com a gente!</p>
                </div>
              )}
              <ul className="space-y-2">
                {selectedItems.map((i) => (
                  <li key={i.id} className="rounded-xl border bg-primary/5 px-3 py-2">
                    <p className="font-medium">{i.name}</p>
                    {i.detail && <p className="text-xs text-muted-foreground">{i.detail}</p>}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-between">
              <Button variant="outline" onClick={() => goTo(2)} disabled={submitting}>
                <ArrowLeft className="h-4 w-4" /> Voltar
              </Button>
              <Button onClick={submit} disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {editToken ? "Salvar alterações" : "Confirmar inscrição"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
