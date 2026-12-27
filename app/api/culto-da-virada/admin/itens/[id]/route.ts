import { NextRequest, NextResponse } from "next/server"
import { requireConfraManager } from "@/lib/confraternizacao/server"
import { itemSchema } from "@/lib/culto-virada/item-schema"

type Ctx = { params: Promise<{ id: string }> }

// PATCH - Altera um item (gestão). Reduzir as vagas não tira quem já escolheu.
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase } = auth
  const { id } = await params

  const parsed = itemSchema.partial().safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 })
  }
  const patch = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined))
  if (Object.keys(patch).length === 0) return NextResponse.json({ ok: true })

  const { data, error } = await supabase.from("virada_items").update(patch).eq("id", id).select("id")
  if (error) {
    console.error("Culto da Virada: erro ao alterar item:", error)
    return NextResponse.json({ error: "Erro ao salvar o item" }, { status: 500 })
  }
  if (!data?.length) return NextResponse.json({ error: "Item não encontrado" }, { status: 404 })
  return NextResponse.json({ ok: true })
}

// DELETE - Apaga o item; se alguma família já o escolheu, só desativa
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase } = auth
  const { id } = await params

  const { count, error: countError } = await supabase
    .from("virada_choices")
    .select("item_id", { count: "exact", head: true })
    .eq("item_id", id)
  if (countError) {
    console.error("Culto da Virada: erro ao apagar item:", countError)
    return NextResponse.json({ error: "Erro ao apagar o item" }, { status: 500 })
  }

  if (count) {
    const { error } = await supabase.from("virada_items").update({ active: false }).eq("id", id)
    if (error) return NextResponse.json({ error: "Erro ao desativar o item" }, { status: 500 })
    return NextResponse.json({ ok: true, deactivated: true })
  }

  const { error } = await supabase.from("virada_items").delete().eq("id", id)
  if (error) {
    console.error("Culto da Virada: erro ao apagar item:", error)
    return NextResponse.json({ error: "Erro ao apagar o item" }, { status: 500 })
  }
  return NextResponse.json({ ok: true, deactivated: false })
}
