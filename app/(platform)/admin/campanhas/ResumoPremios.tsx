'use client'
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Gift, Plus, RotateCcw, Search, X } from 'lucide-react'
import { Avatar } from '@/app/(platform)/dashboard/eventos/shared'
import { fmtBRLFull } from '@/lib/telao/format'
import { resumirPremios, selecionarCampanhas, type CampanhaDatada } from '@/lib/campaigns/resumo'
import { PeriodoFilter } from '@/components/vendas/PeriodoFilter'
import { type Periodo } from '@/lib/vendas/periodo'
import { Btn } from '@/components/campaigns/ui'

type Camp = CampanhaDatada & { finalized_at?: string | null }
const brl = (v: number) => fmtBRLFull(v).replace(/,00$/, '').replace(/ /g, ' ')      // R$ 500 (sem ",00"), mas R$ 500,50 quando tem centavos
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const datas = (c: Camp) => (c.starts_on === c.ends_on ? dm(c.starts_on) : `${dm(c.starts_on)} – ${dm(c.ends_on)}`)

/** Janela "Resumo": quanto cada closer ganhou, somando os prêmios das campanhas do período escolhido.
 *  Dá pra RETIRAR uma campanha da conta e ADICIONAR uma de fora do período. Dinheiro soma; produto vira "R$ 500 + Produto X". */
