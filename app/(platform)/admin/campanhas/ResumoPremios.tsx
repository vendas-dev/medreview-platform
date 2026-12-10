'use client'
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, Gift, Plus, RotateCcw, Search, Trophy, X } from 'lucide-react'
import { Avatar } from '@/app/(platform)/dashboard/eventos/shared'
import { fmtBRLFull } from '@/lib/telao/format'
import { formatarPremio, resumirPremios, selecionarCampanhas, type CampanhaDatada } from '@/lib/campaigns/resumo'
import { PeriodoFilter } from '@/components/vendas/PeriodoFilter'
import type { Periodo } from '@/lib/vendas/periodo'

type Camp = CampanhaDatada & { finalized_at?: string | null }
const brl = (v: number) => fmtBRLFull(v).replace(/,00$/, '').replace(/ /g, ' ')      // R$ 500 (sem ",00"), mas R$ 500,50 quando tem centavos
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const datas = (a: string | null, b: string | null) => (!a ? '' : !b || a === b ? dm(a) : `${dm(a)} – ${dm(b)}`)
const AMBAR = '#d97706'

const CSS = `
.rs-row{transition:background .15s}.rs-row:hover{background:var(--secondary)}
.rs-ghost{transition:all .15s}.rs-ghost:hover{background:rgba(220,38,38,.09);border-color:rgba(220,38,38,.45);color:#dc2626}
.rs-pick:hover{background:var(--secondary)}
.rs-chev{transition:transform .2s}.rs-chev[data-open="true"]{transform:rotate(180deg)}
.rs-scroll{scrollbar-width:thin}
`
const pill = (bg: string, fg: string): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px', borderRadius: 999, background: bg, color: fg, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' })
const rotulo: React.CSSProperties = { margin: 0, fontSize: 10.5, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }

/** Janela "Resumo": quanto cada closer ganhou somando os prêmios das campanhas do período escolhido.
 *  Cada closer expande para mostrar as campanhas que ele ganhou. Dá para RETIRAR uma campanha da conta e ADICIONAR uma de fora do período. */
