import { z } from "zod"
import { MAX_CHOICES, MAX_PER_GROUP } from "./config"

const count = z.number().int().min(0).max(MAX_PER_GROUP)

/** Corpo da inscrição (criação e alteração). */
export const registrationSchema = z
  .object({
    contact_name: z.string().trim().min(3, "Informe seu nome ou o nome da família").max(80, "Nome muito longo"),
    contact_phone: z
      .string()
      .trim()
      .refine((v) => /^\d{10,11}$/.test(v.replace(/\D/g, "")), "Telefone inválido: informe com DDD"),
    adults: count,
    teens: count,
    children: count,
    item_ids: z.array(z.string().uuid()).max(MAX_CHOICES, `Escolha no máximo ${MAX_CHOICES} itens`),
    // "Desta vez não consigo levar nada": confirma presença sem itens
    brings_nothing: z.boolean().default(false),
    // Honeypot: campo escondido que só robô preenche
    website: z.string().optional(),
  })
  .refine((b) => b.adults + b.teens + b.children >= 1, "Informe quantas pessoas vão participar")
  .refine((b) => b.brings_nothing || b.item_ids.length >= 1, "Escolha pelo menos um item para levar")
  .transform((b) => (b.brings_nothing ? { ...b, item_ids: [] } : b))

export type RegistrationBody = z.infer<typeof registrationSchema>
