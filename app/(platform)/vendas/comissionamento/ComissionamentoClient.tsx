'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, Coins, Settings2, Target, Users, UsersRound, Wallet, TrendingUp, Banknote, CalendarDays, Info, FileText, Download, FilePlus2 } from 'lucide-react'
import { Avatar, Banner, Btn, Chip, EmptyState, FilterBar, Kpi, PageHeader, Select, Skeleton, Switch, TeamBadge, VendasStyle } from '@/components/vendas/ui'
import { api, qs } from '@/lib/vendas/client'
import { fmtBRL, teamCor, verticalCor, verticalLabel } from '@/lib/vendas/format'
import { ConfigModal } from './ConfigModal'
import { corComp, rotuloComp, ExtratoModal, type ExcecaoItem, type LinhaExtrato, type PorVerticalExtrato } from './ExtratoModal'
import { ExcecaoModal } from './ExcecaoModal'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`
const mesAtual = () => { const m = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7); return m < '2026-11' ? '2026-11' : m }
/** O comissionamento só existe a partir de novembro/2026: o filtro lista de novembro/2026 até o mês atual (mais recente primeiro). */
export const MES_INICIAL = '2026-11'
const mesesDisponiveis = () => {
  const out: string[] = []; const fim = mesAtual() < MES_INICIAL ? MES_INICIAL : mesAtual()
  let [y, m] = fim.split('-').map(Number)
  for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; out.push(k); if (k <= MES_INICIAL) break; m--; if (m === 0) { m = 12; y-- } }
  return out
}
const pct = (x: number) => `${Math.round(x * 100 + 1e-9)}%`
const VERT_OAO = ['anestreview', 'oftreview', 'ortopreview']
const TIMES = [{ value: 'TODOS', label: 'Todos os times' }, { value: 'OAO', label: 'Time OAO' }, { value: 'R1', label: 'Time R1' }]

export interface CloserCom {
  id: string; team?: string; weekend_pct?: number; ramp_divisor?: number; name: string; avatar_url: string | null; ativo: boolean; cargo: string | null; nivel: string | null; subnivel: number | null; rv_ref: number; ramp: boolean
  metas: Record<string, number>; meta_total: number; vendas: number; avisos: string[]
  fat: Record<string, number>; fatTotal: number; foraDasVerticais: number; att: Record<string, number>; attGlobal: number
  variavelBase: number; variavelMensal: number; fds: { vendas: number; fat: Record<string, number>; parcela: number; acelerador: number }
  tier: { aplicado: { min_global: number; bonus_pct: number; min_vertical: Record<string, number | null> } | null; pct: number; bonus: number; barrado: string | null }
  linhas: LinhaExtrato[]; porVertical: PorVerticalExtrato[]; excecoes: ExcecaoItem[]; retiradas?: { vendas: number; valor: number }
  rvFinal: number; fixo: number; total: number
}
interface Resposta { elegivel: boolean; mensagem?: string; month: string; team: string; componentes?: string[]; config: { weights: Record<string, number>; weekend_pct: number; ramp_divisor?: number; holidays: string[]; tiers: any[] } | null; config_origem: string | null; dias_uteis: number | null; closers: CloserCom[]; totais: { fat: number; rv_final: number; fixo: number; total: number }; truncated: boolean }

function Linha({ k, v, forte, cor }: { k: string; v: string; forte?: boolean; cor?: string }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', fontSize: 13, fontWeight: forte ? 800 : 500, color: cor ?? 'var(--foreground)' }}><span style={{ color: forte ? undefined : 'var(--muted-foreground)' }}>{k}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{v}</span></div>
}

function CartaoCloser({ c, aberto, onToggle, onExtrato, comps, time }: { c: CloserCom; aberto: boolean; onToggle: () => void; onExtrato: () => void; comps: string[]; time: string }) {
  return (
    <div data-v="closer-card" data-id={c.id} className="vd-card" style={{ overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
      <button type="button" data-v="closer-abrir" aria-expanded={aberto} onClick={onToggle} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', color: 'var(--foreground)', flexWrap: 'wrap' }}>
        <Avatar name={c.name} src={c.avatar_url} size={46} />
        <span style={{ flex: 1, minWidth: 200 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong data-v="closer-nome" style={{ fontSize: 16 }}>{c.name}</strong><TeamBadge team={time} />
            {c.nivel && <Chip cor="#6366f1">{c.nivel} · Sub {c.subnivel}</Chip>}
            {c.ramp && <Chip cor="#b45309" icon={<TrendingUp size={12} />}>Rampagem</Chip>}
            {!c.ativo && <Chip cor="#94a3b8">Inativo</Chip>}
            {c.tier.aplicado && <Chip cor="#16a34a">Acelerador +{c.tier.pct}%</Chip>}
          </span>
          <span style={{ display: 'block', marginTop: 4, fontSize: 12.5, color: 'var(--muted-foreground)' }}>{c.cargo ?? 'Sem enquadramento'} · {c.vendas} venda{c.vendas === 1 ? '' : 's'} · {pct(c.attGlobal)} da meta</span>
        </span>
        <span style={{ textAlign: 'right' }}>
          <span style={{ display: 'block', fontSize: 11, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Remuneração do mês</span>
          <strong data-v="closer-total" style={{ fontSize: 22, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(c.total)}</strong>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--muted-foreground)' }}>variável {fmtBRL(c.rvFinal)}</span>
        </span>
        <ChevronDown size={18} style={{ color: 'var(--muted-foreground)', transform: aberto ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      <button type="button" data-v="closer-extrato" title="Extrato detalhado da comissão" aria-label={`Extrato de comissão de ${c.name}`} onClick={onExtrato} style={{ margin: '0 16px 0 0', width: 36, height: 36, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', color: 'var(--primary)' }}><FileText size={17} /></button>
      </div>
      {c.avisos.length > 0 && <div data-v="closer-avisos" style={{ padding: '0 20px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>{c.avisos.map(a => <span key={a} style={{ fontSize: 12.5, color: '#b45309', display: 'flex', gap: 6, alignItems: 'center' }}><Info size={13} />{a}</span>)}</div>}
      {aberto && (
        <div data-v="closer-detalhe" style={{ borderTop: '1px solid var(--border)', padding: '18px 20px 22px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 28 }}>
          <div>
            <p style={{ margin: '0 0 8px', fontSize: 11.5, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{time === 'R1' ? 'Atingimento por componente' : 'Atingimento por vertical'}</p>
            {comps.map(v => {
              const man = !!c.porVertical?.find(x => x.vertical === v)?.manual, meta = c.metas[v] || 0, att = c.att[v] || 0, bateu = att >= 1
              return (
                <div key={v} data-v={`vert-${v}`} style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13.5, fontWeight: 700 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}><i style={{ width: 8, height: 8, borderRadius: 99, background: corComp(v) }} />{rotuloComp(v)}<em style={{ fontWeight: 500, fontStyle: 'normal', color: 'var(--muted-foreground)', fontSize: 12 }}>peso {c.porVertical?.find(x => x.vertical === v)?.peso ?? 0}%</em></span>
                    <span data-v={`vert-${v}-pct`} style={{ color: bateu ? '#16a34a' : 'var(--foreground)' }}>{man || meta > 0 ? pct(att) : 'sem meta'}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--muted-foreground)', marginTop: 2 }}>{man ? 'atingimento remunerável informado' : `${fmtBRL(c.fat[v] || 0)} de ${fmtBRL(meta)}`}</div>
                </div>
              )
            })}
            <Linha k="Atingimento global (informativo)" v={`${pct(c.attGlobal)} · ${fmtBRL(c.fatTotal)} de ${fmtBRL(c.meta_total)}`} />
            {c.foraDasVerticais > 0 && <Linha k="Vendas fora do cálculo do time (não entram)" v={fmtBRL(c.foraDasVerticais)} />}
          </div>
          <div data-v="closer-conta">
            <p style={{ margin: '0 0 8px', fontSize: 11.5, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Como chegou no valor</p>
            <Linha k={`Variável de referência (${c.nivel ?? '—'} · Sub ${c.subnivel ?? '—'})`} v={fmtBRL(c.rv_ref)} />
            {c.ramp
              ? <Linha k="Variável em rampagem (referência ÷ 2)" v={fmtBRL(c.variavelMensal)} />
              : <Linha k="Variável mensal (ponderada pelos pesos)" v={fmtBRL(c.variavelMensal)} />}
            <Linha k={`Fim de semana/feriado: ${c.fds.vendas} venda${c.fds.vendas === 1 ? '' : 's'} · parcela ${fmtBRL(c.fds.parcela)}`} v={`+ ${fmtBRL(c.fds.acelerador)}`} />
            <Linha k={c.tier.aplicado ? `Acelerador de atingimento (${c.tier.aplicado.min_global}% da meta · +${c.tier.pct}%)` : 'Acelerador de atingimento'} v={`+ ${fmtBRL(c.tier.bonus)}`} />
            {c.tier.barrado && !c.tier.aplicado && <p style={{ margin: '2px 0 6px', fontSize: 12, color: '#b45309' }}>{c.tier.barrado}.</p>}
            {c.ramp && <p style={{ margin: '2px 0 6px', fontSize: 12, color: 'var(--muted-foreground)' }}>Em rampagem não há aceleradores.</p>}
            <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6 }}>
              <Linha k="RV final" v={fmtBRL(c.rvFinal)} forte />
              <Linha k="Fixo" v={fmtBRL(c.fixo)} />
              <Linha k="Remuneração total" v={fmtBRL(c.total)} forte cor="#16a34a" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function ComissionamentoClient({ isSuper, team }: { isSuper: boolean; team: string | null }) {
  const [time, setTime] = useState(isSuper ? 'TODOS' : (team ?? '').toUpperCase() === 'R1' ? 'R1' : 'OAO'); const [mes, setMes] = useState(mesAtual()); const [closerId, setCloserId] = useState('todos'); const [situacao, setSituacao] = useState('todas'); const [inativos, setInativos] = useState(false)
  const [res, setRes] = useState<Resposta | null>(null); const [carregando, setCarregando] = useState(true); const [erro, setErro] = useState<{ msg: string; migracao: boolean } | null>(null)
  const [aberto, setAberto] = useState<Set<string>>(new Set()); const [config, setConfig] = useState(false); const [aviso, setAviso] = useState<string | null>(null); const [extrato, setExtrato] = useState<string | null>(null); const [excecao, setExcecao] = useState(false)
  const [todos, setTodos] = useState<{ id: string; name: string; avatar_url: string | null }[]>([])

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true); setErro(null)
    const r = await api<Resposta>('/api/comissionamento' + qs({ month: mes, team: time, closerId: closerId === 'todos' ? '' : closerId, inativos: isSuper && inativos }))
    setCarregando(false)
    if (!r.ok) { setErro({ msg: r.error ?? 'Erro ao carregar.', migracao: !!r.migracao }); if (!silencioso) setRes(null); return }
    setRes(r.data)
    if (isSuper && closerId === 'todos') setTodos(r.data!.closers.map(c => ({ id: c.id, name: c.name, avatar_url: c.avatar_url })))
  }, [mes, time, closerId, inativos, isSuper])
  useEffect(() => { carregar() }, [carregar])

  const filtroAtivo = mes !== mesAtual() || (isSuper && time !== 'TODOS') || closerId !== 'todos' || situacao !== 'todas' || inativos
  const limpar = () => { setTime(isSuper ? 'TODOS' : time); setMes(mesAtual()); setCloserId('todos'); setSituacao('todas'); setInativos(false) }
  const lista = useMemo(() => (res?.closers ?? []).filter(c => situacao === 'todas' ? true : situacao === 'rampagem' ? c.ramp : situacao === 'acelerador' ? !!c.tier.aplicado : situacao === 'fds' ? c.fds.acelerador > 0 : c.avisos.length > 0), [res, situacao])
  const tot = useMemo(() => ({ fat: lista.reduce((s, c) => s + c.fatTotal, 0), rv: lista.reduce((s, c) => s + c.rvFinal, 0), fixo: lista.reduce((s, c) => s + c.fixo, 0), total: lista.reduce((s, c) => s + c.total, 0) }), [lista])
  const opcoesCloser = [{ value: 'todos', label: 'Todos os closers' }, ...todos.map(c => ({ value: c.id, label: c.name, avatar: { name: c.name, src: c.avatar_url } }))]
  /** Exporta SÓ a renda variável (RV final) de quem está na lista, já com os filtros aplicados (mês, time, closer, situação, inativos). */
  const exportarRV = () => {
    if (!lista.length) return
    const linhas = ['Closer;RV', ...lista.map(c => `"${c.name.replace(/"/g, '""')}";${c.rvFinal.toFixed(2).replace('.', ',')}`)]
    const blob = new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rv-comissionamento-${time === 'TODOS' ? 'todos-os-times' : time}-${mes}.csv`
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    setAviso(`RV de ${lista.length} closer${lista.length === 1 ? '' : 's'} exportada (${time === 'TODOS' ? 'todos os times' : 'Time ' + time} · ${rotuloMes(mes)}).`); setTimeout(() => setAviso(null), 4500)
  }
  const nao_oao = !isSuper && !['OAO', 'R1'].includes((team ?? '').toUpperCase())

  return (
    <div className="vd" style={{ padding: '36px clamp(16px, 3vw, 40px) 64px', maxWidth: 1640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28 }}>
      <VendasStyle />
      <style>{`.cm-acoes{display:inline-flex;border:1px solid var(--border);border-radius:13px;overflow:hidden;background:var(--card,var(--background))}
