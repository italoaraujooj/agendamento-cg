import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { confirmCharge } from "@/lib/confraternizacao/reconcile"
import { requireConfraManager } from "@/lib/confraternizacao/server"

const schema = z.object({ action: z.enum(["mark_paid", "cancel", "reopen"]) })

// PATCH - Ações de gestão sobre uma doação avulsa
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase, userId } = auth
  const { id } = await params

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Ação inválida" }, { status: 400 })
  const { action } = parsed.data

  const { data: don, error } = await supabase
    .from("confra_donations")
    .select("id, status, amount")
    .eq("id", id)
    .maybeSingle()
  if (error) return NextResponse.json({ error: "Erro ao carregar doação" }, { status: 500 })
  if (!don) return NextResponse.json({ error: "Doação não encontrada" }, { status: 404 })

  try {
    if (action === "mark_paid") {
      if (don.status !== "pending") {
        return NextResponse.json({ error: "A doação não está aguardando pagamento" }, { status: 409 })
      }
      const ok = await confirmCharge(supabase, "donation", id, {
        pluggy_tx_id: null,
        amount: Number(don.amount),
        payer_name: null,
        tx_date: null,
        match: "manual",
        confirmed_by: userId,
      })
      if (!ok) return NextResponse.json({ error: "A doação mudou; recarregue a lista" }, { status: 409 })
    } else {
      const status = action === "cancel" ? "cancelled" : "pending"
      const { error: upError } = await supabase
        .from("confra_donations")
        .update({ status, paid_at: null })
        .eq("id", id)
      if (upError) throw upError
      // Libera o PIX registrado, se houver, para outra confirmação
      await supabase.from("confra_payments").delete().eq("donation_id", id)
    }
  } catch (err) {
    console.error("Confraternização: erro na ação da doação", action, err)
    return NextResponse.json({ error: "Erro ao atualizar doação" }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