export function ResumoPremios<T extends Camp>({ campanhas, periodoInicial, presets, padrao, premioDe, onClose }: {
  campanhas: T[]; periodoInicial: Periodo | null; presets: Periodo[]; padrao: Periodo; premioDe: (c: T) => string; onClose: () => void
}) {
  const [periodo, setPeriodo] = useState<Periodo | null>(periodoInicial)
  const [retiradas, setRetiradas] = useState<Set<string>>(new Set())
  const [adicionadas, setAdicionadas] = useState<Set<string>>(new Set())
  const [picker, setPicker] = useState(false)
  const [busca, setBusca] = useState('')
  const [todos, setTodos] = useState(false)
  const [listaAberta, setListaAberta] = useState(true)
  const [abertos, setAbertos] = useState<Set<string>>(new Set())
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const sel = useMemo(() => selecionarCampanhas(campanhas, periodo, retiradas, adicionadas), [campanhas, periodo, retiradas, adicionadas])
  const linhas = useMemo(() => resumirPremios(sel.contadas, brl), [sel.contadas])
  const totalR = linhas.reduce((s, l) => s + l.dinheiro, 0), qtdProd = linhas.reduce((s, l) => s + l.produtos.reduce((a, p) => a + p.qtd, 0), 0)
  const andamento = sel.contadas.filter(c => c.status === 'published' && !c.finalized_at && c.winners.length > 0).length
  const candidatas = sel.candidatas.filter(c => !busca.trim() || c.name.toLowerCase().includes(busca.trim().toLowerCase()))
  const mexeu = retiradas.size > 0 || adicionadas.size > 0
  const toggle = (set: Set<string>, id: string, on: boolean) => { const n = new Set(set); on ? n.add(id) : n.delete(id); return n }
  const VISIVEIS = 8, mostradas = todos ? linhas : linhas.slice(0, VISIVEIS)
  const escopo = !periodo ? 'Todas as campanhas cadastradas' : periodo.start === periodo.end ? `Campanhas de ${dm(periodo.start)}` : `Campanhas de ${dm(periodo.start)} a ${dm(periodo.end)}`

  return (
    <div data-resumo role="dialog" aria-modal="true" aria-label="Resumo de premiações" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(8,6,20,.62)', backdropFilter: 'blur(6px)', overflowY: 'auto', padding: 'clamp(10px,2vw,28px)' }}>
      <style>{CSS}</style>
      <motion.div initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} style={{ maxWidth: 840, margin: '0 auto', borderRadius: 24, background: 'var(--background)', border: '1px solid var(--border)', boxShadow: '0 30px 80px rgba(0,0,0,.4)', overflow: 'hidden' }}>

        {/* cabeçalho */}
        <header style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '22px 26px', background: 'linear-gradient(135deg, rgba(245,158,11,.16), rgba(168,85,247,.10) 70%, transparent)', borderBottom: '1px solid var(--border)' }}>
          <span style={{ width: 46, height: 46, borderRadius: 14, background: 'linear-gradient(135deg,#f59e0b,#f97316)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 8px 20px -6px rgba(245,158,11,.6)', flex: 'none' }}><Gift size={22} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, letterSpacing: '-.01em', color: 'var(--foreground)' }}>Resumo de premiações</h2>
            <p data-resumo-escopo-txt style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{escopo} · {sel.contadas.length} {sel.contadas.length === 1 ? 'campanha na conta' : 'campanhas na conta'}{andamento > 0 ? ` (${andamento} em andamento)` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" data-resumo-fechar className="rs-row" style={{ width: 36, height: 36, borderRadius: 11, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--foreground)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}><X size={17} /></button>
        </header>

        <div style={{ padding: '22px 26px 26px', display: 'flex', flexDirection: 'column', gap: 22 }}>

          {/* período */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <PeriodoFilter value={periodo} onChange={p => setPeriodo(p)} allowAll presets={presets} padrao={padrao} />
            <p style={{ margin: 0, flex: 1, minWidth: 220, fontSize: 12.5, lineHeight: 1.55, color: 'var(--muted-foreground)' }}>
              Entra a campanha que acontece em <strong style={{ color: 'var(--foreground)' }}>pelo menos um dia</strong> do período, com todos os prêmios dela. Dá para retirar uma ou adicionar outra de fora.
            </p>
          </div>

          {/* números */}
          <div data-resumo-totais style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
            {([
              ['💰', 'Em dinheiro', brl(totalR), 'rgba(34,197,94,.10)', 'rgba(34,197,94,.30)'],
              ['🎁', 'Produtos', String(qtdProd), 'rgba(168,85,247,.10)', 'rgba(168,85,247,.30)'],
              ['🏆', 'Closers premiados', String(linhas.length), 'rgba(245,158,11,.12)', 'rgba(245,158,11,.35)'],
            ] as const).map(([ic, k, v, bg, bd]) => (
              <div key={k} style={{ padding: '14px 16px', borderRadius: 16, background: bg, border: `1px solid ${bd}` }}>
                <p style={{ ...rotulo, display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ fontSize: 14 }}>{ic}</span>{k}</p>
                <p style={{ margin: '6px 0 0', fontSize: 26, fontWeight: 900, letterSpacing: '-.02em', color: 'var(--foreground)', lineHeight: 1 }}>{v}</p>
              </div>
            ))}
          </div>

          {/* campanhas na conta */}
          <section data-resumo-campanhas style={{ borderRadius: 18, border: '1px solid var(--border)', background: 'var(--card)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', flexWrap: 'wrap' }}>
              <button type="button" data-resumo-lista-toggle onClick={() => setListaAberta(a => !a)} style={{ display: 'flex', alignItems: 'center', gap: 8, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: 'var(--foreground)', flex: 1, minWidth: 180, textAlign: 'left' }}>
                <ChevronDown size={16} className="rs-chev" data-open={listaAberta} style={{ color: 'var(--muted-foreground)' }} />
                <span style={{ fontSize: 14, fontWeight: 800 }}>Campanhas na conta</span>
                <span style={pill('var(--secondary)', 'var(--muted-foreground)')}>{sel.contadas.length}</span>
              </button>
              {mexeu && <button type="button" data-resumo-restaurar onClick={() => { setRetiradas(new Set()); setAdicionadas(new Set()) }} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, border: 'none', background: 'transparent', color: 'var(--primary)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}><RotateCcw size={12} />desfazer ajustes</button>}
              {sel.candidatas.length > 0 && (
                <button type="button" data-resumo-add onClick={() => { setPicker(p => !p); setBusca(''); setListaAberta(true) }} className="rs-row"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 10, border: '1px solid var(--border)', background: picker ? 'var(--secondary)' : 'transparent', color: 'var(--foreground)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer' }}><Plus size={14} />Adicionar campanha</button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {listaAberta && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                  {picker && (
                    <div data-resumo-picker style={{ margin: '0 16px 10px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--background)', overflow: 'hidden' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--border)', color: 'var(--muted-foreground)' }}>
                        <Search size={14} /><input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar campanha de fora do período…" style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--foreground)' }} />
                      </label>
                      <div className="rs-scroll" style={{ maxHeight: 200, overflowY: 'auto' }}>
                        {candidatas.map(c => (
                          <button key={c.id} type="button" data-resumo-candidata={c.name} className="rs-pick" onClick={() => { setAdicionadas(a => toggle(a, c.id, true)); setPicker(false) }}
                            style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'var(--foreground)', fontSize: 13 }}>
                            <span style={{ flex: 1, fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                            <span style={{ fontSize: 11.5, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>{datas(c.starts_on, c.ends_on)} · {c.winners.length} {c.winners.length === 1 ? 'ganhador' : 'ganhadores'}</span>
                            <Plus size={14} style={{ color: 'var(--primary)' }} />
                          </button>
                        ))}
                        {candidatas.length === 0 && <p style={{ margin: 0, padding: 14, fontSize: 12.5, color: 'var(--muted-foreground)' }}>Nenhuma campanha encontrada.</p>}
                      </div>
                    </div>
                  )}

                  <div className="rs-scroll" style={{ maxHeight: 252, overflowY: 'auto', borderTop: '1px solid var(--border)' }}>
                    {sel.contadas.map((c, i) => {
                      const emAndamento = c.status === 'published' && !c.finalized_at
                      return (
                        <div key={c.id} data-resumo-camp={c.name} className="rs-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}>
                          <i title={emAndamento ? 'Em andamento' : 'Encerrada'} style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: emAndamento ? '#6366f1' : '#22c55e' }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ margin: 0, fontSize: 13.5, fontWeight: 800, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}
                              {sel.adicionadasIds.has(c.id) && <span data-resumo-tag="adicionada" style={{ ...pill('rgba(99,102,241,.14)', '#6366f1'), marginLeft: 8, fontSize: 10.5 }}>adicionada</span>}
                            </p>
                            <p style={{ margin: '3px 0 0', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <span style={pill('var(--secondary)', 'var(--muted-foreground)')}>{datas(c.starts_on, c.ends_on)}</span>
                              <span style={pill('rgba(245,158,11,.14)', AMBAR)}>🎁 {premioDe(c) || 'sem prêmio'}</span>
                              <span style={{ fontSize: 11.5, color: 'var(--muted-foreground)' }}>{c.winners.length} {c.winners.length === 1 ? 'ganhador' : 'ganhadores'}{emAndamento && c.winners.length > 0 ? ' · em andamento' : ''}</span>
                            </p>
                          </div>
                          <button type="button" data-resumo-retirar={c.name} className="rs-ghost" title="Tirar esta campanha da conta" onClick={() => sel.adicionadasIds.has(c.id) ? setAdicionadas(a => toggle(a, c.id, false)) : setRetiradas(r => toggle(r, c.id, true))}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', color: 'var(--muted-foreground)', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}><X size={13} />Retirar</button>
                        </div>
                      )
                    })}
                    {sel.contadas.length === 0 && <p style={{ margin: 0, padding: 18, fontSize: 13, color: 'var(--muted-foreground)', textAlign: 'center' }}>Nenhuma campanha na conta.</p>}
                  </div>

                  {sel.retiradas.length > 0 && (
                    <div data-resumo-retiradas style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', background: 'var(--secondary)' }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted-foreground)' }}>Retiradas · clique para voltar:</span>
                      {sel.retiradas.map(c => (
                        <button key={c.id} type="button" data-resumo-voltar={c.name} title="Voltar para a conta" onClick={() => setRetiradas(r => toggle(r, c.id, false))}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 10px', borderRadius: 999, border: '1px dashed var(--border)', background: 'var(--card)', color: 'var(--muted-foreground)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', textDecoration: 'line-through' }}>
                          <RotateCcw size={11} />{c.name}
                        </button>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          {/* quem ganhou quanto */}
          <section>
            <p style={{ ...rotulo, display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}><Trophy size={13} />Quanto cada closer ganhou</p>
            {linhas.length === 0 ? (
              <div data-resumo-vazio style={{ padding: '34px 16px', textAlign: 'center', borderRadius: 18, border: '1.5px dashed var(--border)', background: 'var(--card)' }}>
                <p style={{ margin: 0, fontSize: 30 }}>🏁</p>
                <p style={{ margin: '8px 0 0', fontSize: 13.5, color: 'var(--muted-foreground)' }}>Ninguém ganhou prêmio nas campanhas desta conta.</p>
              </div>
            ) : (
              <div style={{ borderRadius: 18, border: '1px solid var(--border)', background: 'var(--card)', overflow: 'hidden' }}>
                {mostradas.map((l, i) => {
                  const on = abertos.has(l.userId)
                  return (
                    <div key={l.userId} data-resumo-closer={l.nome} style={{ borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}>
                      <button type="button" data-resumo-expandir={l.nome} aria-expanded={on} className="rs-row" onClick={() => setAbertos(s => toggle(s, l.userId, !on))}
                        style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '12px 16px', border: 'none', background: on ? 'var(--secondary)' : 'transparent', cursor: 'pointer', textAlign: 'left', color: 'var(--foreground)' }}>
                        <span style={{ width: 26, textAlign: 'center', fontSize: 13, fontWeight: 800, color: 'var(--muted-foreground)', flex: 'none' }}>{i + 1}</span>
                        <Avatar c={{ name: l.nome, avatar_url: l.avatar_url }} size={40} />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 14.5, fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.nome}</strong>
                            {l.team && <span style={pill('var(--secondary)', 'var(--muted-foreground)')}>{l.team}</span>}
                          </span>
                          <span style={{ display: 'block', marginTop: 2, fontSize: 12, color: 'var(--muted-foreground)' }}>{l.premios} {l.premios === 1 ? 'prêmio' : 'prêmios'} em {l.campanhas} {l.campanhas === 1 ? 'campanha' : 'campanhas'} · {l.entregues}/{l.premios} entregues</span>
                        </span>
                        <strong data-resumo-texto style={{ ...pill('rgba(245,158,11,.14)', AMBAR), fontSize: 14, fontWeight: 900, padding: '5px 12px', maxWidth: '45%', whiteSpace: 'normal', textAlign: 'right' }}>{l.texto}</strong>
                        <ChevronDown size={17} className="rs-chev" data-open={on} style={{ color: 'var(--muted-foreground)', flex: 'none' }} />
                      </button>
                      <AnimatePresence initial={false}>
                        {on && (
                          <motion.div data-resumo-ganhos={l.nome} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden', background: 'var(--secondary)' }}>
                            <div style={{ margin: '0 16px 14px 54px', paddingLeft: 14, borderLeft: '3px solid rgba(245,158,11,.5)', display: 'flex', flexDirection: 'column' }}>
                              <p style={{ ...rotulo, margin: '2px 0 6px' }}>Campanhas que {l.nome.split(' ')[0]} ganhou</p>
                              {l.detalhes.map((d, j) => (
                                <div key={d.campanhaId + j} data-resumo-ganho={d.campanha} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderTop: j === 0 ? 'none' : '1px solid var(--border)', flexWrap: 'wrap' }}>
                                  <span style={{ flex: 1, minWidth: 160, fontSize: 13, fontWeight: 700, color: 'var(--foreground)' }}>{d.campanha}{d.starts_on && <span style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 500, color: 'var(--muted-foreground)' }}>{datas(d.starts_on, d.ends_on)}</span>}</span>
                                  <span style={pill('rgba(245,158,11,.14)', AMBAR)}>🎁 {formatarPremio(d.prize, brl) || '—'}</span>
                                  <span style={{ ...pill(d.entregue ? 'rgba(34,197,94,.14)' : 'var(--card)', d.entregue ? '#16a34a' : 'var(--muted-foreground)'), minWidth: 84, justifyContent: 'center' }}>{d.entregue && <Check size={12} />}{d.entregue ? 'entregue' : 'a entregar'}</span>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
                {linhas.length > VISIVEIS && (
                  <button type="button" data-resumo-mais className="rs-row" onClick={() => setTodos(a => !a)} style={{ width: '100%', padding: '12px 16px', border: 'none', borderTop: '1px solid var(--border)', background: 'transparent', color: 'var(--primary)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                    {todos ? 'Mostrar menos' : `Ver todos os ${linhas.length} closers`}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </motion.div>
    </div>
  )
}