export function ResumoPremios<T extends Camp>({ campanhas, periodoInicial, presets, padrao, premioDe, onClose }: {
  campanhas: T[]; periodoInicial: Periodo | null; presets: Periodo[]; padrao: Periodo; premioDe: (c: T) => string; onClose: () => void
}) {
  const [periodo, setPeriodo] = useState<Periodo | null>(periodoInicial)
  const [retiradas, setRetiradas] = useState<Set<string>>(new Set())
  const [adicionadas, setAdicionadas] = useState<Set<string>>(new Set())
  const [picker, setPicker] = useState(false)
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState(false)
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const sel = useMemo(() => selecionarCampanhas(campanhas, periodo, retiradas, adicionadas), [campanhas, periodo, retiradas, adicionadas])
  const linhas = useMemo(() => resumirPremios(sel.contadas, brl), [sel.contadas])
  const totalR = linhas.reduce((s, l) => s + l.dinheiro, 0), qtdProd = linhas.reduce((s, l) => s + l.produtos.reduce((a, p) => a + p.qtd, 0), 0)
  const andamento = sel.contadas.filter(c => c.status === 'published' && !c.finalized_at && c.winners.length > 0).length
  const candidatas = sel.candidatas.filter(c => !busca.trim() || c.name.toLowerCase().includes(busca.trim().toLowerCase()))
  const mexeu = retiradas.size > 0 || adicionadas.size > 0
  const toggle = (set: Set<string>, id: string, on: boolean) => { const n = new Set(set); on ? n.add(id) : n.delete(id); return n }
  const VISIVEIS = 8, mostradas = aberto ? linhas : linhas.slice(0, VISIVEIS)

  return (
    <div data-resumo role="dialog" aria-modal="true" aria-label="Resumo de premiações" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, zIndex: 120, background: 'rgba(8,6,20,.62)', backdropFilter: 'blur(5px)', overflowY: 'auto', padding: 'clamp(10px,2vw,28px)' }}>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 820, margin: '0 auto', borderRadius: 22, background: 'var(--background)', border: '1px solid var(--border)', boxShadow: '0 30px 80px rgba(0,0,0,.4)' }}>
        <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
          <h2 style={{ margin: 0, flex: 1, fontSize: 19, fontWeight: 900, color: 'var(--foreground)', display: 'flex', alignItems: 'center', gap: 9 }}><Gift size={20} style={{ color: '#f59e0b' }} />Resumo de premiações</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" data-resumo-fechar style={{ width: 32, height: 32, borderRadius: 10, border: 'none', background: 'var(--secondary)', color: 'var(--foreground)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} /></button>
        </header>

        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* 1 · período */}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
            <PeriodoFilter value={periodo} onChange={p => setPeriodo(p)} allowAll presets={presets} padrao={padrao} />
            <p data-resumo-escopo-txt style={{ margin: 0, flex: 1, minWidth: 200, fontSize: 12.5, lineHeight: 1.5, color: 'var(--muted-foreground)' }}>
              {periodo ? `Campanhas que acontecem ${periodo.key === 'custom' || periodo.start !== periodo.end ? `de ${dm(periodo.start)} a ${dm(periodo.end)}` : `em ${dm(periodo.start)}`} (ao menos um dia). Os prêmios de cada uma contam por inteiro.` : 'Todas as campanhas cadastradas.'}
            </p>
          </div>

          {/* 2 · campanhas que entram na conta */}
          <section data-resumo-campanhas>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <p style={{ margin: 0, flex: 1, fontSize: 10.5, fontWeight: 900, letterSpacing: '.12em', color: 'var(--muted-foreground)' }}>CAMPANHAS NA CONTA ({sel.contadas.length}){andamento > 0 ? ` · ${andamento} em andamento` : ''}</p>
              {mexeu && <button type="button" data-resumo-restaurar onClick={() => { setRetiradas(new Set()); setAdicionadas(new Set()) }} className="cp-link" style={{ fontSize: 12 }}>desfazer ajustes</button>}
              {sel.candidatas.length > 0 && <Btn size="sm" data-resumo-add onClick={() => { setPicker(p => !p); setBusca('') }}><Plus size={14} />Adicionar campanha</Btn>}
            </div>

            {picker && (
              <div data-resumo-picker style={{ marginBottom: 10, borderRadius: 14, border: '1px solid var(--border)', background: 'var(--card)', overflow: 'hidden' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderBottom: '1px solid var(--border)', color: 'var(--muted-foreground)' }}>
                  <Search size={14} /><input autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar campanha fora do período…" style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13, color: 'var(--foreground)' }} />
                </label>
                <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                  {candidatas.map(c => (
                    <button key={c.id} type="button" data-resumo-candidata={c.name} onClick={() => { setAdicionadas(a => toggle(a, c.id, true)); setPicker(false) }}
                      style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '9px 12px', border: 'none', borderBottom: '1px solid var(--border)', background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'var(--foreground)', fontSize: 13 }}>
                      <span style={{ flex: 1, fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                      <span style={{ fontSize: 11.5, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>{datas(c)} · {c.winners.length} {c.winners.length === 1 ? 'ganhador' : 'ganhadores'}</span>
                      <Plus size={14} style={{ color: 'var(--primary)' }} />
                    </button>
                  ))}
                  {candidatas.length === 0 && <p style={{ margin: 0, padding: 14, fontSize: 12.5, color: 'var(--muted-foreground)' }}>Nenhuma campanha encontrada.</p>}
                </div>
              </div>
            )}

            <div style={{ maxHeight: 250, overflowY: 'auto', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--card)' }}>
              {sel.contadas.map((c, i) => (
                <div key={c.id} data-resumo-camp={c.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}
                      {sel.adicionadasIds.has(c.id) && <span data-resumo-tag="adicionada" style={{ marginLeft: 8, padding: '1px 7px', borderRadius: 999, background: 'rgba(99,102,241,.14)', color: '#6366f1', fontSize: 10.5, fontWeight: 800 }}>adicionada</span>}
                    </p>
                    <p style={{ margin: '1px 0 0', fontSize: 11.5, color: 'var(--muted-foreground)' }}>{datas(c)} · 🎁 {premioDe(c) || 'sem prêmio'} · {c.winners.length} {c.winners.length === 1 ? 'ganhador' : 'ganhadores'}{c.status === 'published' && !c.finalized_at && c.winners.length > 0 ? ' · em andamento' : ''}</p>
                  </div>
                  <button type="button" data-resumo-retirar={c.name} title="Tirar esta campanha da conta" onClick={() => sel.adicionadasIds.has(c.id) ? setAdicionadas(a => toggle(a, c.id, false)) : setRetiradas(r => toggle(r, c.id, true))}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 9, border: '1px solid var(--border)', background: 'transparent', color: '#dc2626', fontSize: 12, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}><X size={13} />Retirar</button>
                </div>
              ))}
              {sel.contadas.length === 0 && <p style={{ margin: 0, padding: 16, fontSize: 12.5, color: 'var(--muted-foreground)', textAlign: 'center' }}>Nenhuma campanha na conta.</p>}
            </div>

            {sel.retiradas.length > 0 && (
              <div data-resumo-retiradas style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, color: 'var(--muted-foreground)' }}>Retiradas:</span>
                {sel.retiradas.map(c => (
                  <button key={c.id} type="button" data-resumo-voltar={c.name} title="Voltar para a conta" onClick={() => setRetiradas(r => toggle(r, c.id, false))}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 999, border: '1px dashed var(--border)', background: 'transparent', color: 'var(--muted-foreground)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', textDecoration: 'line-through' }}>
                    <RotateCcw size={11} />{c.name}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 3 · quem ganhou quanto */}
          <section>
            <p style={{ margin: '0 0 8px', fontSize: 10.5, fontWeight: 900, letterSpacing: '.12em', color: 'var(--muted-foreground)' }}>QUANTO CADA CLOSER GANHOU</p>
            {linhas.length === 0 ? (
              <p data-resumo-vazio style={{ margin: 0, padding: '24px 16px', textAlign: 'center', fontSize: 13, color: 'var(--muted-foreground)', borderRadius: 14, border: '1px dashed var(--border)' }}>Ninguém ganhou prêmio nas campanhas desta conta.</p>
            ) : (
              <div style={{ borderRadius: 14, border: '1px solid var(--border)', background: 'var(--card)', overflow: 'hidden' }}>
                <div data-resumo-totais style={{ display: 'flex', gap: 28, flexWrap: 'wrap', padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--secondary)' }}>
                  {([['Em dinheiro', brl(totalR)], ['Produtos', String(qtdProd)], ['Closers premiados', String(linhas.length)]] as const).map(([k, v]) => (
                    <div key={k}><p style={{ margin: 0, fontSize: 10.5, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{k}</p><p style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 900, color: 'var(--foreground)' }}>{v}</p></div>
                  ))}
                </div>
                {mostradas.map((l, i) => (
                  <div key={l.userId} data-resumo-closer={l.nome} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}>
                    <Avatar c={{ name: l.nome, avatar_url: l.avatar_url }} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--foreground)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.nome}{l.team && <span style={{ marginLeft: 8, padding: '1px 7px', borderRadius: 999, background: 'var(--secondary)', fontSize: 10.5, fontWeight: 800, color: 'var(--muted-foreground)' }}>{l.team}</span>}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--muted-foreground)' }}>{l.premios} {l.premios === 1 ? 'prêmio' : 'prêmios'} · {l.campanhas} {l.campanhas === 1 ? 'campanha' : 'campanhas'} · entregues {l.entregues}/{l.premios}</p>
                    </div>
                    <strong data-resumo-texto style={{ fontSize: 14.5, fontWeight: 900, color: '#d97706', textAlign: 'right', maxWidth: '55%' }}>{l.texto}</strong>
                  </div>
                ))}
                {linhas.length > VISIVEIS && (
                  <button type="button" data-resumo-mais onClick={() => setAberto(a => !a)} style={{ width: '100%', padding: '11px 16px', border: 'none', borderTop: '1px solid var(--border)', background: 'transparent', color: 'var(--primary)', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                    {aberto ? 'Mostrar menos' : `Ver todos os ${linhas.length} closers`}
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
