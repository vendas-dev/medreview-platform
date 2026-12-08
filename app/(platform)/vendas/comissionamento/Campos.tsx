'use client'
// Campos do comissionamento (popups de Configurações e Exceção): texto, dinheiro (R$ X.XXX,XX), percentual e dropdown — um visual só, minimalista.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import { Avatar } from '@/components/vendas/ui'
import { maskMoneyPasted, maskMoneyTyped } from '@/lib/dashboard/moneyMask'

/** Número digitado ("4.090,00", "12,5", "2600") → número. */
export const num = (s: string) => Number(String(s).replace(/\./g, '').replace(',', '.'))
/** Vírgula decimal para mostrar no campo: 12.5 → "12,5". */
export const txt = (x: number | null | undefined) => (x == null ? '' : String(x).replace('.', ','))
/** Valor em reais sempre com 2 casas: 4090 → "4.090,00". */
export const reais = (v: number | null | undefined): string => {
  if (v == null || !Number.isFinite(v)) return ''
  const c = Math.round(v * 100), int = String(Math.trunc(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${int},${String(c % 100).padStart(2, '0')}`
}

export const CAMPOS_CSS = `
.cp-field{display:flex;align-items:center;height:42px;border-radius:12px;border:1px solid var(--border);background:var(--background);transition:border-color .15s,box-shadow .15s,background .15s;min-width:0;width:100%;font-family:inherit}
.cp-field:hover{border-color:color-mix(in srgb,var(--foreground) 28%,var(--border))}
.cp-field:focus-within,.cp-field[data-open=true]{border-color:var(--primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 16%,transparent)}
.cp-field input{flex:1;min-width:0;height:100%;border:none;outline:none;background:transparent;color:var(--foreground);font-family:inherit;font-size:14px;font-variant-numeric:tabular-nums;padding:0 12px}
.cp-field input::placeholder{color:color-mix(in srgb,var(--muted-foreground) 70%,transparent)}
.cp-field .pre{padding:0 0 0 12px;font-size:13px;font-weight:600;color:var(--muted-foreground);user-select:none}
.cp-field .pre+input{padding-left:6px}
.cp-field .suf{padding:0 12px 0 0;font-size:13px;font-weight:600;color:var(--muted-foreground);user-select:none}
.cp-dd{cursor:pointer;text-align:left;padding:0 12px;gap:10px;color:var(--foreground);font-size:14px}
.cp-dd .v{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-dd .ph{color:var(--muted-foreground)}
.cp-menu{position:fixed;z-index:160;background:var(--card,var(--background));border:1px solid var(--border);border-radius:14px;box-shadow:0 18px 50px -12px rgba(0,0,0,.35);padding:6px;max-height:300px;overflow-y:auto;font-family:inherit}
.cp-opt{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:9px;cursor:pointer;font-size:13.5px;color:var(--foreground)}
.cp-opt[data-active=true]{background:color-mix(in srgb,var(--foreground) 6%,transparent)}
.cp-opt[aria-selected=true]{font-weight:700}
.cp-opt small{display:block;font-size:11.5px;font-weight:400;color:var(--muted-foreground)}
.cp-lab{margin:0;font-size:11.5px;font-weight:600;color:var(--muted-foreground)}
`

export function Texto({ value, onChange, label, placeholder, upper, digits, dataV }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; upper?: boolean; digits?: boolean; dataV?: string }) {
  return (
    <div className="cp-field">
      <input aria-label={label} data-v={dataV} placeholder={placeholder} inputMode={digits ? 'numeric' : undefined} value={value}
        onChange={e => { let v = e.target.value; if (upper) v = v.toUpperCase(); if (digits) v = v.replace(/\D/g, ''); onChange(v) }} />
    </div>
  )
}

/** Dinheiro com máscara R$ X.XXX,XX: milhar com ponto e vírgula nos centavos enquanto digita; ao sair do campo fica sempre com 2 casas. */
export function Dinheiro({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="cp-field"><span className="pre">R$</span>
      <input aria-label={label} inputMode="decimal" placeholder="0,00" value={value}
        onChange={e => onChange(maskMoneyTyped(e.target.value).text)}
        onPaste={e => { e.preventDefault(); onChange(maskMoneyPasted(e.clipboardData.getData('text')).text) }}
        onBlur={() => { if (value.trim()) onChange(reais(num(value))) }} />
    </div>
  )
}

/** Percentual: só números e vírgula, com o % ao lado. */
export function Percentual({ value, onChange, label, placeholder, dataV }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; dataV?: string }) {
  return (
    <div className="cp-field">
      <input aria-label={label} data-v={dataV} inputMode="decimal" placeholder={placeholder ?? '0'} value={value} onChange={e => onChange(e.target.value.replace(/[^\d,]/g, ''))} />
      <span className="suf">%</span>
    </div>
  )
}

export interface OpcaoDD { value: string; label: string; sub?: string; cor?: string; avatar?: { name: string; src?: string | null } }
/** Dropdown próprio (no lugar do <select> do navegador): teclado, check na opção marcada, foto/cor opcional, abre para cima se faltar espaço. */
export function Dropdown({ value, onChange, options, label, placeholder, dataV }: { value: string; onChange: (v: string) => void; options: OpcaoDD[]; label: string; placeholder?: string; dataV?: string }) {
  const [open, setOpen] = useState(false); const [active, setActive] = useState(0); const [rect, setRect] = useState<DOMRect | null>(null)
  const btn = useRef<HTMLButtonElement>(null); const pop = useRef<HTMLDivElement>(null)
  const sel = options.find(o => o.value === value)
  const abrir = () => { if (!btn.current) return; setRect(btn.current.getBoundingClientRect()); setActive(Math.max(0, options.findIndex(o => o.value === value))); setOpen(true) }
  const fechar = (foco = true) => { setOpen(false); if (foco) btn.current?.focus() }
  const escolher = (v: string) => { onChange(v); fechar() }
  useEffect(() => {
    if (!open) return
    const medir = () => btn.current && setRect(btn.current.getBoundingClientRect())
    const clique = (e: MouseEvent) => { const t = e.target as Node; if (!pop.current?.contains(t) && !btn.current?.contains(t)) setOpen(false) }
    window.addEventListener('resize', medir); window.addEventListener('scroll', medir, true); document.addEventListener('mousedown', clique)
    return () => { window.removeEventListener('resize', medir); window.removeEventListener('scroll', medir, true); document.removeEventListener('mousedown', clique) }
  }, [open])
  useEffect(() => { if (open) pop.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' }) }, [active, open])
  function teclas(e: React.KeyboardEvent) {
    if (!open) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); abrir() } return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(options.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(0, a - 1)) }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0) } else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (options[active]) escolher(options[active].value) }
    else if (e.key === 'Tab') setOpen(false)
  }
  const acima = rect ? rect.bottom + 310 > window.innerHeight && rect.top > 320 : false
  return (
    <div style={{ position: 'relative', width: '100%', minWidth: 0 }}>
      <button ref={btn} type="button" className="cp-field cp-dd" data-open={open} data-v={dataV} role="combobox" aria-expanded={open} aria-haspopup="listbox" aria-label={label} onClick={() => (open ? fechar(false) : abrir())} onKeyDown={teclas}>
        {sel?.avatar ? <Avatar name={sel.avatar.name} src={sel.avatar.src} size={22} /> : sel?.cor ? <i style={{ width: 9, height: 9, borderRadius: 99, background: sel.cor, flexShrink: 0 }} /> : null}
        <span className={`v ${sel ? '' : 'ph'}`}>{sel?.label ?? placeholder ?? 'Selecione'}</span>
        <ChevronDown size={16} style={{ color: 'var(--muted-foreground)', flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .18s' }} />
      </button>
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && rect && (
            <motion.div ref={pop} role="listbox" aria-label={label} data-v="dd-menu" className="cp-menu" onKeyDown={teclas} initial={{ opacity: 0, y: acima ? 6 : -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={{ duration: 0.14 }}
              style={{ left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 240) - 12), width: Math.max(rect.width, 240), ...(acima ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }}>
              {options.map((o, i) => (
                <div key={o.value} role="option" aria-selected={o.value === value} data-v="dd-opt" data-value={o.value} data-active={i === active} className="cp-opt" onMouseEnter={() => setActive(i)} onClick={() => escolher(o.value)}>
                  {o.avatar ? <Avatar name={o.avatar.name} src={o.avatar.src} size={26} /> : o.cor ? <i style={{ width: 9, height: 9, borderRadius: 99, background: o.cor, flexShrink: 0 }} /> : null}
                  <span style={{ flex: 1, minWidth: 0 }}>{o.label}{o.sub && <small>{o.sub}</small>}</span>
                  {o.value === value && <Check size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} />}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>, document.body)}
    </div>
  )
}
