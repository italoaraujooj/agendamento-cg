/**
 * Culto da Virada: inscrição das famílias e lista do que cada uma leva para
 * a ceia coletiva (sem pagamento).
 *
 * Dados do evento ficam no banco (virada_settings), editados no painel de
 * administração. Só é lido no servidor.
 */

import type { SupabaseClient } from "@supabase/supabase-js"
import { fetchAll } from "@/lib/confraternizacao/server"
import { todaySP } from "@/lib/confraternizacao/config"

export { todaySP }

export const DEFAULT_TITLE = "Culto da Virada 2026/2027"

/** Pessoas por faixa numa inscrição (evita abuso do formulário público). */
export const MAX_PER_GROUP = 50

/** Itens que uma família pode escolher de uma vez. */
export const MAX_CHOICES = 6

export const CATEGORIES = [
  { key: "salgados", label: "Pratos salgados" },
  { key: "sobremesas", label: "Sobremesas" },
  { key: "frutas", label: "Frutas" },
  { key: "bebidas", label: "Bebidas" },
  { key: "descartaveis", label: "Descartáveis" },
] as const

export type Category = (typeof CATEGORIES)[number]["key"]
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key) as [Category, ...Category[]]

export interface EventInfo {
  title: string
  /** AAAA-MM-DD */
  date: string | null
  time: string | null
  location: string | null
  mapUrl: string | null
  /** AAAA-MM-DD: último dia de inscrição/alteração (inclusive, horário de Brasília) */
  deadline: string | null
  expectedPeople: number
}

const FALLBACK: EventInfo = {
  title: DEFAULT_TITLE,
  date: "2026-12-31",
  time: "22h",
  location: "Igreja Cidade Viva Campina Grande",
  mapUrl: null,
  deadline: "2026-12-31",
  expectedPeople: 250,
}

interface SettingsRow {
  title: string
  event_date: string | null
  event_time: string | null
  location: string | null
  map_url: string | null
  registrations_until: string | null
  expected_people: number
}

const missingTable = (code?: string) => code === "42P01" || code === "PGRST205"

export async function eventInfo(supabase: SupabaseClient): Promise<EventInfo> {
  const { data, error } = await supabase
    .from("virada_settings")
    .select("title, event_date, event_time, location, map_url, registrations_until, expected_people")
    .eq("id", true)
    .maybeSingle<SettingsRow>()
  if (error) {
    if (!missingTable(error.code)) console.error("Culto da Virada: erro ao ler o evento:", error)
    return FALLBACK
  }
  if (!data) return FALLBACK
  return {
    title: data.title || DEFAULT_TITLE,
    date: data.event_date,
    time: data.event_time,
    location: data.location,
    mapUrl: data.map_url,
    deadline: data.registrations_until,
    expectedPeople: data.expected_people,
  }
}

/** Inscrições abertas até o fim do dia do prazo (sem prazo = sempre abertas). */
export function registrationsOpen(event: EventInfo) {
  return !event.deadline || todaySP() <= event.deadline
}

export interface ItemRow {
  id: string
  category: Category
  name: string
  detail: string | null
  slots: number | null
  position: number
  active: boolean
}

export interface ChoiceRow {
  item_id: string
  registration_id: string
}

export interface RegistrationRow {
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
}

const categoryOrder = (c: Category) => CATEGORY_KEYS.indexOf(c)

export async function loadItems(supabase: SupabaseClient, { includeInactive = false } = {}) {
  const res = await fetchAll<ItemRow>(() => {
    let q = supabase.from("virada_items").select("id, category, name, detail, slots, position, active")
    if (!includeInactive) q = q.eq("active", true)
    return q.order("id")
  })
  if (res.error) throw new Error(res.error.message)
  return res.data!.sort(
    (a, b) => categoryOrder(a.category) - categoryOrder(b.category) || a.position - b.position || a.name.localeCompare(b.name)
  )
}

/** Inscrições confirmadas e suas escolhas. */
export async function loadConfirmed(supabase: SupabaseClient) {
  const [regs, choices] = await Promise.all([
    fetchAll<Pick<RegistrationRow, "id" | "contact_name" | "adults" | "teens" | "children" | "brings_nothing" | "created_at">>(() =>
      supabase
        .from("virada_registrations")
        .select("id, contact_name, adults, teens, children, brings_nothing, created_at")
        .eq("status", "confirmed")
        .order("id")
    ),
    fetchAll<ChoiceRow & { created_at: string }>(() =>
      supabase.from("virada_choices").select("item_id, registration_id, created_at").order("registration_id").order("item_id")
    ),
  ])
  if (regs.error || choices.error) throw new Error((regs.error ?? choices.error)!.message)
  const byId = new Map(regs.data!.map((r) => [r.id, r]))
  return {
    registrations: regs.data!,
    // Só as escolhas de inscrições confirmadas, na ordem em que foram feitas
    choices: choices.data!
      .filter((c) => byId.has(c.registration_id))
      .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    byId,
  }
}

/** Traduz os erros da função virada_save_registration. */
export function saveErrorMessage(message: string | undefined): { status: number; error: string } | null {
  if (!message) return null
  if (message.startsWith("esgotado:"))
    return { status: 409, error: `“${message.slice(9)}” acabou de esgotar. Escolha outro item.` }
  if (message.startsWith("indisponivel:"))
    return { status: 409, error: `“${message.slice(13)}” não está mais disponível. Escolha outro item.` }
  if (message.includes("sem_item_com_itens"))
    return { status: 400, error: "Desmarque “não consigo levar nada” ou tire os itens escolhidos" }
  if (message.includes("sem_itens")) return { status: 400, error: "Escolha pelo menos um item para levar" }
  if (message.includes("item_inexistente")) return { status: 409, error: "Um dos itens não existe mais. Recarregue a página." }
  if (message.includes("nao_encontrada")) return { status: 404, error: "Inscrição não encontrada ou cancelada" }
  return null
}
