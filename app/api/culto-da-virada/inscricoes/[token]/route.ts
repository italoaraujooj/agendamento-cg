import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { eventInfo, registrationsOpen, saveErrorMessage } from "@/lib/culto-virada/config"
import { registrationSchema } from "@/lib/culto-virada/schema"

type Ctx = { params: Promise<{ token: string }> }

// GET - Inscrição pelo link pessoal (público)
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { token } = await params
  const supabase = createAdminClient()
  if (!supabase) return NextResponse.json({ error: "Erro de configuração" }, { status: 500 })

  const { data: reg, error } = await supabase
    .from("virada_registrations")
    .select(
      "contact_name, contact_phone, adults, teens, children, brings_nothing, status, created_at, updated_at, virada_choices(item_id, virada_items(name, detail, category))"
    )
    .eq("access_token", token)
    .maybeSingle()
  if (error) {
    console.error("Culto da Virada: erro ao buscar inscrição:", error)
    return NextResponse.json({ error: "Erro ao carregar inscrição" }, { status: 500 })
  }
  if (!reg) return NextResponse.json({ error: "Inscrição não encontrada" }, { status: 404 })

  const event = await eventInfo(supabase)
  type ChoiceJoin = { item_id: string; virada_items: { name: string; detail: string | null; category: string } | null }
  const choices = ((reg.virada_choices ?? []) as unknown as ChoiceJoin[]).map((c) => ({
    item_id: c.item_id,
    name: c.virada_items?.name ?? "",
    detail: c.virada_items?.detail ?? null,
    category: c.virada_items?.category ?? "",
  }))

  return NextResponse.json({
    event,
    open: registrationsOpen(event),
    registration: {
      contact_name: reg.contact_name,
      contact_phone: reg.contact_phone,
      adults: reg.adults,
      teens: reg.teens,
      children: reg.children,
      brings_nothing: reg.brings_nothing,
      status: reg.status,
      created_at: reg.created_at,
      updated_at: reg.updated_at,
      choices,
    },
  })
}

// PUT - Altera dados e escolhas (público, pelo link pessoal)
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { token } = await params
  const supabase = createAdminClient()
  if (!supabase) return NextResponse.json({ error: "Erro de configuração" }, { status: 500 })

  if (!registrationsOpen(await eventInfo(supabase))) {
    return NextResponse.json({ error: "As inscrições estão encerradas e não podem mais ser alteradas" }, { status: 410 })
  }

  const parsed = registrationSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 })
  }
  const body = parsed.data

  const { error } = await supabase.rpc("virada_save_registration", {
    p_access_token: token,
    p_create: false,
    p_contact_name: body.contact_name,
    p_contact_phone: body.contact_phone.replace(/\D/g, ""),
    p_adults: body.adults,
    p_teens: body.teens,
    p_children: body.children,
    p_item_ids: body.item_ids,
    p_brings_nothing: body.brings_nothing,
  })
  if (error) {
    const known = saveErrorMessage(error.message)
    if (known) return NextResponse.json({ error: known.error }, { status: known.status })
    console.error("Culto da Virada: erro ao alterar inscrição:", error)
    return NextResponse.json({ error: "Erro ao salvar inscrição" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}

// DELETE - A família cancela a própria inscrição (libera os itens)
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { token } = await params
  const supabase = createAdminClient()
  if (!supabase) return NextResponse.json({ error: "Erro de configuração" }, { status: 500 })

  const { data, error } = await supabase
    .from("virada_registrations")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("access_token", token)
    .eq("status", "confirmed")
    .select("id")
  if (error) {
    console.error("Culto da Virada: erro ao cancelar inscrição:", error)
    return NextResponse.json({ error: "Erro ao cancelar inscrição" }, { status: 500 })
  }
  if (!data?.length) return NextResponse.json({ error: "Inscrição não encontrada ou já cancelada" }, { status: 404 })
  return NextResponse.json({ ok: true })
}
