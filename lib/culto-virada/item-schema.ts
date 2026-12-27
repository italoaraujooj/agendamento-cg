import { z } from "zod"
import { CATEGORY_KEYS } from "./config"

export const itemSchema = z.object({
  category: z.enum(CATEGORY_KEYS),
  name: z.string().trim().min(2, "Informe o nome do item").max(160),
  detail: z
    .string()
    .trim()
    .max(200)
    .transform((v) => v || null)
    .nullable()
    .optional(),
  // nulo = sem limite
  slots: z.number().int().min(1, "Vagas: no mínimo 1").max(1000).nullable(),
  position: z.number().int().min(0).max(10000).optional(),
  active: z.boolean().optional(),
})
