'use client'
import { Suspense, useEffect, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { motion, AnimatePresence, useReducedMotion, useDragControls } from 'framer-motion'
import { X, LogOut, Sun, Moon } from 'lucide-react'
import { logout } from '@/app/(auth)/login/actions'
import { NavNode, UserAvatar, useVisibleNav } from '@/components/shell/Sidebar'
import { MedLogoSVG } from '@/components/MedLogo'
import { useTheme } from '@/components/ThemeProvider'

// GAVETA DO CELULAR — mostra o MESMO menu do desktop (todas as seções e submenus, conforme o papel e os módulos liberados), com:
//  • submenus que expandem/retraem (a seção da página atual já abre sozinha), alvos de toque ≥ 44px;
//  • rolagem própria (nada fica cortado em telas baixas, respeita a barra de endereço e o "notch");
//  • fecha ao tocar num link, no fundo escuro, no X, no Esc ou ao arrastar para a esquerda;
//  • animações sutis (gaveta, fundo, entrada dos itens) — desligadas para quem pediu "reduzir movimento".
const EASE = [0.22, 1, 0.36, 1] as const

function Itens({ visible, activeModules, onClose, reduzir }: { visible: any[]; activeModules: any[] | null; onClose: () => void; reduzir: boolean }) {
  return (
    <>
      {visible.map((item, i) => (
        <motion.div key={item.key}
          initial={reduzir ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.28, ease: EASE, delay: reduzir ? 0 : 0.04 + Math.min(i, 9) * 0.03 }}>
          <NavNode item={item} depth={0} collapsed={false} activeModules={activeModules} mobile onNavigate={onClose} />
        </motion.div>
      ))}
    </>
  )
}

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname()
  const sp = useSearchParams()
  const { theme, setTheme } = useTheme()
  const isDark = theme === 'dark'
  const { visible, activeModules, profile, isAdmin } = useVisibleNav()
  const reduzir = !!useReducedMotion()
  const fechar = useRef<HTMLButtonElement>(null)
  const arrasto = useDragControls()   // arrastar para fechar só começa pelo TOPO da gaveta — assim a lista rola livre na vertical

  // fecha sozinha quando a página (ou a visão ?view=) muda — cobre links que não passam pelo onClick
  const chave = pathname + '?' + (sp?.toString() ?? '')
  const primeira = useRef(true)
  useEffect(() => { if (primeira.current) { primeira.current = false; return } onClose() }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps

  // Esc fecha; foco vai para o botão de fechar ao abrir
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const t = setTimeout(() => fechar.current?.focus({ preventScroll: true }), 60)
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(t) }
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div key="fundo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduzir ? 0 : 0.2 }}
            onClick={onClose} aria-hidden
            style={{ position: 'fixed', inset: 0, background: 'rgba(8,10,20,0.5)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)', zIndex: 40, touchAction: 'none' }} />
          <motion.aside key="gaveta" role="dialog" aria-modal="true" aria-label="Menu de navegação"
            initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
            transition={reduzir ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 36, mass: 0.9 }}
            drag="x" dragListener={false} dragControls={arrasto} dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.35, right: 0 }}
            onDragEnd={(_, info) => { if (info.offset.x < -70 || info.velocity.x < -450) onClose() }}
            style={{ position: 'fixed', left: 0, top: 0, bottom: 0, width: 'min(86vw, 330px)', background: 'var(--sidebar-bg, var(--card))', borderRight: '1px solid var(--border)', zIndex: 50, display: 'flex', flexDirection: 'column', boxShadow: '6px 0 32px rgba(0,0,0,0.18)', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', overscrollBehavior: 'contain' }}>
            {/* topo */}
            <div onPointerDown={e => arrasto.start(e)} style={{ height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 10px 0 14px', borderBottom: '1px solid var(--border)', flexShrink: 0, touchAction: 'none' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div style={{ width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 3px 10px rgba(79,70,229,0.3)' }}>
                  <MedLogoSVG size={19} color="#fff" />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.25 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--foreground)', letterSpacing: '-0.025em', whiteSpace: 'nowrap' }}>{isAdmin ? 'Gestão360' : 'Comercial360'}</span>
                  <span style={{ fontSize: 9.5, fontWeight: 500, color: 'var(--muted-foreground)', opacity: 0.7, whiteSpace: 'nowrap' }}>{isAdmin ? 'Gestão Operacional' : 'Plataforma Operacional'}</span>
                </div>
              </div>
              <button ref={fechar} onClick={onClose} aria-label="Fechar menu"
                style={{ width: 44, height: 44, borderRadius: 12, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', WebkitTapHighlightColor: 'transparent' }}>
                <X size={20} />
              </button>
            </div>

            {/* menu (rola sozinho) */}
            <nav className="scrollbar-hide" aria-label="Seções da plataforma"
              style={{ flex: 1, minHeight: 0, padding: '12px 10px', overflowY: 'auto', overflowX: 'hidden', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', touchAction: 'pan-y', display: 'flex', flexDirection: 'column', gap: 3, paddingBottom: 20, WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 18px), transparent)', maskImage: 'linear-gradient(to bottom, #000 calc(100% - 18px), transparent)' }}>
              <Suspense fallback={null}>
                <Itens visible={visible} activeModules={activeModules} onClose={onClose} reduzir={reduzir} />
              </Suspense>
            </nav>

            {/* rodapé compacto (uma linha): usuário, tema e sair — sobra mais altura para a lista de seções */}
            <div style={{ padding: '8px 10px', borderTop: '1px solid var(--border)', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              {profile && <UserAvatar name={profile.name} avatarUrl={profile.avatar_url} size="md" />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--foreground)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile?.name ?? ''}</p>
                <p style={{ fontSize: 11, color: 'var(--muted-foreground)', margin: 0, textTransform: 'capitalize' }}>{profile?.role ?? ''}</p>
              </div>
              <button onClick={() => setTheme(isDark ? 'light' : 'dark')} aria-label={isDark ? 'Usar tema claro' : 'Usar tema escuro'}
                style={{ width: 42, height: 42, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}>
                {isDark ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <form action={logout} style={{ margin: 0 }}>
                <button type="submit" aria-label="Sair da conta"
                  style={{ width: 42, height: 42, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted-foreground)', flexShrink: 0, WebkitTapHighlightColor: 'transparent' }}>
                  <LogOut size={17} />
                </button>
              </form>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
