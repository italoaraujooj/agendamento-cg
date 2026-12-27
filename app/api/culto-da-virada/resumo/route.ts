import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { MAX_CHOICES, MAX_PER_GROUP } from "@/lib/culto-virada/config"
import { publicSummary } from "@/lib/culto-virada/public"

export const dynamic = "force-dynamic"

// GET - Dados públicos da página de inscrição: evento e lista de itens da ceia
export async function GET() {
  const supabase = createAdminClient()
  if (!supabase) return NextResponse.json({ error: "Erro de configuração" }, { status: 500 })
  try {
    return NextResponse.json({
      ...(await publicSummary(supabase)),
      max_choices: MAX_CHOICES,
      max_per_group: MAX_PER_GROUP,
    })
  } catch (err) {
    console.error("Culto da Virada: erro no resumo:", err)
    return NextResponse.json({ error: "Erro ao carregar a página" }, { status: 500 })
  }
}
