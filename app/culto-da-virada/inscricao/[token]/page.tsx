"use client"

import { useCallback, useEffect, useState } from "react"
import { useParams, useSearchParams } from "next/navigation"
import Link from "next/link"
import { AlertCircle, CheckCircle2, Copy, HandHeart, Loader2, Pencil, Sparkles, XCircle } from "lucide-react"
import { toast } from "sonner"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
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
import { EventHeader, type EventInfo } from "@/components/confraternizacao/shared"
import { TOKEN_STORAGE_KEY, peopleLabel } from "@/components/culto-virada/shared"
import { maskPhone } from "@/lib/masks"

interface RegistrationData {
  event: EventInfo
  open: boolean
  registration: {
    contact_name: string
    contact_phone: string
    adults: number
    teens: number
    children: number
    brings_nothing: boolean
    status: "confirmed" | "cancelled"
    choices: { item_id: string; name: string; detail: string | null }[]
  }
}

export default function ViradaInscricaoPage() {
  const { token } = useParams<{ token: string }>()
  const changed = useSearchParams().get("alterada") === "1"
  const [data, setData] = useState<RegistrationData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/culto-da-virada/inscricoes/${token}`, { cache: "no-store" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro ao carregar inscrição")
      setData(json)
      setError(null)
      if (json.registration.status === "confirmed") localStorage.setItem(TOKEN_STORAGE_KEY, token)
      else if (localStorage.getItem(TOKEN_STORAGE_KEY) === token) localStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar inscrição")
    }
  }, [token])

  useEffect(() => {
    load()
  }, [load])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split("?")[0])
      toast.success("Link copiado")
    } catch {
      toast.error("Não foi possível copiar o link")
    }
  }

  const cancel = async () => {
    setCancelling(true)
    try {
      const res = await fetch(`/api/culto-da-virada/inscricoes/${token}`, { method: "DELETE" })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || "Erro ao cancelar")
      if (localStorage.getItem(TOKEN_STORAGE_KEY) === token) localStorage.removeItem(TOKEN_STORAGE_KEY)
      toast.success("Inscrição cancelada")
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao cancelar")
    } finally {
      setCancelling(false)
      setConfirmCancel(false)
    }
  }

  if (error && !data) {
    return (
      <div className="container mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto mb-4 h-12 w-12 text-destructive" />
        <p className="mb-6 text-muted-foreground">{error}</p>
        <Button variant="outline" asChild>
          <Link href="/culto-da-virada">Ir para a inscrição</Link>
        </Button>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const { registration: reg, event, open } = data
  const confirmed = reg.status === "confirmed"
  const people = reg.adults + reg.teens + reg.children

  return (
    <div className="container mx-auto max-w-xl space-y-6 px-4 py-6 md:py-10">
      <EventHeader event={event} icon={Sparkles} />

      <Card
        className={
          confirmed
            ? "bg-success/10"
            : "bg-destructive/10"
        }
      >
        <CardContent className="flex gap-4">
          {confirmed ? (
            <CheckCircle2 className="h-8 w-8 shrink-0 text-success" />
          ) : (
            <XCircle className="h-8 w-8 shrink-0 text-destructive" />
          )}
          <div>
            <p className="font-semibold">
              {confirmed ? (changed ? "Inscrição alterada!" : "Presença confirmada!") : "Inscrição cancelada"}
            </p>
            <p className="text-sm text-muted-foreground">
              {confirmed
                ? reg.brings_nothing
                  ? "Que bom que você vai estar com a gente. Nos vemos no Culto da Virada!"
                  : "Obrigado por contribuir com a nossa ceia. Nos vemos no Culto da Virada!"
                : reg.brings_nothing
                  ? "Se mudar de ideia, faça uma nova inscrição."
                  : "Os itens que você ia levar ficaram livres para outras famílias."}
            </p>
          </div>
        </CardContent>
      </Card>

      {confirmed && (
        <Card>
          <CardContent className="space-y-3 text-sm">
            <p>
              <strong>Guarde este link.</strong> Por ele você vê sua inscrição
              {open ? ` e pode alterar o que vai levar${event.deadline ? " até o fim das inscrições" : ""}.` : ". As inscrições já encerraram e não dá mais para alterar."}
            </p>
            <Button variant="outline" size="sm" onClick={copyLink}>
              <Copy className="h-4 w-4" /> Copiar link da inscrição
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Resumo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Nome / família</p>
              <p className="font-medium">{reg.contact_name}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Telefone</p>
              <p className="font-medium">{maskPhone(reg.contact_phone)}</p>
            </div>
          </div>
          <div>
            <p className="text-muted-foreground">Participantes</p>
            <p className="font-medium">
              {peopleLabel(people)}: {reg.adults} {reg.adults === 1 ? "adulto" : "adultos"}, {reg.teens}{" "}
              {reg.teens === 1 ? "adolescente" : "adolescentes"} e {reg.children}{" "}
              {reg.children === 1 ? "criança" : "crianças"}
            </p>
          </div>
          <div>
            <p className="mb-2 text-muted-foreground">{confirmed ? "Vou levar" : "Ia levar"}</p>
            {reg.brings_nothing && (
              <div className="flex gap-3 rounded-xl bg-primary/5 p-3">
                <HandHeart className="h-5 w-5 shrink-0 text-primary" />
                <p>Desta vez não consigo levar nada.{confirmed && open && " Se puder contribuir depois, é só alterar a inscrição."}</p>
              </div>
            )}
            <ul className="space-y-2">
              {reg.choices.map((c) => (
                <li key={c.item_id} className="rounded-xl border bg-primary/5 px-3 py-2">
                  <p className="font-medium">{c.name}</p>
                  {c.detail && <p className="text-xs text-muted-foreground">{c.detail}</p>}
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      {confirmed && open && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmCancel(true)}>
            <XCircle className="h-4 w-4" /> Cancelar inscrição
          </Button>
          <Button asChild>
            <Link href={`/culto-da-virada?editar=${token}`}>
              <Pencil className="h-4 w-4" /> Alterar inscrição
            </Link>
          </Button>
        </div>
      )}

      {!confirmed && open && (
        <div className="text-center">
          <Button asChild>
            <Link href="/culto-da-virada">Fazer uma nova inscrição</Link>
          </Button>
        </div>
      )}

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar inscrição?</AlertDialogTitle>
            <AlertDialogDescription>
              {reg.brings_nothing
                ? "Sua família sai da lista de presença."
                : "Sua família sai da lista e os itens que você ia levar ficam livres para outras famílias."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelling}>Voltar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                cancel()
              }}
              disabled={cancelling}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {cancelling && <Loader2 className="h-4 w-4 animate-spin" />}
              Cancelar inscrição
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
