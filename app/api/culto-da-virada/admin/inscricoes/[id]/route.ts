import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireConfraManager } from "@/lib/confraternizacao/server"

const schema = z.object({ action: z.enum(["cancel", "reopen"]) })

// PATCH - Cancela ou reabre uma inscrição (gestão). Reabrir não confere vagas:
// a família volta com os mesmos itens, mesmo que passe do limite.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase } = auth
  const { id } = await params

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Ação inválida" }, { status: 400 })

  const { data, error } = await supabase
    .from("virada_registrations")
    .update({
      status: parsed.data.action === "cancel" ? "cancelled" : "confirmed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
  if (error) {
    console.error("Culto da Virada: erro ao alterar inscrição:", error)
    return NextResponse.json({ error: "Erro ao alterar a inscrição" }, { status: 500 })
  }
  if (!data?.length) return NextResponse.json({ error: "Inscrição não encontrada" }, { status: 404 })
  return NextResponse.json({ ok: true })
}
