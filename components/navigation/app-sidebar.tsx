"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { ModeToggle } from "@/components/mode-toggle"
import { AuthButton } from "@/components/auth/auth-button"
import { SystemModeSwitch } from "@/components/system-mode-switch"
import { isTokenPage, useNavItems } from "./use-nav-items"
import { cn } from "@/lib/utils"

const STORAGE_KEY = "sidebar-collapsed"

/**
 * Lateral flutuante (card) das telas largas (lg+). O atributo data-sidebar faz o
 * body reservar a largura dela (ver globals.css); data-collapsed reduz a lateral
 * aos ícones. No celular e em telas médias a navegação fica no cabeçalho + barra
 * inferior.
 */
export function AppSidebar() {
  const pathname = usePathname()
  const { items, moduleLabel, homeHref } = useNavItems()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === "1")
    } catch {}
  }, [])

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_KEY, next ? "1" : "0")
      } catch {}
      return next
    })
  }

  if (isTokenPage(pathname)) return null

  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <aside
      data-sidebar
      data-collapsed={collapsed ? "" : undefined}
      aria-label="Navegação principal"
      className={cn(
        "hidden lg:flex fixed z-40 left-4 top-4 bottom-4 flex-col gap-1 rounded-card bg-sidebar text-sidebar-foreground shadow-card p-3 transition-[width] duration-200",
        collapsed ? "w-[4.5rem] items-center" : "w-60"
      )}
    >
      <div className={cn("flex items-center pt-1 pb-3", collapsed ? "flex-col gap-2" : "gap-2 px-2")}>
        <Link href={homeHref} className="flex min-w-0 items-center gap-2.5" title={collapsed ? "Início" : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-96.png" alt="" className="h-9 w-9 shrink-0 rounded-[10px]" />
          {!collapsed && (
            <span className="truncate font-bold leading-tight">
              Cidade Viva CG
              <span className="block text-xs font-medium text-muted-foreground">{moduleLabel}</span>
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expandir menu" : "Recolher menu"}
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            !collapsed && "ml-auto"
          )}
        >
          <ToggleIcon className="h-[18px] w-[18px]" />
        </button>
      </div>

      <SystemModeSwitch
        className={cn("mb-2", collapsed && "flex-col self-stretch")}
        labelClassName={collapsed ? "sr-only" : "inline"}
      />

      <nav className={cn("flex flex-col gap-0.5 overflow-y-auto", collapsed && "self-stretch")}>
        {items.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              aria-label={collapsed ? item.label : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(
                "flex items-center rounded-xl py-2 text-[15px] font-medium transition-colors",
                collapsed ? "justify-center px-0" : "gap-3 px-3",
                item.active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && item.label}
            </Link>
          )
        })}
      </nav>

      <div className={cn("mt-auto flex flex-col gap-2 border-t pt-3", collapsed && "self-stretch")}>
        <div className={cn("flex items-center gap-2 px-1", collapsed ? "flex-col" : "justify-between")}>
          <AuthButton compact={collapsed} />
          <ModeToggle />
        </div>
      </div>
    </aside>
  )
}
