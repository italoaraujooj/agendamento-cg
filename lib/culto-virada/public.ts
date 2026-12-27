import type { SupabaseClient } from "@supabase/supabase-js"
import { CATEGORIES, eventInfo, loadConfirmed, loadItems, registrationsOpen } from "./config"

/**
 * Dados públicos da página: evento e itens com quem já vai levar cada um
 * (só o nome informado pela família; telefone nunca sai daqui).
 */
export async function publicSummary(supabase: SupabaseClient) {
  const [event, items, confirmed] = await Promise.all([eventInfo(supabase), loadItems(supabase), loadConfirmed(supabase)])

  const families = new Map<string, string[]>()
  for (const c of confirmed.choices) {
    const reg = confirmed.byId.get(c.registration_id)
    if (!reg) continue
    families.set(c.item_id, [...(families.get(c.item_id) ?? []), reg.contact_name])
  }

  const list = items.map((i) => {
    const names = families.get(i.id) ?? []
    return {
      id: i.id,
      category: i.category,
      name: i.name,
      detail: i.detail,
      slots: i.slots,
      taken: names.length,
      families: names,
    }
  })

  const limited = list.filter((i) => i.slots !== null)
  return {
    event,
    open: registrationsOpen(event),
    categories: CATEGORIES,
    items: list,
    totals: {
      families: confirmed.registrations.length,
      bringing: confirmed.registrations.filter((r) => !r.brings_nothing).length,
      people: confirmed.registrations.reduce((s, r) => s + r.adults + r.teens + r.children, 0),
      slots: limited.reduce((s, i) => s + i.slots!, 0),
      taken: limited.reduce((s, i) => s + Math.min(i.taken, i.slots!), 0),
    },
  }
}
