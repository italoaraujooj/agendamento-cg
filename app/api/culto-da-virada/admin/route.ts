import { NextResponse } from "next/server"
import { fetchAll, requireConfraManager } from "@/lib/confraternizacao/server"
import { CATEGORIES, eventInfo, loadItems, type ChoiceRow, type RegistrationRow } from "@/lib/culto-virada/config"

export const dynamic = "force-dynamic"

// GET - Painel: evento, itens (inclusive desativados) e todas as inscrições
export async function GET() {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase } = auth

  try {
    const [event, items, regs, choices] = await Promise.all([
      eventInfo(supabase),
      loadItems(supabase, { includeInactive: true }),
      fetchAll<RegistrationRow>(() =>
        supabase
          .from("virada_registrations")
          .select("id, access_token, contact_name, contact_phone, adults, teens, children, brings_nothing, status, created_at, updated_at")
          .order("id")
      ),
      fetchAll<ChoiceRow>(() =>
        supabase.from("virada_choices").select("item_id, registration_id").order("registration_id").order("item_id")
      ),
    ])
    if (regs.error || choices.error) throw new Error((regs.error ?? choices.error)!.message)

    const status = new Map(regs.data!.map((r) => [r.id, r.status]))
    const byReg = new Map<string, string[]>()
    const taken = new Map<string, number>()
    for (const c of choices.data!) {
      byReg.set(c.registration_id, [...(byReg.get(c.registration_id) ?? []), c.item_id])
      if (status.get(c.registration_id) === "confirmed") taken.set(c.item_id, (taken.get(c.item_id) ?? 0) + 1)
    }

    return NextResponse.json({
      event,
      categories: CATEGORIES,
      items: items.map((i) => ({ ...i, taken: taken.get(i.id) ?? 0 })),
      registrations: regs
        .data!.map((r) => ({ ...r, item_ids: byReg.get(r.id) ?? [] }))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    })
  } catch (err) {
    console.error("Culto da Virada: erro no painel:", err)
    const message = err instanceof Error ? err.message : ""
    return NextResponse.json(
      { error: /virada_/.test(message) ? "Tabelas do Culto da Virada não existem: rode o script 032 no Supabase" : "Erro ao carregar" },
      { status: 500 }
    )
  }
}
