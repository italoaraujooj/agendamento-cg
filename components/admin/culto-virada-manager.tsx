"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import {
  Baby,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  User,
  Users,
  UtensilsCrossed,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { maskPhone } from "@/lib/masks"
import { ProgressBar } from "@/components/culto-virada/shared"

interface EventSettings {
  title: string
  date: string | null
  time: string | null
  location: string | null
  mapUrl: string | null
  deadline: string | null
  expectedPeople: number
}

interface Item {
  id: string
  category: string
  name: string
  detail: string | null
  slots: number | null
  position: number
  active: boolean
  taken: number
}

interface Registration {
  id: string
  access_token: string
  contact_name: string
  contact_phone: string
  adults: number
  teens: number
  children: number
  brings_nothing: boolean
  status: "confirmed" | "cancelled"
  created_at: string
  updated_at: string
  item_ids: string[]
}

interface AdminData {
  event: EventSettings
  categories: { key: string; label: string }[]
  items: Item[]
  registrations: Registration[]
}

interface ItemDraft {
  id?: string
  category: string
  name: string
  detail: string
  slots: string
}

const ymdBR = (ymd: string) => ymd.split("-").reverse().join("/")
const dateTimeBR = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const total = (r: Pick<Registration, "adults" | "teens" | "children">) => r.adults + r.teens + r.children

