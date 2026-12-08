'use client'
import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus, Trash2, X } from 'lucide-react'
import { Avatar, Banner, Btn, Skeleton } from '@/components/vendas/ui'
import { api } from '@/lib/vendas/client'
import { fmtBRL, verticalCor, verticalLabel } from '@/lib/vendas/format'
import { corComp, rotuloComp } from './ExtratoModal'
import { CAMPOS_CSS, Dinheiro, Dropdown, Percentual, Texto, num as n, reais, txt } from './Campos'

export { reais }
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`
const VERT_OAO = ['anestreview', 'oftreview', 'ortopreview'] as const
type V = (typeof VERT_OAO)[number]
const VERT = VERT_OAO
type Sal = { cargo: string; nivel: string; subnivel: string; fixo: string; rv: string; faixa: string }
type Tier = { min_global: string; bonus_pct: string; mv: Record<V, string> }
type Closer = { id: string; name: string; ativo: boolean; nivel: string | null; subnivel: number | null }
const vazioMv = (): Record<V, string> => ({ anestreview: '', oftreview: '', ortopreview: '' })

const CSS = `
.cf-card{border:1px solid var(--border);border-radius:16px;background:var(--card,var(--background));padding:20px 22px}
.cf-h{margin:0;font-size:15px;font-weight:700;letter-spacing:-0.005em}
.cf-sub{margin:3px 0 0;font-size:12.5px;color:var(--muted-foreground);line-height:1.45}
.cf-th{font-size:11.5px;font-weight:600;color:var(--muted-foreground);display:flex;align-items:center;gap:6px;white-space:nowrap}
.cf-row{display:grid;gap:10px;align-items:center;padding:7px 0}
.cf-del{border:none;background:transparent;cursor:pointer;color:var(--muted-foreground);width:32px;height:32px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;transition:background .15s,color .15s}
.cf-del:hover{background:color-mix(in srgb,#dc2626 12%,transparent);color:#dc2626}
.cf-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;background:color-mix(in srgb,var(--foreground) 6%,transparent)}
.cf-seg button{padding:7px 14px;border:none;border-radius:9px;background:transparent;color:var(--muted-foreground);font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;transition:background .15s,color .15s}
.cf-seg button[aria-selected=true]{background:var(--background);color:var(--foreground);box-shadow:0 1px 2px rgba(0,0,0,.14)}
.cf-day{width:38px;height:38px;border-radius:11px;border:1px solid transparent;background:transparent;color:var(--foreground);font-family:inherit;font-size:13px;font-weight:600;cursor:pointer;font-variant-numeric:tabular-nums;transition:background .12s,border-color .12s}
.cf-day:hover{border-color:var(--border);background:color-mix(in srgb,var(--foreground) 5%,transparent)}
.cf-day[data-fds=true]{color:var(--muted-foreground);font-weight:500}
.cf-day[aria-pressed=true]{background:var(--primary);color:var(--primary-foreground,#fff);border-color:var(--primary)}
.cf-pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:600;background:color-mix(in srgb,var(--primary) 11%,transparent);color:var(--primary)}
`

function Segmentado<T extends string>({ valor, onChange, itens, dataPrefix }: { valor: T; onChange: (v: T) => void; itens: readonly (readonly [T, string])[]; dataPrefix: string }) {
  return (
    <div role="tablist" className="cf-seg">
      {itens.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={valor === k} data-v={`${dataPrefix}-${k}`} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  )
}
const Cabeca = ({ titulo, sub, right }: { titulo: string; sub?: string; right?: React.ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
    <div style={{ flex: '1 1 300px' }}><h3 className="cf-h">{titulo}</h3>{sub && <p className="cf-sub">{sub}</p>}</div>{right}
  </div>
)
const Rotulo = ({ children, cor }: { children: React.ReactNode; cor?: string }) => <span className="cf-th">{cor && <i style={{ width: 8, height: 8, borderRadius: 99, background: cor }} />}{children}</span>

/** Calendário do mês: clique no dia para marcá-lo como feriado (conta como dia não útil). Fins de semana já contam sozinhos. */
function Calendario({ mes, marcados, onToggle }: { mes: string; marcados: string[]; onToggle: (d: string) => void }) {
  const [y, m] = mes.split('-').map(Number), dias = new Date(Date.UTC(y, m, 0)).getUTCDate(), inicio = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  return (
    <div data-v="calendario" style={{ display: 'inline-grid', gridTemplateColumns: 'repeat(7, 38px)', gap: 4 }}>
      {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <span key={i} className="cf-th" style={{ justifyContent: 'center', height: 24, fontSize: 11 }}>{d}</span>)}
      {Array.from({ length: inicio }, (_, i) => <span key={`v${i}`} />)}
      {Array.from({ length: dias }, (_, i) => {
        const d = `${mes}-${String(i + 1).padStart(2, '0')}`, wd = (inicio + i) % 7, on = marcados.includes(d)
        return <button key={d} type="button" className="cf-day" data-v="feriado-dia" data-date={d} data-fds={wd === 0 || wd === 6} aria-pressed={on} aria-label={`${i + 1} de ${rotuloMes(mes)}${on ? ' (feriado)' : ''}`} onClick={() => onToggle(d)}>{i + 1}</button>
      })}
    </div>
  )
}

/** Popup do superadmin: aba Salários (tabela de cargos + enquadramento dos closers) e aba Configurações gerais (pesos, fim de semana/feriados, rampagem e degraus). Vale para o mês aberto. */
export function ConfigModal({ mes, onClose, onSaved }: { mes: string; onClose: () => void; onSaved: () => void }) {
  const [team, setTeam] = useState<'OAO' | 'R1'>('OAO')                     // a configuração é geral: o time se escolhe aqui dentro, não no filtro da tela
  const r1 = team === 'R1', COMPS: readonly string[] = r1 ? ['medreview', 'embaixadores'] : VERT_OAO
  const [aba, setAba] = useState<'salarios' | 'gerais'>('salarios'); const [embAtivo, setEmbAtivo] = useState(false); const [embAtt, setEmbAtt] = useState<Record<string, string>>({})
  const [carregando, setCarregando] = useState(true); const [erro, setErro] = useState<string | null>(null); const [salvando, setSalvando] = useState(false)
  const [origem, setOrigem] = useState<{ cfg: string | null; sal: string | null }>({ cfg: null, sal: null })
  const [sal, setSal] = useState<Sal[]>([]); const [closers, setClosers] = useState<Closer[]>([]); const [niveis, setNiveis] = useState<Record<string, string>>({})
  const [pesos, setPesos] = useState<Record<string, string>>(r1 ? { medreview: '60', embaixadores: '40' } : { anestreview: '40', oftreview: '40', ortopreview: '20' }); const [fds, setFds] = useState('10'); const [divisor, setDivisor] = useState('2')
  const [feriados, setFeriados] = useState<string[]>([]); const [tiers, setTiers] = useState<Tier[]>([])

  useEffect(() => {
    let vivo = true
    ;(async () => {
      setCarregando(true); setErro(null)
      const r = await api<any>(`/api/admin/comissionamento/config?month=${mes}&team=${team}`)
      if (!vivo) return
      setCarregando(false)
      if (!r.ok) { setErro(r.error ?? 'Erro ao carregar.'); return }
      const d = r.data
      setOrigem({ cfg: d.config_origem, sal: d.salarios_origem })
      setSal(d.salarios.map((s: any) => ({ cargo: s.cargo, nivel: s.nivel, subnivel: String(s.subnivel), fixo: reais(s.fixo), rv: reais(s.rv), faixa: txt(s.faixa) })))
      setClosers(d.closers); setNiveis(Object.fromEntries(d.closers.filter((c: Closer) => c.nivel).map((c: Closer) => [c.id, `${c.nivel}|${c.subnivel}`])))
      setPesos(Object.fromEntries(COMPS.map(v => [v, txt(d.config.weights[v])]))); setEmbAtivo(d.config.emb?.ativo === true); setEmbAtt(Object.fromEntries(Object.entries((d.config.emb?.att ?? {}) as Record<string, number>).map(([k, v]) => [k, txt(v)]))); setFds(txt(d.config.weekend_pct)); setDivisor(txt(d.config.ramp_divisor))
      setFeriados(d.config.holidays)
      setTiers(d.config.tiers.map((t: any) => ({ min_global: txt(t.min_global), bonus_pct: txt(t.bonus_pct), mv: Object.fromEntries(VERT.map(v => [v, txt(t.min_vertical?.[v])])) as Record<V, string> })))
    })()
    return () => { vivo = false }
  }, [mes, team])
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !salvando) onClose() }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [onClose, salvando])

  const somaPesos = COMPS.reduce((s, v) => s + (n(pesos[v]) || 0), 0), pesosOk = Math.abs(somaPesos - 100) < 0.001
  const opcoesNivel = useMemo(() => [{ value: '', label: 'Sem enquadramento' }, ...sal.filter(s => s.nivel.trim() && Number(s.subnivel) >= 1).map(s => ({ value: `${s.nivel.trim()}|${Number(s.subnivel)}`, label: `${s.nivel.trim()} · Sub ${Number(s.subnivel)}`, sub: s.cargo }))], [sal])
  const setS = (i: number, k: keyof Sal, v: string) => setSal(l => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const setT = (i: number, k: 'min_global' | 'bonus_pct', v: string) => setTiers(l => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const setTV = (i: number, v: V, x: string) => setTiers(l => l.map((t, j) => (j === i ? { ...t, mv: { ...t.mv, [v]: x } } : t)))
  const toggleFeriado = (d: string) => setFeriados(f => (f.includes(d) ? f.filter(x => x !== d) : [...f, d].sort()))

  async function salvar() {
    setErro(null)
    if (!pesosOk) { setAba('gerais'); setErro('Os pesos das verticais precisam somar 100%.'); return }
    const body = {
      month: mes, team,
      config: {
        weights: Object.fromEntries(COMPS.map(v => [v, n(pesos[v])])), ...(r1 ? { emb: { ativo: embAtivo, att: Object.fromEntries(Object.entries(embAtt).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, n(v)])) } } : {}), weekend_pct: n(fds), ramp_divisor: n(divisor), holidays: feriados,
        tiers: tiers.map(t => ({ min_global: n(t.min_global), bonus_pct: n(t.bonus_pct), ...(r1 ? {} : { min_vertical: Object.fromEntries(VERT.map(v => [v, t.mv[v].trim() === '' ? null : n(t.mv[v])])) }) })),
      },
      salarios: sal.map(s => ({ cargo: s.cargo, nivel: s.nivel, subnivel: Number(s.subnivel), fixo: n(s.fixo), rv: n(s.rv), faixa: s.faixa.trim() === '' ? null : n(s.faixa) })),
      levels: closers.map(c => { const [nv, sb] = (niveis[c.id] ?? '').split('|'); return { user_id: c.id, nivel: nv ?? '', subnivel: sb ? Number(sb) : 0 } }).filter(l => l.nivel),
    }
    setSalvando(true)
    const r = await api('/api/admin/comissionamento/config', { method: 'PUT', body })
    setSalvando(false)
    if (!r.ok) { setErro(r.error ?? 'Não foi possível salvar.'); return }
    onSaved()
  }

  const colSal = 'minmax(180px,2.2fr) 70px 80px minmax(130px,1fr) minmax(130px,1fr) 96px minmax(110px,0.9fr) 32px'
  const colOAO = 'minmax(120px,1.1fr) minmax(100px,1fr) repeat(3, minmax(100px,1fr)) 32px'
  return (
    <AnimatePresence>
      <motion.div data-v="config-modal" role="dialog" aria-modal="true" aria-label={`Configurações do comissionamento ${team}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onMouseDown={e => { if (e.target === e.currentTarget && !salvando) onClose() }}
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(8,10,20,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <style>{CAMPOS_CSS}{CSS}</style>
        <motion.div initial={{ y: 14, scale: 0.98 }} animate={{ y: 0, scale: 1 }} style={{ width: 'min(1040px, 100%)', maxHeight: '93vh', display: 'flex', flexDirection: 'column', overflow: 'hidden', background: 'var(--background)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 20, boxShadow: '0 30px 80px -20px rgba(0,0,0,.5)' }}>
          <header style={{ display: 'flex', alignItems: 'flex-start', gap: 14, padding: '20px 26px 0' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700, letterSpacing: '-0.01em' }}>Configurações do comissionamento</h2>
              <p className="cf-sub">Valem para <strong>{rotuloMes(mes)}</strong>. O que ainda não foi definido neste mês vem do último mês configurado{origem.sal && origem.sal !== mes ? ` (${rotuloMes(origem.sal)})` : ''}; ao salvar, fica definido para este mês.</p>
            </div>
            <Segmentado valor={team} onChange={t => { if (!salvando && t !== team) { setErro(null); setTeam(t) } }} dataPrefix="cfg-time" itens={[['OAO', 'Time OAO'], ['R1', 'Time R1']] as const} />
            <button type="button" aria-label="Fechar" onClick={onClose} disabled={salvando} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--muted-foreground)', display: 'inline-flex' }}><X size={22} /></button>
          </header>
          <div style={{ padding: '16px 26px 0', borderBottom: '1px solid var(--border)' }}>
            <div role="tablist" style={{ display: 'flex', gap: 22 }}>
              {([['salarios', 'Salários'], ['gerais', 'Configurações gerais']] as const).map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={aba === k} data-v={`aba-${k}`} onClick={() => setAba(k)}
                  style={{ padding: '8px 2px 12px', border: 'none', borderBottom: `2px solid ${aba === k ? 'var(--primary)' : 'transparent'}`, marginBottom: -1, background: 'transparent', color: aba === k ? 'var(--foreground)' : 'var(--muted-foreground)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>
              ))}
            </div>
          </div>
          <div style={{ padding: '20px 26px 26px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
            {erro && <Banner tipo="erro">{erro}</Banner>}
            {carregando ? <Skeleton linhas={4} /> : aba === 'salarios' ? (
              <>
                <section data-v="tab-salarios" className="cf-card">
                  <Cabeca titulo="Tabela de cargos" sub="Fixo e variável de referência de cada nível e subnível. A tabela é a mesma para OAO e R1. O total mensal (fixo + RV) é calculado ao lado." />
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ minWidth: 900 }}>
                      <div className="cf-row" style={{ gridTemplateColumns: colSal, paddingTop: 0 }}>
                        <Rotulo>Cargo</Rotulo><Rotulo>Nível</Rotulo><Rotulo>Subnível</Rotulo><Rotulo>Fixo</Rotulo><Rotulo>RV de referência</Rotulo><Rotulo>Faixa</Rotulo><Rotulo>Fixo + RV</Rotulo><span />
                      </div>
                      {sal.map((s, i) => (
                        <div key={i} data-v="sal-linha" className="cf-row" style={{ gridTemplateColumns: colSal }}>
                          <Texto label="Cargo" value={s.cargo} onChange={v => setS(i, 'cargo', v)} />
                          <Texto label="Nível" upper value={s.nivel} onChange={v => setS(i, 'nivel', v)} />
                          <Texto label="Subnível" digits value={s.subnivel} onChange={v => setS(i, 'subnivel', v)} />
                          <Dinheiro label="Fixo" value={s.fixo} onChange={v => setS(i, 'fixo', v)} />
                          <Dinheiro label="RV de referência" value={s.rv} onChange={v => setS(i, 'rv', v)} />
                          <Percentual label="Faixa" value={s.faixa} onChange={v => setS(i, 'faixa', v)} />
                          <span data-v="sal-total" style={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL((n(s.fixo) || 0) + (n(s.rv) || 0))}</span>
                          <button type="button" className="cf-del" aria-label="Remover linha" onClick={() => setSal(l => l.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 10 }}><Btn data-v="sal-add" size="sm" icon={<Plus size={14} />} onClick={() => setSal(l => [...l, { cargo: l[l.length - 1]?.cargo ?? '', nivel: l[l.length - 1]?.nivel ?? '', subnivel: String((Number(l[l.length - 1]?.subnivel) || 0) + 1), fixo: '', rv: '', faixa: '' }])}>Adicionar nível/subnível</Btn></div>
                </section>
                <section data-v="tab-enquadramento" className="cf-card">
                  <Cabeca titulo="Enquadramento dos closers" sub="Em qual nível e subnível cada closer está neste mês." />
                  {closers.map(c => (
                    <div key={c.id} data-v="enq-linha" className="cf-row" style={{ gridTemplateColumns: 'minmax(180px,1fr) minmax(240px,1.6fr)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}><Avatar name={c.name} size={30} />{c.name}{!c.ativo && <em style={{ fontWeight: 400, color: 'var(--muted-foreground)' }}>· inativo</em>}</span>
                      <Dropdown label={`Nível de ${c.name}`} value={niveis[c.id] ?? ''} options={opcoesNivel} onChange={v => setNiveis(m => ({ ...m, [c.id]: v }))} />
                    </div>
                  ))}
                </section>
              </>
            ) : (
              <div data-v="tab-gerais" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <section className="cf-card">
                  <Cabeca titulo={r1 ? 'Pesos da variável' : 'Peso de cada vertical'} sub={r1 ? 'O R1 combina Inbound (vendas de Med-Review R1) e Embaixadores certificados. Sem programa de embaixadores, o Inbound vale 100% da variável.' : 'Como a variável do OAO é dividida entre as verticais. Precisa somar 100%.'}
                    right={<span data-v="soma-pesos" style={{ fontSize: 13, fontWeight: 700, color: pesosOk ? '#16a34a' : '#dc2626' }}>Soma: {somaPesos}% {pesosOk ? '✓' : '(precisa ser 100%)'}</span>} />
                  {r1 && (
                    <label data-v="emb-toggle" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 12, marginBottom: 14, cursor: 'pointer' }}>
                      <input type="checkbox" role="switch" aria-label="Programa de embaixadores ativo" data-v="emb-ativo" checked={embAtivo} onChange={e => setEmbAtivo(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--primary)' }} />
                      <span style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>Programa de embaixadores ativo neste mês</strong><span className="cf-sub" style={{ display: 'block' }}>{embAtivo ? 'A variável usa os pesos abaixo (Inbound + Embaixadores).' : 'Desligado: a comissão considera 100% das vendas de Med-Review R1 (Inbound).'}</span></span>
                    </label>
                  )}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, opacity: r1 && !embAtivo ? 0.5 : 1 }}>
                    {COMPS.map(v => (
                      <div key={v} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                        <Rotulo cor={corComp(v)}>{rotuloComp(v)}</Rotulo>
                        <Percentual label={`Peso ${rotuloComp(v)}`} dataV={`peso-${v}`} value={pesos[v]} onChange={x => { setErro(null); setPesos(p => ({ ...p, [v]: x })) }} />
                      </div>
                    ))}
                  </div>
                </section>

                {r1 && embAtivo && (
                  <section data-v="emb-atingimento" className="cf-card">
                    <Cabeca titulo="Atingimento de Embaixadores" sub={`Percentual de atingimento remunerável de Embaixadores de cada closer em ${rotuloMes(mes)}. Comissão de Embaixadores = variável de Embaixadores × este percentual. Vale só para este mês.`} />
                    {closers.filter(c => c.ativo).map(c => (
                      <div key={c.id} data-v="emb-linha" className="cf-row" style={{ gridTemplateColumns: 'minmax(180px,1fr) 160px' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}><Avatar name={c.name} size={30} />{c.name}</span>
                        <Percentual label={`Embaixadores de ${c.name}`} placeholder="0" value={embAtt[c.id] ?? ''} onChange={v => setEmbAtt(m => ({ ...m, [c.id]: v }))} />
                      </div>
                    ))}
                  </section>
                )}

                <section className="cf-card">
                  <Cabeca titulo="Fim de semana, feriados e rampagem" />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}><Rotulo>Acelerador de fim de semana e feriado</Rotulo><Percentual label="Acelerador de fim de semana" dataV="cfg-fds" value={fds} onChange={setFds} /></div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}><Rotulo>Rampagem: variável de referência dividida por</Rotulo>
                      <div className="cp-field"><span className="pre">÷</span><input aria-label="Divisor da rampagem" data-v="cfg-divisor" inputMode="decimal" value={divisor} onChange={e => setDivisor(e.target.value.replace(/[^\d,]/g, ''))} /></div>
                    </div>
                  </div>
                  <div style={{ marginTop: 22, display: 'flex', gap: 28, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <div>
                      <h4 className="cf-h" style={{ fontSize: 13.5, marginBottom: 2 }}>Feriados de {rotuloMes(mes)}</h4>
                      <p className="cf-sub" style={{ marginBottom: 10, maxWidth: 300 }}>Clique nos dias para marcar. Contam como dia não útil, igual ao fim de semana.</p>
                      <Calendario mes={mes} marcados={feriados} onToggle={toggleFeriado} />
                    </div>
                    <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                      <Rotulo>Marcados</Rotulo>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        {feriados.map(d => <span key={d} data-v="feriado-chip" className="cf-pill">{d.slice(8)}/{d.slice(5, 7)}</span>)}
                        {feriados.length === 0 && <span className="cf-sub" style={{ margin: 0 }}>Nenhum feriado neste mês.</span>}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="cf-card">
                  <Cabeca titulo="Aceleradores de atingimento" sub="Vale o degrau mais alto alcançado (não somam). O bônus incide sobre a variável mensal." />
                  {!r1 ? (
                    <div data-v="degraus-oao">
                      <p className="cf-sub" style={{ margin: '0 0 12px' }}>Além do atingimento da meta total, cada degrau pode exigir um mínimo <strong>por vertical</strong> (ex.: 80% em Anest, 80% em Oft e 100% em Ortop). Deixe vazio para não exigir naquela vertical.</p>
                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ minWidth: 700 }}>
                          <div className="cf-row" style={{ gridTemplateColumns: colOAO, paddingTop: 0 }}>
                            <Rotulo>A partir de (% da meta)</Rotulo><Rotulo>Bônus</Rotulo>{VERT.map(v => <Rotulo key={v} cor={verticalCor(v)}>Mín. {verticalLabel(v)}</Rotulo>)}<span />
                          </div>
                          {tiers.map((t, i) => (
                            <div key={i} data-v="degrau" className="cf-row" style={{ gridTemplateColumns: colOAO }}>
                              <Percentual label="A partir de" value={t.min_global} onChange={v => setT(i, 'min_global', v)} />
                              <Percentual label="Bônus" value={t.bonus_pct} onChange={v => setT(i, 'bonus_pct', v)} />
                              {VERT.map(v => <Percentual key={v} label={`Mínimo em ${verticalLabel(v)}`} placeholder="—" value={t.mv[v]} onChange={x => setTV(i, v, x)} />)}
                              <button type="button" className="cf-del" aria-label="Remover degrau" onClick={() => setTiers(l => l.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div style={{ marginTop: 10 }}><Btn data-v="degrau-add" size="sm" icon={<Plus size={14} />} onClick={() => setTiers(l => [...l, { min_global: '', bonus_pct: '', mv: vazioMv() }])}>Adicionar degrau</Btn></div>
                    </div>
                  ) : (
                    <div data-v="degraus-r1">
                      <p className="cf-sub" style={{ margin: '0 0 12px' }}>No R1 o degrau depende do atingimento da meta de Inbound (vendas de Med-Review R1).</p>
                      <div style={{ maxWidth: 520 }}>
                        <div className="cf-row" style={{ gridTemplateColumns: '1fr 1fr 32px', paddingTop: 0 }}><Rotulo>A partir de (% da meta)</Rotulo><Rotulo>Bônus</Rotulo><span /></div>
                        {tiers.map((t, i) => (
                          <div key={i} data-v="degrau" className="cf-row" style={{ gridTemplateColumns: '1fr 1fr 32px' }}>
                            <Percentual label="A partir de" value={t.min_global} onChange={v => setT(i, 'min_global', v)} />
                            <Percentual label="Bônus" value={t.bonus_pct} onChange={v => setT(i, 'bonus_pct', v)} />
                            <button type="button" className="cf-del" aria-label="Remover degrau" onClick={() => setTiers(l => l.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
                          </div>
                        ))}
                      </div>
                      <div style={{ marginTop: 10 }}><Btn data-v="degrau-add" size="sm" icon={<Plus size={14} />} onClick={() => setTiers(l => [...l, { min_global: '', bonus_pct: '', mv: vazioMv() }])}>Adicionar degrau</Btn></div>
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
          <footer style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, padding: '14px 26px', borderTop: '1px solid var(--border)' }}>
            <span className="cf-sub" style={{ flex: 1, margin: 0 }}>Ao salvar, o comissionamento de {rotuloMes(mes)} é recalculado.</span>
            <Btn data-v="config-cancelar" onClick={onClose} disabled={salvando}>Cancelar</Btn>
            <Btn data-v="config-salvar" variant="primary" loading={salvando} disabled={carregando} onClick={salvar}>Salvar para {rotuloMes(mes)}</Btn>
          </footer>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
