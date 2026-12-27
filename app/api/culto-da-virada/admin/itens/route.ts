import { NextRequest, NextResponse } from "next/server"
import { requireConfraManager } from "@/lib/confraternizacao/server"
import { itemSchema } from "@/lib/culto-virada/item-schema"

// POST - Novo item da ceia (gestão)
export async function POST(request: NextRequest) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase } = auth

  const parsed = itemSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 })
  }
  const item = parsed.data

  let position = item.position
  if (position === undefined) {
    // Vai para o fim da categoria
    const { data } = await supabase
      .from("virada_items")
      .select("position")
      .eq("category", item.category)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle()
    position = (data?.position ?? 0) + 1
  }

  const { error } = await supabase.from("virada_items").insert({
    category: item.category,
    name: item.name,
    detail: item.detail ?? null,
    slots: item.slots,
    position,
    active: item.active ?? true,
  })
  if (error) {
    console.error("Culto da Virada: erro ao criar item:", error)
    return NextResponse.json({ error: "Erro ao salvar o item" }, { status: 500 })
  }
  return NextResponse.json({ ok: true }, { status: 201 })
}
