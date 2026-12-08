'use client'
import { useState, Suspense } from 'react'
import { NotificationBell } from '@/components/notifications/NotificationBell'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, Monitor, Calculator, Zap, Settings, LogOut,
  ChevronLeft, ChevronRight, Sun, Moon, GraduationCap, ChevronDown,
  Bot, Video, BarChart2, List, TrendingUp, Home, Users, Package, FileText, CalendarDays, Send, Link2, FlaskConical,
  Target, Image as ImageIcon, PartyPopper, MonitorPlay, Trophy, Megaphone, Receipt, Repeat2, UserCheck, Coins
} from 'lucide-react'
import { SalesOpsAiIcon } from '@/components/shell/SalesOpsAiIcon'
import { logout } from '@/app/(auth)/login/actions'
import { useCurrentUser } from '@/hooks/useCurrentUser'
import { filterNav } from '@/lib/rbac/navFilter'
import { useTheme } from '@/components/ThemeProvider'
import { MedLogoSVG } from '@/components/MedLogo'
import { usePresence } from '@/hooks/usePresence'
import { useTrocasBadge } from '@/lib/vendas/useTrocasBadge'
import { Table2 as IconeVendasGerais } from 'lucide-react'
import { useActiveModuleKeys, useActiveModules } from '@/hooks/useModules'

interface NavChild { key?: string; mod?: string; label: string; icon: any; href: string; always?: boolean; staticLabel?: boolean; children?: NavChild[]; badge?: number }
interface NavItem  { key: string; mod?: string; label: string; icon: any; href: string; always?: boolean; adminOnly?: boolean; collapsedLink?: boolean; children?: NavChild[]; badge?: number }