export function CultoViradaManager() {
  const [data, setData] = useState<AdminData | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [showCancelled, setShowCancelled] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState<Registration | null>(null)
  const [itemDraft, setItemDraft] = useState<ItemDraft | null>(null)
  const [savingItem, setSavingItem] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null)

  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await fetch("/api/culto-da-virada/admin", { cache: "no-store" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro ao carregar")
      setData(json)
      setLoadError(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao carregar"
      setLoadError(message)
      toast.error(message)
    } finally {
      setRefreshing(false)
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const itemsById = useMemo(() => new Map((data?.items ?? []).map((i) => [i.id, i])), [data])
  const confirmed = useMemo(() => (data?.registrations ?? []).filter((r) => r.status === "confirmed"), [data])

  const stats = useMemo(() => {
    const limited = (data?.items ?? []).filter((i) => i.active && i.slots !== null)
    return {
      families: confirmed.length,
      nothing: confirmed.filter((r) => r.brings_nothing).length,
      people: confirmed.reduce((s, r) => s + total(r), 0),
      adults: confirmed.reduce((s, r) => s + r.adults, 0),
      teens: confirmed.reduce((s, r) => s + r.teens, 0),
      children: confirmed.reduce((s, r) => s + r.children, 0),
      slots: limited.reduce((s, i) => s + i.slots!, 0),
      taken: limited.reduce((s, i) => s + Math.min(i.taken, i.slots!), 0),
    }
  }, [data, confirmed])

  /** Famílias confirmadas que levam cada item. */
  const familiesByItem = useMemo(() => {
    const map = new Map<string, Registration[]>()
    for (const r of confirmed) for (const id of r.item_ids) map.set(id, [...(map.get(id) ?? []), r])
    return map
  }, [confirmed])

  const filteredRegs = useMemo(() => {
    const q = search.toLowerCase().trim()
    return (data?.registrations ?? []).filter((r) => {
      if (!showCancelled && r.status === "cancelled") return false
      if (!q) return true
      const items = r.item_ids.map((id) => itemsById.get(id)?.name ?? "").join(" ")
      return `${r.contact_name} ${r.contact_phone} ${items}`.toLowerCase().includes(q)
    })
  }, [data, search, showCancelled, itemsById])

  const publicUrl = typeof window !== "undefined" ? `${window.location.origin}/culto-da-virada` : "/culto-da-virada"

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(msg)
    } catch {
      toast.error("Não foi possível copiar")
    }
  }

  const setRegStatus = async (r: Registration, action: "cancel" | "reopen") => {
    setBusy(r.id)
    try {
      const res = await fetch(`/api/culto-da-virada/admin/inscricoes/${r.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro")
      toast.success(action === "cancel" ? "Inscrição cancelada" : "Inscrição reaberta")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar a inscrição")
    } finally {
      setBusy(null)
    }
  }

  const saveItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!itemDraft) return
    const slots = itemDraft.slots.trim() === "" ? null : Number.parseInt(itemDraft.slots, 10)
    if (slots !== null && (Number.isNaN(slots) || slots < 1)) return toast.error("Vagas: deixe vazio (sem limite) ou use 1 ou mais")
    setSavingItem(true)
    try {
      const res = await fetch(itemDraft.id ? `/api/culto-da-virada/admin/itens/${itemDraft.id}` : "/api/culto-da-virada/admin/itens", {
        method: itemDraft.id ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ category: itemDraft.category, name: itemDraft.name, detail: itemDraft.detail, slots }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro ao salvar")
      toast.success(itemDraft.id ? "Item alterado" : "Item adicionado")
      setItemDraft(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar o item")
    } finally {
      setSavingItem(false)
    }
  }

  const toggleItem = async (item: Item, active: boolean) => {
    setBusy(item.id)
    try {
      const res = await fetch(`/api/culto-da-virada/admin/itens/${item.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active }),
      })
      if (!res.ok) throw new Error((await res.json()).error || "Erro")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar o item")
    } finally {
      setBusy(null)
    }
  }

  const deleteItem = async (item: Item) => {
    setBusy(item.id)
    try {
      const res = await fetch(`/api/culto-da-virada/admin/itens/${item.id}`, { method: "DELETE" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro")
      toast.success(json.deactivated ? "Item já escolhido por famílias: foi só desativado" : "Item apagado")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao apagar o item")
    } finally {
      setBusy(null)
    }
  }

  const stamp = () => new Date().toISOString().slice(0, 10)

  const exportCsv = () => {
    if (!data) return
    const header = ["Família", "Telefone", "Adultos", "Adolescentes", "Crianças", "Total", "Vai levar", "Inscrição"]
    const rows = confirmed.map((r) => [
      r.contact_name,
      maskPhone(r.contact_phone),
      r.adults,
      r.teens,
      r.children,
      total(r),
      r.brings_nothing ? "Sem item desta vez" : r.item_ids.map((id) => itemsById.get(id)?.name ?? "").join(" | "),
      dateTimeBR(r.created_at),
    ])
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const csv = [header, ...rows].map((line) => line.map(esc).join(";")).join("\r\n")
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `culto-da-virada-familias-${stamp()}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportPdf = () => {
    if (!data) return
    const doc = new jsPDF()
    const pageWidth = doc.internal.pageSize.getWidth()
    doc.setFontSize(16)
    doc.text(`${data.event.title} - Ceia`, pageWidth / 2, 18, { align: "center" })
    doc.setFontSize(10)
    doc.text(
      `${stats.families} famílias · ${stats.people} pessoas (${stats.adults} adultos, ${stats.teens} adolescentes, ${stats.children} crianças)`,
      pageWidth / 2,
      26,
      { align: "center" }
    )
    // 1. O que cada item vai ter, por categoria
    autoTable(doc, {
      startY: 32,
      head: [["Item", "Vagas", "Quem leva"]],
      body: data.categories.flatMap((c) => {
        const items = data.items.filter((i) => i.category === c.key && (i.active || i.taken > 0))
        if (!items.length) return []
        return [
          [{ content: c.label, colSpan: 3, styles: { fontStyle: "bold" as const, fillColor: [243, 244, 246] as [number, number, number] } }],
          ...items.map((i) => [
            i.detail ? `${i.name}\n${i.detail}` : i.name,
            i.slots === null ? `${i.taken}` : `${i.taken}/${i.slots}`,
            (familiesByItem.get(i.id) ?? []).map((r) => r.contact_name).join(", ") || "-",
          ]),
        ]
      }),
      styles: { fontSize: 8, valign: "top" },
      columnStyles: { 0: { cellWidth: 70 }, 1: { cellWidth: 16, halign: "center" } },
      headStyles: { fillColor: [59, 130, 246] },
    })
    // 2. Famílias
    doc.addPage()
    autoTable(doc, {
      startY: 18,
      head: [["Família", "Telefone", "Pessoas", "Vai levar"]],
      body: [...confirmed]
        .sort((a, b) => a.contact_name.localeCompare(b.contact_name, "pt-BR"))
        .map((r) => [
          r.contact_name,
          maskPhone(r.contact_phone),
          `${total(r)} (${r.adults}A ${r.teens}Ad ${r.children}C)`,
          r.brings_nothing ? "Sem item desta vez" : r.item_ids.map((id) => itemsById.get(id)?.name ?? "").join("\n"),
        ]),
      styles: { fontSize: 8, valign: "top" },
      headStyles: { fillColor: [59, 130, 246] },
    })
    doc.save(`culto-da-virada-ceia-${stamp()}.pdf`)
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="space-y-4 text-center">
          <p className="text-muted-foreground">{loadError ?? "Erro ao carregar"}</p>
          <Button variant="outline" onClick={load}>
            <RefreshCw className="h-4 w-4" /> Tentar de novo
          </Button>
        </CardContent>
      </Card>
    )
  }

  const expected = data.event.expectedPeople

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground">Famílias inscritas e o que cada uma leva para a ceia</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href="/culto-da-virada" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4" /> Página pública
            </a>
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy(publicUrl, "Link da página copiado")}>
            <Copy className="h-4 w-4" /> Copiar link
          </Button>
          <Button variant="outline" size="sm" onClick={exportPdf}>
            <FileText className="h-4 w-4" /> PDF
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button variant="ghost" size="icon" className="size-8 rounded-lg" onClick={load} disabled={refreshing} aria-label="Atualizar">
            <RefreshCw className={refreshing ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
          </Button>
        </div>
      </div>

      <EventForm event={data.event} onSaved={load} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon={Users}
          label="Famílias"
          value={stats.families}
          hint={stats.nothing > 0 ? `${plural(stats.families - stats.nothing, "leva", "levam")} itens · ${stats.nothing} sem item` : undefined}
        />
        <Card className="py-0">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <User className="h-3.5 w-3.5" /> Pessoas
            </div>
            <p className="text-2xl font-bold">
              {stats.people}
              {expected > 0 && <span className="text-sm font-normal text-muted-foreground"> de ~{expected}</span>}
            </p>
            {expected > 0 && <ProgressBar value={stats.people} max={expected} />}
          </CardContent>
        </Card>
        <Stat
          icon={Baby}
          label="Por idade"
          value={`${stats.adults} / ${stats.teens} / ${stats.children}`}
          hint="adultos / adolescentes / crianças"
        />
        <Card className="py-0">
          <CardContent className="space-y-2 p-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <UtensilsCrossed className="h-3.5 w-3.5" /> Escolhas
            </div>
            <p className="text-2xl font-bold">
              {stats.taken}
              <span className="text-sm font-normal text-muted-foreground"> de {stats.slots} vagas</span>
            </p>
            <ProgressBar value={stats.taken} max={stats.slots} />
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="items">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="items">Itens da ceia</TabsTrigger>
          <TabsTrigger value="families">Famílias ({stats.families})</TabsTrigger>
        </TabsList>

        <TabsContent value="items" className="mt-4 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Vagas: quantas famílias podem levar o item (1 = não repete; vazio = sem limite).
            </p>
            <Button
              size="sm"
              onClick={() => setItemDraft({ category: data.categories[0]?.key ?? "salgados", name: "", detail: "", slots: "1" })}
            >
              <Plus className="h-4 w-4" /> Adicionar item
            </Button>
          </div>

          {data.categories.map((c) => {
            const items = data.items.filter((i) => i.category === c.key)
            if (!items.length) return null
            const catTaken = items.reduce((s, i) => s + (i.active ? i.taken : 0), 0)
            return (
              <section key={c.key} className="space-y-2">
                <h3 className="flex items-center justify-between text-sm font-semibold uppercase tracking-wider text-primary">
                  {c.label}
                  <span className="text-xs font-normal normal-case tracking-normal text-muted-foreground">
                    {catTaken} {catTaken === 1 ? "escolha" : "escolhas"}
                  </span>
                </h3>
                {items.map((item) => {
                  const fams = familiesByItem.get(item.id) ?? []
                  const full = item.slots !== null && item.taken >= item.slots
                  return (
                    <Card key={item.id} className={item.active ? "py-0" : "py-0 opacity-60"}>
                      <CardContent className="space-y-2 p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-medium leading-snug">
                              {item.name}{" "}
                              {!item.active && (
                                <Badge variant="outline" className="ml-1 gap-1 align-middle">
                                  <EyeOff className="h-3 w-3" /> Oculto
                                </Badge>
                              )}
                            </div>
                            {item.detail && <p className="text-sm text-muted-foreground">{item.detail}</p>}
                          </div>
                          <div className="flex w-full items-center gap-2 sm:w-auto">
                            <Badge className="mr-auto sm:mr-0" variant={full ? "default" : "secondary"}>
                              {item.slots === null ? `${item.taken} · sem limite` : `${item.taken}/${item.slots}`}
                              {full && " · esgotado"}
                            </Badge>
                            <Switch
                              checked={item.active}
                              disabled={busy === item.id}
                              onCheckedChange={(v) => toggleItem(item, v)}
                              aria-label={item.active ? "Ocultar item da página" : "Mostrar item na página"}
                            />
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Editar item"
                              onClick={() =>
                                setItemDraft({
                                  id: item.id,
                                  category: item.category,
                                  name: item.name,
                                  detail: item.detail ?? "",
                                  slots: item.slots === null ? "" : String(item.slots),
                                })
                              }
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label="Apagar item" onClick={() => setConfirmDelete(item)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                        {fams.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {fams.map((r) => (
                              <span key={r.id} className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-xs">
                                {r.contact_name}
                              </span>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </section>
            )
          })}
        </TabsContent>

        <TabsContent value="families" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, telefone ou item"
                className="pl-9"
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={showCancelled} onCheckedChange={setShowCancelled} /> Mostrar canceladas
            </label>
          </div>

          {filteredRegs.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma inscrição encontrada.</p>
          )}

          {filteredRegs.map((r) => (
            <Card key={r.id} className={r.status === "cancelled" ? "py-0 opacity-60" : "py-0"}>
              <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">
                      {r.contact_name}{" "}
                      {r.status === "cancelled" && (
                        <Badge variant="destructive" className="ml-1 align-middle">
                          Cancelada
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      <a
                        href={`https://wa.me/55${r.contact_phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline-offset-4 hover:underline"
                      >
                        {maskPhone(r.contact_phone)}
                      </a>{" "}
                      · {total(r)} {total(r) === 1 ? "pessoa" : "pessoas"} ({plural(r.adults, "adulto", "adultos")},{" "}
                      {plural(r.teens, "adolescente", "adolescentes")}, {plural(r.children, "criança", "crianças")}) · {dateTimeBR(r.created_at)}
                    </p>
                  </div>
                  <div className="-ml-2.5 flex flex-wrap gap-1 sm:ml-0">
                    <Button variant="ghost" size="sm" asChild>
                      <a href={`/culto-da-virada/inscricao/${r.access_token}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-4 w-4" /> Abrir
                      </a>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        copy(`${window.location.origin}/culto-da-virada/inscricao/${r.access_token}`, "Link da inscrição copiado")
                      }
                    >
                      <Copy className="h-4 w-4" /> Link
                    </Button>
                    {r.status === "confirmed" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={busy === r.id}
                        onClick={() => setConfirmCancel(r)}
                      >
                        <XCircle className="h-4 w-4" /> Cancelar
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" disabled={busy === r.id} onClick={() => setRegStatus(r, "reopen")}>
                        <RotateCcw className="h-4 w-4" /> Reabrir
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {r.brings_nothing && (
                    <Badge variant="outline" className="border-dashed font-normal">
                      Sem item desta vez
                    </Badge>
                  )}
                  {r.item_ids.map((id) => (
                    <span key={id} className="rounded-full border border-primary/30 bg-primary/5 px-2.5 py-0.5 text-xs">
                      {itemsById.get(id)?.name ?? "Item removido"}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>

      <Dialog open={!!itemDraft} onOpenChange={(o) => !o && setItemDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{itemDraft?.id ? "Editar item" : "Novo item"}</DialogTitle>
            <DialogDescription>Aparece na lista da página pública para as famílias escolherem.</DialogDescription>
          </DialogHeader>
          {itemDraft && (
            <form onSubmit={saveItem} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="item-category">Categoria</Label>
                <Select value={itemDraft.category} onValueChange={(v) => setItemDraft({ ...itemDraft, category: v })}>
                  <SelectTrigger id="item-category" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {data.categories.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-name">Nome</Label>
                <Input
                  id="item-name"
                  value={itemDraft.name}
                  onChange={(e) => setItemDraft({ ...itemDraft, name: e.target.value })}
                  maxLength={160}
                  placeholder="Ex.: Salpicão"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-detail">Quantidade sugerida / observação</Label>
                <Input
                  id="item-detail"
                  value={itemDraft.detail}
                  onChange={(e) => setItemDraft({ ...itemDraft, detail: e.target.value })}
                  maxLength={200}
                  placeholder="Ex.: Uma travessa grande"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-slots">Vagas (famílias)</Label>
                <Input
                  id="item-slots"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={itemDraft.slots}
                  onChange={(e) => setItemDraft({ ...itemDraft, slots: e.target.value })}
                  placeholder="Vazio = sem limite"
                  className="max-w-40"
                />
                <p className="text-xs text-muted-foreground">
                  1 = só uma família leva. Reduzir as vagas não tira quem já escolheu.
                </p>
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button type="button" variant="outline" onClick={() => setItemDraft(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={savingItem}>
                  {savingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar “{confirmDelete?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDelete && confirmDelete.taken > 0
                ? "Algumas famílias já escolheram este item. Ele será só ocultado da página e continua na inscrição delas."
                : "O item sai da lista da página pública."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDelete) deleteItem(confirmDelete)
                setConfirmDelete(null)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {confirmDelete && confirmDelete.taken > 0 ? "Ocultar" : "Apagar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmCancel} onOpenChange={(o) => !o && setConfirmCancel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar a inscrição de {confirmCancel?.contact_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Os itens que a família ia levar ficam livres para outras famílias. Dá para reabrir depois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmCancel) setRegStatus(confirmCancel, "cancel")
                setConfirmCancel(null)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Cancelar inscrição
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function EventForm({ event, onSaved }: { event: EventSettings; onSaved: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    title: event.title,
    date: event.date ?? "",
    time: event.time ?? "",
    location: event.location ?? "",
    mapUrl: event.mapUrl ?? "",
    deadline: event.deadline ?? "",
    expectedPeople: String(event.expectedPeople),
  })
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch("/api/culto-da-virada/admin/evento", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          date: form.date || null,
          deadline: form.deadline || null,
          expectedPeople: Number.parseInt(form.expectedPeople, 10) || 0,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro ao salvar")
      toast.success("Dados do evento salvos")
      await onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar o evento")
    } finally {
      setSaving(false)
    }
  }

  const summary = [
    event.date && ymdBR(event.date),
    event.time,
    event.location,
    event.deadline && `inscrições até ${ymdBR(event.deadline)}`,
    `~${event.expectedPeople} pessoas`,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <Card>
      <CardHeader className="cursor-pointer select-none" onClick={() => setOpen((o) => !o)}>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <CalendarDays className="h-5 w-5 text-primary" /> Dados do evento
            </CardTitle>
            <CardDescription className="truncate">{summary}</CardDescription>
          </div>
          <Button variant="ghost" size="icon" aria-expanded={open} aria-label={open ? "Fechar dados do evento" : "Editar dados do evento"}>
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>
      </CardHeader>
      {open && (
        <CardContent>
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="vr-title">Nome do evento</Label>
              <Input id="vr-title" value={form.title} onChange={set("title")} maxLength={120} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-date">Data</Label>
              <Input id="vr-date" type="date" value={form.date} onChange={set("date")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-time">Horário</Label>
              <Input id="vr-time" value={form.time} onChange={set("time")} maxLength={40} placeholder="Ex.: 22h" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-location">Local</Label>
              <Input id="vr-location" value={form.location} onChange={set("location")} maxLength={160} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-deadline">Inscrições até (inclusive)</Label>
              <Input id="vr-deadline" type="date" value={form.deadline} onChange={set("deadline")} max={form.date || undefined} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-expected">Público estimado (pessoas)</Label>
              <Input id="vr-expected" type="number" min={0} inputMode="numeric" value={form.expectedPeople} onChange={set("expectedPeople")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vr-map">Link do local no Google Maps</Label>
              <Input id="vr-map" type="url" value={form.mapUrl} onChange={set("mapUrl")} placeholder="https://maps.app.goo.gl/..." />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Depois do prazo, a página para de aceitar inscrições e alterações. Deixe vazio para manter sempre aberta.
            </p>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar
              </Button>
            </div>
          </form>
        </CardContent>
      )}
    </Card>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string | number
  hint?: string
}) {
  return (
    <Card className="py-0">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
          {label}
        </div>
        <p className="mt-1 text-2xl font-bold">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  )
}
