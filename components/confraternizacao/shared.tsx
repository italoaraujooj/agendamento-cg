"use client"

import { useEffect, useState } from "react"
import QRCode from "qrcode"
import { ArrowUpRight, CalendarDays, Check, Clock, Copy, MapPin, PartyPopper, Ticket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"

export const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

export interface EventInfo {
  title: string
  date: string | null
  time: string | null
  location: string | null
  mapUrl?: string | null
  deadline: string | null
}

/** "AAAA-MM-DD" → "sábado, 13 de dezembro" (sem fuso: é uma data de calendário). */
export function formatEventDate(date: string | null) {
  if (!date) return null
  const [y, m, d] = date.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  })
}

export function EventHeader({
  event,
  price,
  icon: HeaderIcon = PartyPopper,
  subtitle,
}: {
  event: EventInfo
  price?: number
  icon?: React.ComponentType<{ className?: string }>
  subtitle?: React.ReactNode
}) {
  const date = formatEventDate(event.date)
  const chips = [
    date && { icon: CalendarDays, text: date.charAt(0).toUpperCase() + date.slice(1) },
    event.time && { icon: Clock, text: event.time },
    (event.location || event.mapUrl) && {
      icon: MapPin,
      text: event.location || "Ver localização",
      href: event.mapUrl || undefined,
    },
    price !== undefined && { icon: Ticket, text: `${brl(price)} por pessoa` },
  ].filter(Boolean) as { icon: React.ComponentType<{ className?: string }>; text: string; href?: string }[]

  return (
    <header className="relative overflow-hidden rounded-card bg-card px-6 py-8 text-center shadow-card md:px-10">
      {/* Detalhes discretos: faixa no topo e brilho suave na cor do sistema */}
      <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary/0 via-primary to-primary/0" />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-32 w-2/3 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />

      <div className="relative flex flex-col items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-primary/20">
          <HeaderIcon className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-primary">Igreja Cidade Viva CG</p>
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{event.title}</h1>
          {subtitle && <div className="text-sm text-muted-foreground">{subtitle}</div>}
        </div>
        {chips.length > 0 && (
          <ul className="flex flex-wrap justify-center gap-2">
            {chips.map(({ icon: Icon, text, href }) => {
              const chip = "flex items-center gap-1.5 rounded-full border bg-muted/40 px-3 py-1 text-sm text-foreground/80"
              return (
                <li key={text}>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Abrir no Google Maps"
                      className={`${chip} transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="underline decoration-primary/40 underline-offset-4">{text}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </a>
                  ) : (
                    <span className={chip}>
                      <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
                      {text}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </header>
  )
}

interface PixInfo {
  payload: string
  receiver_name: string
  key: string
}

/** QR Code + "copia e cola" de um PIX já com valor. */
export function PixPayment({ pix, amount }: { pix: PixInfo; amount: number }) {
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    QRCode.toDataURL(pix.payload, { width: 280, margin: 1, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null))
  }, [pix.payload])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pix.payload)
      setCopied(true)
      toast.success("Código PIX copiado")
      setTimeout(() => setCopied(false), 3000)
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie manualmente.")
    }
  }

  return (
    <div className="space-y-4">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">Valor do PIX</p>
        <p className="text-3xl font-bold">{brl(amount)}</p>
        <p className="text-sm text-muted-foreground mt-1">Para: {pix.receiver_name}</p>
      </div>

      {qr && (
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt="QR Code do PIX" width={240} height={240} className="rounded-lg border bg-white p-2" />
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium">PIX copia e cola</p>
        <div className="rounded-md border bg-muted/40 p-3 text-xs font-mono break-all select-all">{pix.payload}</div>
        <Button onClick={copy} className="w-full" size="lg">
          {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
          {copied ? "Copiado!" : "Copiar código PIX"}
        </Button>
      </div>
    </div>
  )
}

/** Quem recebe os comprovantes de PIX pelo WhatsApp */
export const RECEIPT_CONTACT = { name: "Italo Ramalho", phone: "(83) 98775-1006", wa: "5583987751006" }

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.43 9.43 0 0 1-4.8-1.31l-.35-.21-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.68 2.77a9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.44-9.45 9.44m8.04-17.48A11.3 11.3 0 0 0 12.05.69C5.78.69.68 5.79.68 12.06c0 2 .52 3.96 1.52 5.69L.58 23.64l6.03-1.58a11.33 11.33 0 0 0 5.43 1.38h.01c6.26 0 11.36-5.1 11.37-11.37 0-3.04-1.18-5.89-3.33-8.04" />
    </svg>
  )
}

/** Card pedindo o comprovante do PIX pelo WhatsApp, com a mensagem já escrita. */
export function ReceiptWhatsAppCard({ message }: { message: string }) {
  const href = `https://wa.me/${RECEIPT_CONTACT.wa}?text=${encodeURIComponent(message)}`
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center">
      <div className="flex flex-1 items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#25D366]/10 text-[#1DA851] ring-1 ring-[#25D366]/25">
          <WhatsAppIcon className="h-5 w-5" />
        </div>
        <div className="space-y-0.5">
          <p className="font-semibold">Envie o comprovante de pagamento no WhatsApp</p>
          <p className="text-sm text-muted-foreground">
            Para {RECEIPT_CONTACT.name} · {RECEIPT_CONTACT.phone}
          </p>
        </div>
      </div>
      <Button asChild className="bg-[#25D366] text-white hover:bg-[#1DA851] sm:shrink-0">
        <a href={href} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon className="mr-2 h-4 w-4" />
          Enviar comprovante
        </a>
      </Button>
    </div>
  )
}