export const buildNav = (isAdmin: boolean, trocasPendentes = 0): NavItem[] => [
  // Dashboard — pro SUPERADMIN vira uma categoria com 3 visões da mesma página
  // (/dashboard?view=…). "Dados Gerais" é o /dashboard puro, então qualquer
  // link antigo pra /dashboard continua caindo nele. Pro usuário/closer o
  // dashboard é simples e geral: segue sendo um item direto, sem submenu.
  // collapsedLink: com o menu recolhido (só ícones) o item vira link direto
  // pro /dashboard — uma categoria recolhida não tem onde abrir o submenu.
  isAdmin
    ? {
        key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard', collapsedLink: true,
        children: [
          { mod: 'dashboard', label: 'Dados Gerais', icon: LayoutDashboard, href: '/dashboard' },
          { mod: 'dashboard-forecast', label: 'Forecast',     icon: TrendingUp,      href: '/dashboard?view=forecast' },
          { mod: 'dashboard-eventos', label: 'Eventos',      icon: PartyPopper,     href: '/dashboard?view=eventos' },
        ],
      } as NavItem
    : { key: 'dashboard', mod: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  // Vendas — logo abaixo do Dashboard. CLOSER: "Minhas Vendas" e "Trocas de Venda". SUPERADMIN: a seção "Vendas" (Vendas Individuais · Trocas de Venda),
  // com o número de pedidos de troca PENDENTES (o mesmo estilo do sininho).
  ...(isAdmin
    ? [{
        key: 'vendas', label: 'Vendas', icon: Receipt, href: '/admin/vendas', collapsedLink: true, staticLabel: true, badge: trocasPendentes,
        children: [
          { mod: 'vendas-gerais', label: 'Vendas Gerais', icon: IconeVendasGerais, href: '/admin/vendas/gerais' },
          { mod: 'vendas-individuais', label: 'Vendas Individuais', icon: Users, href: '/admin/vendas' },
          { mod: 'trocas-venda', label: 'Trocas de Venda', icon: Repeat2, href: '/admin/vendas/trocas', badge: trocasPendentes },
          { mod: 'comissionamento', label: 'Comissionamento', icon: Coins, href: '/vendas/comissionamento' },
        ],
      } as NavItem]
    : [
        { key: 'minhas-vendas', mod: 'minhas-vendas', label: 'Minhas Vendas', icon: Receipt, href: '/vendas', staticLabel: true } as NavItem,
        { key: 'trocas-venda', mod: 'trocas-venda', label: 'Trocas de Venda', icon: Repeat2, href: '/vendas/trocas', staticLabel: true } as NavItem,
        { key: 'comissionamento', mod: 'comissionamento', label: 'Comissionamento', icon: Coins, href: '/vendas/comissionamento', staticLabel: true } as NavItem,
      ]),
  // Medy — fora do Onboarding, logo abaixo do Dashboard (superadmin e usuário):
  // é o acesso mais usado no dia a dia, então não fica escondido numa categoria.
  { key: 'medy', mod: 'medy', label: 'Medy', icon: Bot, href: '/onboarding/copilot' },
  {
    key: 'onboarding', label: 'Onboarding', icon: GraduationCap, href: '/onboarding',
    children: isAdmin ? [
      { mod: 'onboarding', label: 'Visão geral', icon: Home,           href: '/onboarding' },
      { mod: 'onboarding', label: 'Trilha',      icon: List,           href: '/onboarding/trilha' },
      { mod: 'onboarding', label: 'Videoaulas',  icon: Video,          href: '/onboarding/videoaulas' },
      { mod: 'onboarding-config', label: 'Config. IA',  icon: Bot,            href: '/onboarding/config' },
      { mod: 'onboarding-dashboard', label: 'Dashboard',   icon: BarChart2,      href: '/onboarding/dashboard' },
      { mod: 'onboarding-simulados', label: 'Simulados',   icon: FlaskConical,   href: '/admin/simulados' },
    ] : [
      { mod: 'onboarding', label: 'Início',         icon: Home,          href: '/onboarding' },
      { mod: 'onboarding', label: 'Minha Trilha',   icon: List,          href: '/onboarding/trilha' },
      { mod: 'onboarding', label: 'Videoaulas',     icon: Video,         href: '/onboarding/videoaulas' },
      { mod: 'onboarding', label: 'Meu Progresso',  icon: TrendingUp,    href: '/onboarding/progresso' },
      { mod: 'onboarding', label: 'Simulado Final', icon: FlaskConical,  href: '/onboarding/simulado' },
    ],
  },
  // ── Ferramentas — agrupa tudo que antes ficava solto na raiz do menu.
  // Cada item carrega sua própria key de módulo, então é filtrado
  // individualmente (some sozinho se não estiver liberado pro usuário).
  {
    key: 'ferramentas', label: 'Ferramentas', icon: Zap, href: '/ferramentas',
    children: [
      { key: 'telao', mod: 'telao',        label: 'Telão',          icon: Monitor,      href: '/telao' },
      // Visão dos fundadores (histórico/acumulado) — só superadmin. A página também barra quem não for.
      ...(isAdmin ? [{ key: 'telao-completo', mod: 'telao-completo', label: 'Telão Completo', icon: MonitorPlay, href: '/telao-completo' }] : []),
      { key: 'calculadora', mod: 'calculadora',  label: 'Calculadora',    icon: Calculator,   href: '/calculadora' },
      { key: 'calculadora2', mod: 'calculadora2', label: 'Calculadora 2',  icon: Calculator,   href: '/calculadora2' },
      { key: 'milestones', mod: 'milestones',   label: 'Milestones',     icon: CalendarDays, href: '/milestones' },
      { key: 'disparos', mod: 'disparos',     label: 'Disparos',       icon: Send,         href: '/disparos' },
      { key: 'links', mod: 'links',        label: 'Links',          icon: Link2,        href: '/disparos/links', staticLabel: true },
      { key: 'templates', mod: 'templates',    label: 'Templates',      icon: FileText,     href: '/templates' },
      { key: 'medmidia', mod: 'medmidia',     label: 'MedMídia',       icon: ImageIcon,    href: '/medmidia' },
      // Closer e superadmin: digita o e-mail do lead e vê se é novo aluno, ex-aluno ou aluno (liberado pela caixinha 'Validador de Tipo de Aluno').
      { key: 'validador-aluno', mod: 'validador-aluno', label: 'Validador de Tipo de Aluno', icon: UserCheck, href: '/validador-aluno', staticLabel: true },
    ],
  },
  // ── Administração — unifica o que antes era "Inteligência Comercial"
  // (Visão Geral / Metas / Meu Painel) e "Administração" (Usuários / Módulos)
  // numa seção só. AGORA só aparece pra admin — o usuário comum não usa
  // mais essa seção (o "Meu Painel" que existia aqui pra ele foi
  // descontinuado), então o item inteiro nem entra no array pro usuário.
  ...(isAdmin ? [{
    key: 'administracao', label: 'Administração', icon: Users, href: '/administracao', adminOnly: true,
    children: [
      { mod: 'admin-metas', label: 'Meta dos Closers', icon: Target,    href: '/intel/goals' },
      { mod: 'admin-campanhas', label: 'Campanhas',        icon: Trophy,    href: '/admin/campanhas' },
      { mod: 'admin-notificacoes', label: 'Notificação',      icon: Megaphone, href: '/admin/notificacoes' },
      { mod: 'admin-modulos', label: 'Módulos',          icon: Package,   href: '/admin/modules' },
      { mod: 'admin-usuarios', label: 'Usuários',         icon: Users,     href: '/admin' },
      { mod: 'admin-sales-ops-ai', label: 'Sales Ops AI', icon: SalesOpsAiIcon, href: '/admin/sales-ops-ai' },
    ],
  } as NavItem] : []),
]

// Um href pode trazer query (ex: /dashboard?view=forecast). O pathname sozinho
// não distingue as visões, então compara também os parâmetros. O link "limpo"
// /dashboard é "Dados Gerais": ativo quando não há view (ou view=geral).
export function hrefMatches(href: string, pathname: string, sp: { get(k: string): string | null } | null): boolean {
  const [path, query] = href.split('?')
  if (pathname !== path) return false
  if (query) {
    for (const [k, v] of new URLSearchParams(query)) if (sp?.get(k) !== v) return false
    return true
  }
  if (path === '/dashboard') return (sp?.get('view') ?? 'geral') === 'geral'
  return true
}

// mobile: a MESMA árvore de menu do desktop dentro da gaveta do celular — alvos de toque maiores (≥44px), sem "hover" grudado no toque,
// submenu que abre/fecha com animação suave, e onNavigate() para a gaveta fechar ao tocar num link.
export function NavNode({ item, depth = 0, collapsed, activeModules, mobile = false, onNavigate }: { item: any; depth?: number; collapsed: boolean; activeModules: any[] | null; mobile?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname()
  const sp = useSearchParams()
  const Icon = item.icon
  // recolhido + collapsedLink: trata como item simples (link direto)
  const hasChildren = item.children?.length > 0 && !(collapsed && item.collapsedLink)
  const isActive = depth === 0
    ? ['/','/dashboard','/onboarding','/ferramentas','/administracao','/vendas'].includes(item.href)
        ? pathname === item.href
        : pathname.startsWith(item.href)
    : hrefMatches(item.href, pathname, sp)
  const anyChildActive = hasChildren && item.children.some((c: any) =>
    c.href.startsWith('/dashboard')
      ? hrefMatches(c.href, pathname, sp)
      : pathname === c.href || (c.href !== '/onboarding' && c.href !== '/intel' && !(c.href === '/admin' && pathname.startsWith('/admin/vendas')) && pathname.startsWith(c.href))
  )
  const [open, setOpen] = useState(anyChildActive)

  const h  = mobile ? (depth === 0 ? 48 : 44) : depth === 0 ? 44 : 36
  const fs = mobile ? (depth === 0 ? 15 : 14) : depth === 0 ? 13.5 : 12.5
  const ic = mobile ? (depth === 0 ? 19 : 16) : depth === 0 ? 17 : 14

  // O item ativo agora é um "pill" elevado (fundo branco + sombra leve),
  // contrastando com o fundo próprio da sidebar (--sidebar-bg) — preserva
  // a mesma linguagem visual do dark, onde o item ativo também se destaca
  // por elevação, não por preenchimento de cor.
  const activeBg    = 'var(--card)'
  const activeColor = 'var(--foreground)'
  const hoverBg     = 'var(--border)'
  const activeShadow = 'var(--shadow-xs)'

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        {hasChildren ? (
          <button onClick={() => setOpen(o => !o)}
            style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 10, height: h, padding: `0 ${!collapsed ? '6px' : '10px'} 0 12px`, borderRadius: hasChildren && !collapsed ? '10px 0 0 10px' : 10, border: 'none', background: (isActive || anyChildActive) ? activeBg : 'transparent', boxShadow: (isActive || anyChildActive) ? activeShadow : 'none', cursor: 'pointer', fontSize: fs, fontWeight: (isActive || anyChildActive) ? 700 : 500, color: (isActive || anyChildActive) ? activeColor : 'var(--muted-foreground)', fontFamily: 'inherit', textAlign: 'left', transition: 'all 0.14s', whiteSpace: 'nowrap', position: 'relative' }}
            aria-expanded={open}
            onMouseEnter={mobile ? undefined : e => { if (!isActive && !anyChildActive) { e.currentTarget.style.background = hoverBg; e.currentTarget.style.color = 'var(--foreground)' } }}
            onMouseLeave={mobile ? undefined : e => { if (!isActive && !anyChildActive) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--muted-foreground)' } }}>
            {depth === 0 && (isActive || anyChildActive) && (
              <span style={{ position: 'absolute', left: -6, top: '50%', transform: 'translateY(-50%)', width: 3, height: 20, borderRadius: 99, background: 'var(--primary)' }} />
            )}
            <Icon size={ic} style={{ flexShrink: 0 }} />
            <AnimatePresence initial={false}>
              {!collapsed && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.staticLabel ? item.label : (activeModules?.find(m => m.key === item.key)?.label ?? item.label)}{item.badge > 0 && <span data-v="nav-badge" aria-label={`${item.badge} pendente(s)`} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', minWidth: 18, height: 18, padding: '0 5px', marginLeft: 8, borderRadius: 99, background: '#ef4444', color: '#fff', fontSize: 10.5, fontWeight: 800, lineHeight: 1 }}>{item.badge > 99 ? '99+' : item.badge}</span>}</motion.span>}
            </AnimatePresence>
          </button>
        ) : (
          <Link href={item.href} onClick={onNavigate} style={{ textDecoration: 'none', flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: h, padding: '0 12px', borderRadius: 10, background: isActive ? activeBg : 'transparent', boxShadow: isActive ? activeShadow : 'none', fontSize: fs, fontWeight: isActive ? 700 : 500, color: isActive ? activeColor : 'var(--muted-foreground)', transition: 'all 0.14s', cursor: 'pointer', whiteSpace: 'nowrap', position: 'relative' }}
              onMouseEnter={mobile ? undefined : e => { if (!isActive) { (e.currentTarget as HTMLElement).style.background = hoverBg; (e.currentTarget as HTMLElement).style.color = 'var(--foreground)' } }}
              onMouseLeave={mobile ? undefined : e => { if (!isActive) { (e.currentTarget as HTMLElement).style.background = 'transparent'; (e.currentTarget as HTMLElement).style.color = 'var(--muted-foreground)' } }}>
              {depth === 0 && isActive && (
                <span style={{ position: 'absolute', left: -6, top: '50%', transform: 'translateY(-50%)', width: 3, height: 20, borderRadius: 99, background: 'var(--primary)' }} />
              )}
              <Icon size={ic} style={{ flexShrink: 0 }} />
              <AnimatePresence initial={false}>
                {!collapsed && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }} style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.staticLabel ? item.label : (activeModules?.find(m => m.key === item.key)?.label ?? item.label)}{item.badge > 0 && <span data-v="nav-badge" aria-label={`${item.badge} pendente(s)`} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle', minWidth: 18, height: 18, padding: '0 5px', marginLeft: 8, borderRadius: 99, background: '#ef4444', color: '#fff', fontSize: 10.5, fontWeight: 800, lineHeight: 1 }}>{item.badge > 99 ? '99+' : item.badge}</span>}</motion.span>}
              </AnimatePresence>
            </div>
          </Link>
        )}
        {hasChildren && !collapsed && (
          <button onClick={() => setOpen(o => !o)} aria-label={open ? 'Recolher submenu' : 'Expandir submenu'} aria-expanded={open}
            style={{ width: mobile ? 44 : 28, height: h, border: 'none', background: (isActive || anyChildActive) ? activeBg : 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', borderRadius: '0 10px 10px 0', transition: 'background 0.14s', flexShrink: 0 }}
            onMouseEnter={mobile ? undefined : e => (e.currentTarget.style.background = hoverBg)}
            onMouseLeave={mobile ? undefined : e => (e.currentTarget.style.background = (isActive || anyChildActive) ? activeBg : 'transparent')}>
            <motion.div animate={{ rotate: open ? 180 : 0 }} transition={{ duration: mobile ? 0.22 : 0.15, ease: [0.22, 1, 0.36, 1] }}>
              <ChevronDown size={mobile ? 15 : 12} />
            </motion.div>
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {hasChildren && !collapsed && open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: mobile ? 0.26 : 0.15, ease: [0.22, 1, 0.36, 1] }} style={{ overflow: 'hidden' }}>
            <div style={{ marginLeft: 18, paddingLeft: 14, borderLeft: '2px solid var(--border)', marginTop: 3, marginBottom: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {item.children.map((c: any) => <NavNode key={c.href} item={c} depth={depth + 1} collapsed={collapsed} activeModules={activeModules} mobile={mobile} onNavigate={onNavigate} />)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** O menu que o usuário enxerga (mesma regra do desktop: papel, módulos liberados, seções some sozinhas) — usado pela Sidebar e pela gaveta do celular. */
export function useVisibleNav() {
  const { profile, modules } = useCurrentUser()
  const activeKeys    = useActiveModuleKeys()
  const activeModules = useActiveModules()
  const isAdmin = profile?.role === 'superadmin'
  const trocasPendentes = useTrocasBadge(isAdmin)
  const nav = buildNav(isAdmin, trocasPendentes)

  // Cada item com key de módulo (Dashboard, Medy, Onboarding, Vendas, cada ferramenta...) só aparece se estiver liberado
  // pra esse usuário; "Ferramentas" some inteira se não sobrar nenhuma. A regra mora em lib/rbac/navFilter.ts (testada).
  const visible = filterNav(nav, { role: profile?.role ?? 'consultor', granted: modules, activeKeys })
  return { visible, activeModules, profile, isAdmin }
}

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { theme, setTheme } = useTheme()
  const isDark = theme === 'dark'
  const { visible, activeModules, profile, isAdmin } = useVisibleNav()

  usePresence()

  return (
    <motion.aside
      animate={{ width: collapsed ? 60 : 260 }}
      transition={{ type: 'spring', stiffness: 320, damping: 32 }}
      style={{ height: '100vh', background: 'var(--sidebar-bg)', borderRight: '1px solid var(--border)', display: 'flex', flexDirection: 'column', flexShrink: 0, overflow: 'hidden', zIndex: 20, boxShadow: isDark ? '2px 0 20px rgba(0,0,0,0.28)' : '2px 0 20px rgba(15,23,42,0.05), 1px 0 0 var(--border)' }}>

      {/* Logo */}
      <div style={{ height: 64, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
          <div style={{ width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 3px 10px rgba(79,70,229,0.3)' }}>
            <MedLogoSVG size={19} color="#fff" />
          </div>
          <AnimatePresence initial={false}>
            {!collapsed && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.25 }}>
                <span style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--foreground)', whiteSpace: 'nowrap', letterSpacing: '-0.025em' }}>{isAdmin ? 'Gestão360' : 'Comercial360'}</span>
                <span style={{ fontSize: 9, fontWeight: 500, color: 'var(--muted-foreground)', whiteSpace: 'nowrap', opacity: 0.65 }}>{isAdmin ? 'Gestão Operacional' : 'Plataforma Operacional'}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <button onClick={onToggle}
          style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', transition: 'all 0.14s', boxShadow: 'var(--shadow-xs)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'var(--border)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'var(--card)')}>
          {collapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>
      </div>

      {/* Nav */}
      <nav style={{ flex: 1, padding: '14px 10px', overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 3 }} className="scrollbar-hide">
        <Suspense fallback={null}>
          {visible.map(item => <NavNode key={item.key} item={item} depth={0} collapsed={collapsed} activeModules={activeModules} />)}
        </Suspense>
      </nav>

      {/* Footer */}
      <div style={{ padding: '12px 10px', borderTop: '1px solid var(--border)', flexShrink: 0 }}>
        {!collapsed && profile && <div style={{ marginBottom: 8 }}><NotificationBell /></div>}
        {!collapsed && profile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--card)', marginBottom: 8, border: '1px solid var(--border)', boxShadow: 'var(--shadow-xs)' }}>
            <UserAvatar name={profile.name} avatarUrl={profile.avatar_url} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--foreground)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile.name}</p>
              <p style={{ fontSize: 10.5, color: 'var(--muted-foreground)', margin: 0, textTransform: 'capitalize' }}>{profile.role}</p>
            </div>
            <button onClick={() => setTheme(isDark ? 'light' : 'dark')}
              style={{ width: 28, height: 28, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', transition: 'all 0.14s', flexShrink: 0, boxShadow: 'var(--shadow-xs)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--border)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'var(--card)')}>
              {isDark ? <Sun size={13} /> : <Moon size={13} />}
            </button>
          </div>
        )}
        {collapsed && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            {profile && <NotificationBell collapsed />}
            <button onClick={() => setTheme(isDark ? 'light' : 'dark')}
              style={{ width: 36, height: 36, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', boxShadow: 'var(--shadow-xs)' }}
              onMouseEnter={e => (e.currentTarget.style.background = 'var(--border)')}
              onMouseLeave={e => (e.currentTarget.style.background = 'var(--card)')}>
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        )}
        <form action={logout}>
          <button type="submit"
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px', height: 38, borderRadius: 10, border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 12.5, fontWeight: 600, color: 'var(--muted-foreground)', fontFamily: 'inherit', transition: 'all 0.14s', justifyContent: collapsed ? 'center' : 'flex-start' }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; e.currentTarget.style.color = '#ef4444' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--muted-foreground)' }}>
            <LogOut size={14} style={{ flexShrink: 0 }} />
            <AnimatePresence initial={false}>
              {!collapsed && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.1 }} style={{ whiteSpace: 'nowrap' }}>Sair</motion.span>}
            </AnimatePresence>
          </button>
        </form>
      </div>
    </motion.aside>
  )
}

export function UserAvatar({ name, avatarUrl, size = 'sm' }: { name: string; avatarUrl?: string | null; size?: 'sm'|'md'|'lg' }) {
  const px = { sm: 28, md: 36, lg: 54 }[size]
  const fs = { sm: 11, md: 13, lg: 18 }[size]
  const initials = name.split(' ').slice(0,2).map(n=>n[0]).join('').toUpperCase() || '?'
  if (avatarUrl) return <img src={avatarUrl} alt={name} style={{ width: px, height: px, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border)', flexShrink: 0, boxShadow: 'var(--shadow-xs)' }} />
  return (
    <div style={{ width: px, height: px, borderRadius: '50%', background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fs, fontWeight: 800, color: '#fff', flexShrink: 0, boxShadow: '0 2px 8px rgba(79,70,229,0.3)' }}>
      {initials}
    </div>
  )
}
