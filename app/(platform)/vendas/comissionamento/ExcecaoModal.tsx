'use client'
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, FilePlus2, FileMinus2, Search, Trash2, X } from 'lucide-react'
import { Avatar, Banner, Btn, Chip } from '@/components/vendas/ui'
import { api } from '@/lib/vendas/client'
import { fmtBRL, verticalCor, verticalLabel } from '@/lib/vendas/format'
import { CAMPOS_CSS, Dropdown } from './Campos'

interface VendaHP { id: string; transaction_id: string; data: string; valor: number; vertical: string; produto: string | null; lead: string | null; closer: string | null; co_closer: string | null; reembolsada: boolean; entra: boolean; participantes?: Participante[] }
interface Participante { user_id: string; name: string; avatar_url: string | null; team: string; papel: 'principal' | 'co'; month: string }
interface ExcecaoJa { id: string; month: string; user_id: string; closer: string | null; tipo?: 'adicionar' | 'retirar'; motivo?: string | null }
interface Busca { hp: string; vendas: VendaHP[]; excecoes: ExcecaoJa[]; migracao_pendente?: boolean }
export interface CloserOpcao { id: string; name: string; avatar_url: string | null }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`
const dataBR = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const lab: React.CSSProperties = { margin: 0, fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }
const inp: React.CSSProperties = { height: 42, borderRadius: 11, border: '1.5px solid var(--border)', background: 'var(--background)', color: 'var(--foreground)', padding: '0 12px', fontSize: 14, fontFamily: 'inherit', width: '100%', minWidth: 0 }
const SEG = `.xc-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;background:color-mix(in srgb,var(--foreground) 6%,transparent)}.xc-seg button{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border:none;border-radius:9px;background:transparent;color:var(--muted-foreground);font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}.xc-seg button[aria-selected=true]{background:var(--background);color:var(--foreground);box-shadow:0 1px 2px rgba(0,0,0,.14)}`
const CSS = `
.xc-kv{display:flex;justify-content:space-between;gap:14px;padding:8px 0;border-bottom:1px solid color-mix(in srgb,var(--border) 80%,transparent);font-size:13.5px}
.xc-kv:last-child{border-bottom:none}.xc-kv span:first-child{color:var(--muted-foreground)}.xc-kv span:last-child{font-weight:700;text-align:right}
.xc-closer{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:12px;border:1.5px solid var(--border);background:var(--background);cursor:pointer;font-family:inherit;font-size:13.5px;font-weight:700;color:var(--foreground);text-align:left;transition:border-color .15s,background .15s}
.xc-closer:hover{border-color:color-mix(in srgb,var(--primary) 40%,var(--border))}
.xc-closer[aria-checked=true]{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 10%,var(--background))}
`

/** Exceção: busca a venda pelo HP (transaction_id) e a inclui no cálculo do comissionamento de UM closer em UM mês. Não altera a venda, a data, dashboards nem faturamento. */
export function ExcecaoModal({ team = 'OAO', mes, meses, closers, onClose, onSaved }: { team?: string; mes: string; meses: string[]; closers: CloserOpcao[]; onClose: () => void; onSaved: (msg: string) => void }) {
  const [hp, setHp] = useState(''); const [busca, setBusca] = useState<Busca | null>(null); const [buscando, setBuscando] = useState(false)
  const [erro, setErro] = useState<string | null>(null); const [sel, setSel] = useState(0)
  const [closerId, setCloserId] = useState(''); const [mesDe, setMesDe] = useState(mes); const [salvando, setSalvando] = useState(false)
  const [tipo, setTipo] = useState<'adicionar' | 'retirar'>('adicionar'); const [motivo, setMotivo] = useState(''); const [confirmar, setConfirmar] = useState(false)

  async function buscar() {
    const v = hp.trim(); if (!v || buscando) return
    setBuscando(true); setErro(null); setBusca(null); setCloserId(''); setSel(0); setConfirmar(false)
    const r = await api<Busca>(`/api/admin/comissionamento/excecao?hp=${encodeURIComponent(v)}&team=${team}`)
    setBuscando(false)
    if (!r.ok) { setErro(r.error ?? 'Não foi possível buscar.'); return }
    setBusca(r.data!)
  }
  async function adicionar() {
    if (!busca || !closerId) return
    setSalvando(true); setErro(null)
    const v = busca.vendas[sel]
    const r = await api('/api/admin/comissionamento/excecao', { method: 'POST', body: { transaction_id: v.transaction_id, user_id: closerId, month: mesDe, team } })
    setSalvando(false)
    if (!r.ok) { setErro(r.error ?? 'Não foi possível adicionar.'); return }
    onSaved(`Venda ${v.transaction_id} adicionada ao cálculo de ${closers.find(c => c.id === closerId)?.name ?? 'closer'} em ${rotuloMes(mesDe)}.`)
  }
  async function retirar() {
    if (!busca || !closerId) return
    setSalvando(true); setErro(null)
    const v = busca.vendas[sel], p = v.participantes?.find(x => x.user_id === closerId)
    const r = await api('/api/admin/comissionamento/excecao', { method: 'POST', body: { transaction_id: v.transaction_id, user_id: closerId, tipo: 'retirar', month: p?.month, motivo: motivo.trim() || null } })
    setSalvando(false); setConfirmar(false)
    if (!r.ok) { setErro(r.error ?? 'Não foi possível retirar.'); return }
    onSaved(`Venda ${v.transaction_id} retirada do cálculo de ${p?.name ?? 'closer'} em ${rotuloMes(p?.month ?? mes)}.`)
  }
  async function remover(id: string) {
    const r = await api('/api/admin/comissionamento/excecao', { method: 'DELETE', body: { id } })
    if (!r.ok) { setErro(r.error ?? 'Não foi possível remover.'); return }
    setBusca(b => b ? { ...b, excecoes: b.excecoes.filter(e => e.id !== id) } : b)
    onSaved('Exceção removida do cálculo.')
  }

  const v = busca?.vendas[sel]; const bloqueada = !!v && (v.reembolsada || !v.entra)
  const parts = v?.participantes ?? []; const escolhido = parts.find(x => x.user_id === closerId)
  const trocarTipo = (t: 'adicionar' | 'retirar') => { setTipo(t); setCloserId(''); setConfirmar(false); setErro(null) }
  return (
    <AnimatePresence>
      <motion.div data-v="excecao-modal" role="dialog" aria-modal="true" aria-label="Exceção de comissionamento" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onMouseDown={e => { if (e.target === e.currentTarget && !salvando) onClose() }}
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(8,10,20,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <style>{CAMPOS_CSS}{CSS}{SEG}</style>
        <motion.div layout initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} style={{ width: busca ? 'min(980px, 100%)' : 'min(520px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', background: 'var(--background)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 18, overflow: 'hidden', boxShadow: '0 24px 70px -20px rgba(0,0,0,.5)', transition: 'width .25s ease' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 22px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ flex: 1 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Exceção de comissionamento</h2>
              <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--muted-foreground)' }}>{tipo === 'adicionar' ? 'Inclui uma venda no cálculo de um closer em um mês.' : 'Tira do cálculo de um closer uma venda que hoje conta para ele.'} Vale só para o comissionamento: a venda, a data, os dashboards e o faturamento não mudam.</p>
              <div role="tablist" className="xc-seg" style={{ marginTop: 10 }}>
                <button type="button" role="tab" data-v="excecao-tipo-adicionar" aria-selected={tipo === 'adicionar'} onClick={() => trocarTipo('adicionar')}><FilePlus2 size={14} />Adicionar venda</button>
                <button type="button" role="tab" data-v="excecao-tipo-retirar" aria-selected={tipo === 'retirar'} onClick={() => trocarTipo('retirar')}><FileMinus2 size={14} />Retirar venda</button>
              </div>
            </div>
            <button type="button" aria-label="Fechar" onClick={onClose} disabled={salvando} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--muted-foreground)', display: 'inline-flex' }}><X size={22} /></button>
          </header>

          <div style={{ overflowY: 'auto', padding: 22, display: 'flex', flexWrap: 'wrap', gap: 26, alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={lab}>HP da venda (transaction_id)</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input data-v="excecao-hp" style={inp} value={hp} placeholder="Cole ou digite o HP" autoFocus onChange={e => setHp(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') buscar() }} />
                  <Btn data-v="excecao-buscar" variant="primary" icon={<Search size={15} />} loading={buscando} disabled={!hp.trim()} onClick={buscar}>Buscar</Btn>
                </div>
              </label>
              {erro && <Banner tipo="erro">{erro}</Banner>}
              {busca?.migracao_pendente && <Banner tipo="aviso">Falta rodar o SQL das exceções no Supabase (migration-comissionamento-3-excecoes.sql).</Banner>}
              {busca && busca.vendas.length > 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={lab}>Esse HP tem {busca.vendas.length} registros</span>
                  <Dropdown label="Registro do HP" value={String(sel)} onChange={x => { setSel(Number(x)); setCloserId(''); setConfirmar(false) }} options={busca.vendas.map((x, i) => ({ value: String(i), label: `${dataBR(x.data)} · ${fmtBRL(x.valor)} · ${verticalLabel(x.vertical)}` }))} />
                </div>
              )}
              {v && (
                <div data-v="excecao-venda" style={{ border: '1px solid var(--border)', borderRadius: 14, padding: '14px 16px' }}>
                  <p style={lab}>Dados da venda</p>
                  <div style={{ fontSize: 28, fontWeight: 800, margin: '4px 0 8px', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.valor)}</div>
                  <div className="xc-kv"><span>HP</span><span>{v.transaction_id}</span></div>
                  <div className="xc-kv"><span>Data da venda</span><span>{dataBR(v.data)}</span></div>
                  <div className="xc-kv"><span>Vertical</span><span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 99, background: verticalCor(v.vertical), marginRight: 6 }} />{verticalLabel(v.vertical)}</span></div>
                  <div className="xc-kv"><span>Produto</span><span>{v.produto ?? '—'}</span></div>
                  <div className="xc-kv"><span>Lead</span><span>{v.lead ?? '—'}</span></div>
                  <div className="xc-kv"><span>Vendedor</span><span>{v.closer ?? '—'}</span></div>
                  {v.co_closer && <div className="xc-kv"><span>Co-closer</span><span>{v.co_closer}</span></div>}
                  {v.reembolsada && <div style={{ marginTop: 8 }}><Chip cor="#dc2626">Reembolsada — não pode entrar</Chip></div>}
                  {tipo === 'adicionar' && !v.entra && !v.reembolsada && <div style={{ marginTop: 8 }}><Chip cor="#b45309">{team === 'R1' ? 'Venda fora do Med-Review R1' : team === 'OAO' ? 'Vertical fora do OAO (Anest, Oft, Ortop)' : 'Vertical fora dos times OAO e R1'} — não pode entrar</Chip></div>}
                </div>
              )}
              {busca && busca.excecoes.length > 0 && (
                <div data-v="excecao-ja" style={{ border: '1px dashed var(--border)', borderRadius: 14, padding: '12px 14px' }}>
                  <p style={lab}>Exceções já cadastradas para esta venda</p>
                  {busca.excecoes.map(e => (
                    <div key={e.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 0', fontSize: 13.5 }}>
                      <span><strong>{e.closer ?? 'Closer'}</strong> · {rotuloMes(e.month)} · <em style={{ fontStyle: 'normal', fontWeight: 700, color: e.tipo === 'retirar' ? '#dc2626' : '#16a34a' }}>{e.tipo === 'retirar' ? 'retirada' : 'inclusão'}</em>{e.motivo ? <span style={{ display: 'block', fontSize: 12, color: 'var(--muted-foreground)' }}>{e.motivo}</span> : null}</span>
                      <button type="button" aria-label={`Remover exceção de ${e.closer}`} data-v="excecao-ja-remover" onClick={() => remover(e.id)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#dc2626', display: 'inline-flex' }}><Trash2 size={16} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {v && tipo === 'adicionar' && (
              <motion.div data-v="excecao-destino" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <p style={{ ...lab, marginBottom: 8 }}>Comissão de:</p>
                  <div role="radiogroup" aria-label="Closer" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 8, maxHeight: 300, overflowY: 'auto', paddingRight: 2 }}>
                    {closers.map(c => (
                      <button key={c.id} type="button" role="radio" aria-checked={closerId === c.id} data-v="excecao-closer" onClick={() => setCloserId(c.id)} className="xc-closer">
                        <Avatar name={c.name} src={c.avatar_url} size={34} /><span style={{ flex: 1, minWidth: 0 }}>{c.name}</span>{closerId === c.id && <Check size={16} style={{ color: 'var(--primary)' }} />}
                      </button>
                    ))}
                    {closers.length === 0 && <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Nenhum closer carregado.</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={lab}>Mês de:</span>
                  <Dropdown dataV="excecao-mes" label="Mês de" value={mesDe} onChange={setMesDe} options={meses.map(m => ({ value: m, label: rotuloMes(m) }))} />
                  <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>A venda entra no comissionamento deste mês, com a data original dela.</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 'auto' }}>
                  <Btn data-v="excecao-cancelar" onClick={onClose} disabled={salvando}>Cancelar</Btn>
                  <Btn data-v="excecao-adicionar" variant="primary" icon={<FilePlus2 size={15} />} loading={salvando} disabled={!closerId || bloqueada} onClick={adicionar}>Adicionar ao cálculo</Btn>
                </div>
              </motion.div>
            )}

            {v && tipo === 'retirar' && (
              <motion.div data-v="retirada-destino" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <p style={{ ...lab, marginBottom: 8 }}>Retirar do cálculo de:</p>
                  {parts.length === 0 ? (
                    <Banner tipo="aviso">Ninguém tem essa venda no comissionamento (ela pode ser anterior a novembro/2026, reembolsada ou de uma vertical que não entra). Não há o que retirar.</Banner>
                  ) : (
                    <div role="radiogroup" aria-label="Closer" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
                      {parts.map(c => (
                        <button key={c.user_id} type="button" role="radio" aria-checked={closerId === c.user_id} data-v="retirada-closer" onClick={() => { setCloserId(c.user_id); setConfirmar(false) }} className="xc-closer">
                          <Avatar name={c.name} src={c.avatar_url} size={34} />
                          <span style={{ flex: 1, minWidth: 0 }}>{c.name}<small style={{ display: 'block', fontWeight: 500, color: 'var(--muted-foreground)', fontSize: 11.5 }}>{c.papel === 'co' ? 'co-closer' : 'vendedor principal'} · {c.team}</small></span>
                          {closerId === c.user_id && <Check size={16} style={{ color: 'var(--primary)' }} />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {parts.length > 0 && (<>
                  <div style={{ fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                    A retirada vale no mês da própria venda{escolhido ? <>: <strong style={{ color: 'var(--foreground)' }}>{rotuloMes(escolhido.month)}</strong></> : ''}. Se a venda tem co-closer, ela só sai do closer escolhido.
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={lab}>Motivo (opcional)</span>
                    <input data-v="retirada-motivo" style={inp} maxLength={300} value={motivo} placeholder="Ex.: venda lançada no closer errado" onChange={e => setMotivo(e.target.value)} />
                  </label>
                </>)}
                {confirmar && escolhido && <div data-v="retirada-aviso" role="alert" style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid color-mix(in srgb,#dc2626 35%,var(--border))', background: 'color-mix(in srgb,#dc2626 7%,var(--background))', fontSize: 13.5, lineHeight: 1.5 }}>Confirma retirar <strong>{fmtBRL(v.valor)}</strong> do cálculo de <strong>{escolhido.name}</strong> em {rotuloMes(escolhido.month)}? Dá para desfazer depois pelo extrato.</div>}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 'auto' }}>
                  <Btn data-v="excecao-cancelar" onClick={onClose} disabled={salvando}>Cancelar</Btn>
                  {!confirmar
                    ? <Btn data-v="retirada-retirar" variant="primary" icon={<FileMinus2 size={15} />} disabled={!closerId || v.reembolsada || parts.length === 0} onClick={() => setConfirmar(true)}>Retirar do cálculo</Btn>
                    : <Btn data-v="retirada-confirmar" variant="primary" icon={<FileMinus2 size={15} />} loading={salvando} onClick={retirar}>Confirmar retirada</Btn>}
                </div>
              </motion.div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
