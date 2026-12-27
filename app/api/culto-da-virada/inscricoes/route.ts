import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/server"
import { eventInfo, registrationsOpen, saveErrorMessage } from "@/lib/culto-virada/config"
import { registrationSchema } from "@/lib/culto-virada/schema"
import { newAccessToken } from "@/lib/confraternizacao/server"

// POST - Nova inscrição de família (público, sem login)
export async function POST(request: NextRequest) {
  try {
    const supabase = createAdminClient()
    if (!supabase) return NextResponse.json({ error: "Erro de configuração" }, { status: 500 })

    if (!registrationsOpen(await eventInfo(supabase))) {
      return NextResponse.json({ error: "As inscrições estão encerradas" }, { status: 410 })
    }

    const parsed = registrationSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 })
    }
    const body = parsed.data

    if (body.website) {
      // Robô: finge sucesso sem gravar
      return NextResponse.json({ access_token: newAccessToken() }, { status: 201 })
    }

    const accessToken = newAccessToken()
    const { error } = await supabase.rpc("virada_save_registration", {
      p_access_token: accessToken,
      p_create: true,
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
      console.error("Culto da Virada: erro ao criar inscrição:", error)
      return NextResponse.json({ error: "Erro ao salvar inscrição" }, { status: 500 })
    }

    return NextResponse.json({ access_token: accessToken }, { status: 201 })
  } catch (err) {
    console.error("Culto da Virada: erro inesperado:", err)
    return NextResponse.json({ error: "Erro interno" }, { status: 500 })
  }
}
