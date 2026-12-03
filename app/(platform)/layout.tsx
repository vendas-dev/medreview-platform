'use client'
import { useState, useEffect, useCallback } from 'react'
import { usePathname } from 'next/navigation'
import { Menu } from 'lucide-react'
import { Sidebar } from '@/components/shell/Sidebar'
import { MobileDrawer } from '@/components/shell/MobileDrawer'
import { ThemeProvider } from '@/components/ThemeProvider'
import { MedLogoSVG } from '@/components/MedLogo'
import { NotificationBell } from '@/components/notifications/NotificationBell'


export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const pathname = usePathname()
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  useEffect(() => {
    const check = () => { const m = window.innerWidth < 1024; setIsMobile(m); if (!m) setDrawerOpen(false) }
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  return (
    <ThemeProvider>
      {/* .pf-shell/.pf-desk/.pf-topbar/.pf-main (app/responsive.css): no celular o menu lateral some e entra o topbar já no PRIMEIRO desenho (sem piscar o menu do desktop) */}
      <div className="pf-shell" style={{ display: 'flex', background: 'var(--background)', overflow: 'hidden' }}>
        {/* Sidebar desktop */}
        {!isMobile && (
          <div className="pf-desk">
            <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} />
          </div>
        )}

        {/* Gaveta mobile */}
        {isMobile && (
          <MobileDrawer open={drawerOpen} onClose={closeDrawer} />
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>
          {/* Topbar mobile (só aparece abaixo de 1024px, por CSS) */}
          <header className="pf-topbar" style={{ height: 56, borderBottom: '1px solid var(--border)', background: 'var(--card)', alignItems: 'center', padding: '0 8px 0 8px', gap: 6, flexShrink: 0 }}>
            <button className="pf-tap" onClick={() => setDrawerOpen(true)} aria-label="Abrir menu" aria-haspopup="dialog" aria-expanded={drawerOpen}
              style={{ width: 44, height: 44, borderRadius: 12, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--foreground)', flexShrink: 0 }}>
              <Menu size={22} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <div style={{ width: 28, height: 28, borderRadius: 9, background: 'linear-gradient(135deg,#4f46e5,#7c3aed)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <MedLogoSVG size={16} color="#fff" />
              </div>
              <span style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--foreground)', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>MedReview</span>
            </div>
            <div style={{ marginLeft: 'auto', paddingRight: 4 }}><NotificationBell variant="header" /></div>
          </header>
          {/* key={pathname}: a cada troca de página o conteúdo reaparece do topo, com uma entrada suave (só no celular — ver .pf-main) */}
          <main key={pathname} className="pf-main" style={{ flex: 1, overflowY: 'auto' }}>{children}</main>
        </div>
      </div>
    </ThemeProvider>
  )
}
