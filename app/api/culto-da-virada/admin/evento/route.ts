import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { DEFAULT_TITLE } from "@/lib/culto-virada/config"
import { requireConfraManager } from "@/lib/confraternizacao/server"

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida")
  .nullable()
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()

const schema = z
  .object({
    title: z.string().trim().max(120).transform((v) => v || DEFAULT_TITLE),
    date: ymd,
    time: text(40),
    location: text(160),
    mapUrl: z
      .string()
      .trim()
      .max(2000)
      .transform((v) => v || null)
      .nullable()
      .refine((v) => v === null || /^https:\/\//i.test(v), "O link do mapa deve começar com https://"),
    deadline: ymd,
    expectedPeople: z.number().int().min(0).max(100000),
  })
  .refine((e) => !e.date || !e.deadline || e.deadline <= e.date, {
    message: "O fim das inscrições não pode ser depois do dia do evento",
    path: ["deadline"],
  })

// PUT - Salva os dados do evento (gestão)
export async function PUT(request: NextRequest) {
  const auth = await requireConfraManager()
  if (!auth.ok) return auth.response
  const { supabase, userId } = auth

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Dados inválidos" }, { status: 400 })
  }
  const e = parsed.data

  const { error } = await supabase.from("virada_settings").upsert({
    id: true,
    title: e.title,
    event_date: e.date,
    event_time: e.time,
    location: e.location,
    map_url: e.mapUrl,
    registrations_until: e.deadline,
    expected_people: e.expectedPeople,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  })
  if (error) {
    console.error("Culto da Virada: erro ao salvar o evento:", error)
    return NextResponse.json({ error: "Erro ao salvar o evento" }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