.cm-act{display:inline-flex;align-items:center;gap:8px;padding:10px 16px;border:none;background:transparent;color:var(--foreground);font-family:inherit;font-size:13.5px;font-weight:700;cursor:pointer;white-space:nowrap;transition:background .15s}
.cm-act+.cm-act{border-left:1px solid var(--border)}.cm-act:hover:not(:disabled){background:color-mix(in srgb,var(--primary) 9%,transparent)}.cm-act:disabled{opacity:.45;cursor:not-allowed}
.cm-act-main{background:var(--primary);color:var(--primary-foreground,#fff)}.cm-act-main:hover:not(:disabled){background:color-mix(in srgb,var(--primary) 88%,#000)}`}</style>
      <PageHeader icon={<Coins size={26} />} title="Comissionamento" subtitle={isSuper ? `A remuneração de cada closer no mês: fixo, variável, rampagem e aceleradores.` : 'O seu comissionamento do mês: fixo, variável por vertical e aceleradores.'}
        right={<div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span data-v="mes-chip" className="vd-chip" style={{ padding: '9px 15px', borderRadius: 12, fontSize: 13.5, fontWeight: 700, color: 'var(--primary)', background: 'color-mix(in srgb,var(--primary) 10%,transparent)', border: '1px solid color-mix(in srgb,var(--primary) 22%,transparent)' }}><Target size={16} />{rotuloMes(mes)}</span>
          {isSuper && (
            <div data-v="acoes" role="toolbar" aria-label="Ações do comissionamento" className="cm-acoes">
              <button type="button" data-v="exportar-rv" className="cm-act" disabled={!lista.length} title="Exporta só o nome e a RV de quem está na lista (respeita os filtros)" onClick={exportarRV}><Download size={16} />Exportar RV</button>
              <button type="button" data-v="abrir-excecao" className="cm-act" title="Incluir uma venda no cálculo de um closer em um mês" onClick={() => setExcecao(true)}><FilePlus2 size={16} />Exceção</button>
              <button type="button" data-v="abrir-config" className="cm-act cm-act-main" onClick={() => setConfig(true)}><Settings2 size={16} />Configurações</button>
            </div>
          )}
        </div>} />
      {nao_oao ? <EmptyState icon={<Coins size={30} />} title="Comissionamento ainda não disponível para o seu time" text="O comissionamento está habilitado para os times OAO e R1." />
        : (<>
          <FilterBar ativo={filtroAtivo} onClear={limpar}>
            <Select name="mes" caption="Mês" icon={<CalendarDays size={18} />} value={mes} onChange={setMes} defaultValue={mesAtual()} options={mesesDisponiveis().map(m => ({ value: m, label: rotuloMes(m) }))} />
            {isSuper && <Select name="time" caption="Time" icon={<UsersRound size={18} />} value={time} onChange={v => { setTime(v); setCloserId('todos'); setTodos([]) }} defaultValue="TODOS" options={TIMES.map(t => ({ ...t, cor: teamCor(t.value) }))} />}
            {isSuper && <Select name="closer" caption="Closer" icon={<Users size={18} />} value={closerId} onChange={setCloserId} defaultValue="todos" searchable minWidth={240} options={opcoesCloser} />}
            <Select name="situacao" caption="Situação" icon={<TrendingUp size={18} />} value={situacao} onChange={setSituacao} defaultValue="todas" options={[{ value: 'todas', label: 'Todas' }, { value: 'rampagem', label: 'Em rampagem' }, { value: 'acelerador', label: 'Com acelerador de atingimento' }, { value: 'fds', label: 'Com vendas em fim de semana/feriado' }, { value: 'pendencias', label: 'Com pendências (meta/nível)' }]} />
            {isSuper && <Switch dataV="filtro-inativos" checked={inativos} onChange={setInativos} label="Mostrar inativos" />}
          </FilterBar>
          {erro && <Banner tipo={erro.migracao ? 'aviso' : 'erro'}>{erro.msg}</Banner>}
          {aviso && <Banner tipo="ok">{aviso}</Banner>}
          {res?.truncated && <Banner tipo="aviso">O mês tem muitas vendas e os totais podem estar incompletos.</Banner>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20 }}>
            <Kpi dataV="kpi-fat" label="Faturamento válido" value={<span data-v="tot-fat">{fmtBRL(tot.fat)}</span>} icon={<Wallet size={22} />} cor="#16a34a" />
            <Kpi dataV="kpi-rv" label="Variável (RV final)" value={<span data-v="tot-rv">{fmtBRL(tot.rv)}</span>} icon={<TrendingUp size={22} />} cor="#6366f1" />
            <Kpi dataV="kpi-fixo" label="Fixo" value={<span data-v="tot-fixo">{fmtBRL(tot.fixo)}</span>} icon={<Banknote size={22} />} cor="#0ea5e9" />
            <Kpi dataV="kpi-total" label="Remuneração total" value={<span data-v="tot-total">{fmtBRL(tot.total)}</span>} icon={<Coins size={22} />} cor="#f59e0b" hint={res?.dias_uteis ? `${res.dias_uteis} dias úteis no mês` : undefined} />
          </div>
          {res?.elegivel && res.config && res.config.holidays.length > 0 && <p data-v="feriados-mes" style={{ margin: '-8px 0 0', fontSize: 12.5, color: 'var(--muted-foreground)' }}>Feriados do mês (contam como dia não útil): {res.config.holidays.map(d => `${d.slice(8)}/${d.slice(5, 7)}`).join(', ')}.</p>}
          {carregando ? <Skeleton linhas={4} />
            : !res || lista.length === 0 ? <EmptyState icon={<Users size={30} />} title="Nenhum closer encontrado" text={isSuper ? 'Ajuste ou limpe os filtros.' : 'Não encontramos comissionamento seu neste mês.'} />
            : <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>{lista.map(c => <CartaoCloser key={c.id} c={c} comps={c.porVertical?.map(x => x.vertical) ?? res.componentes ?? VERT_OAO} time={c.team ?? res.team} onExtrato={() => setExtrato(c.id)} aberto={aberto.has(c.id) || lista.length === 1} onToggle={() => setAberto(a => { const n = new Set(a); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n })} />)}</div>}
        </>)}
      {extrato && res && (() => { const c = res.closers.find(x => x.id === extrato); return c ? <ExtratoModal c={c} mes={mes} rotulo={rotuloMes(mes)} pesoFds={c.weekend_pct ?? res.config?.weekend_pct ?? 10} divisor={c.ramp_divisor ?? res.config?.ramp_divisor ?? 2} onClose={() => setExtrato(null)} onRemoverExcecao={isSuper ? async (id: string) => { const r = await api('/api/admin/comissionamento/excecao', { method: 'DELETE', body: { id } }); if (r.ok) await carregar(true); return r.ok ? null : (r.error ?? 'Não foi possível remover.') } : undefined} /> : null })()}
      {isSuper && excecao && <ExcecaoModal team={time} mes={mes} meses={mesesDisponiveis()} closers={todos} onClose={() => setExcecao(false)} onSaved={msg => { setExcecao(false); setAviso(msg); setTimeout(() => setAviso(null), 5500); carregar(true) }} />}
      {isSuper && config && <ConfigModal mes={mes} onClose={() => setConfig(false)} onSaved={() => { setConfig(false); setAviso('Configurações salvas e comissionamento recalculado.'); setTimeout(() => setAviso(null), 4500); carregar(true) }} />}
    </div>
  )
}
