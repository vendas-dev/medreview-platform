'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Avatar } from '@/app/(platform)/dashboard/eventos/shared'
import { AnimatePresence, motion } from 'framer-motion'
import { Copy, Eye, Gift, Pencil, Plus, RefreshCw, Rocket, Trash2, Trophy, X, Ban } from 'lucide-react'
import { CampaignDraft, CampaignRow, criterionInfo, emptyDraft, Phase, Team, TEAMS } from '@/lib/campaigns/types'
import { hourlyLiveInfo, slotLabel, slotPrize, slotRange } from '@/lib/campaigns/hourly'
import { fmtDM, metricText, prizeFor, prizeHeadline, spDay, todaySP, winnersText, Evaluation } from '@/lib/campaigns/engine'
import { offersLabel } from '@/lib/telao/offer'
import { CampaignBanner } from '@/components/campaigns/CampaignPreview'
import { CampaignBuilder } from '@/components/campaigns/CampaignBuilder'
import { Btn, CampaignStyles, IconBtn } from '@/components/campaigns/ui'
import { PeriodoFilter } from '@/components/vendas/PeriodoFilter'
import { VendasStyle } from '@/components/vendas/ui'
import { ResumoPremios } from './ResumoPremios'
import { periodoRotulo, type Periodo } from '@/lib/vendas/periodo'
import { addDaysToDateStr, todayInSaoPaulo, weekdayInSaoPaulo } from '@/lib/timezone'

/** Critério POR HORA: uma linha por rodada (dia + horário), com quem ganhou (ou está na frente) e o prêmio daquela hora. */
export function HourlyRounds({ c, t }: { c: CampaignRow; t: Evaluation['teams'][number] }) {
  const slots = t.slots ?? [], byCount = c.hourly?.metric === 'count'
  const multiDay = new Set(slots.map(s => s.day)).size > 1
  const won = new Map<string, number>(); for (const s of slots) if (s.closed && s.winner) won.set(s.winner.name, (won.get(s.winner.name) ?? 0) + 1)
  const summary = [...won.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR')).map(([n, k]) => `${n.split(' ')[0]} ×${k}`).join(' · ')
  let lastDay = ''
  return (
    <div data-hourly-rounds={t.team} style={{ maxHeight: 460, overflowY: 'auto' }}>
      {summary && <p style={{ margin: 0, padding: '8px 12px', fontSize: 11.5, color: 'var(--muted-foreground)', borderBottom: '1px solid var(--border)' }}>🏆 Rodadas ganhas: <strong style={{ color: 'var(--foreground)' }}>{summary}</strong></p>}
      {slots.map(s => {
        const head = multiDay && s.day !== lastDay ? (lastDay = s.day, <p key={`d${s.day}`} style={{ margin: 0, padding: '6px 12px', fontSize: 10.5, fontWeight: 900, letterSpacing: '.08em', color: 'var(--muted-foreground)', background: 'var(--secondary)', borderBottom: '1px solid var(--border)' }}>{fmtDM(s.day)}</p>) : null
        const prize = slotPrize(c, t.team, s.idx)
        const state = s.closed ? (s.winner ? 'win' : 'none') : s.current ? 'live' : 'wait'
        const value = s.winner ? (byCount ? `${s.winner.metric} ${s.winner.metric === 1 ? 'venda' : 'vendas'}` : metricText('revenue_rank', s.winner.metric)) : ''
        return (
          <div key={s.pos}>
            {head}
            <div data-slot-row={s.pos} data-slot-state={state} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', fontSize: 12, borderBottom: '1px solid var(--border)', color: 'var(--foreground)', background: state === 'win' ? 'rgba(34,197,94,.09)' : state === 'live' ? 'rgba(99,102,241,.1)' : 'transparent' }}>
              <span style={{ flex: 'none', minWidth: 84, padding: '2px 8px', borderRadius: 8, background: 'rgba(99,102,241,.12)', color: '#6366f1', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap', textAlign: 'center' }}>{slotRange(s)}</span>
              <span style={{ flex: 1, minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {state === 'win' && <>🏆 <span style={{ display: 'inline-flex', verticalAlign: 'middle', margin: '0 6px' }}><Avatar c={{ name: s.winner!.name, avatar_url: s.winner!.avatar_url ?? null }} size={22} /></span>{s.winner!.name}</>}
                {state === 'live' && <>🟢 Agora{s.winner ? <> · na frente: <span style={{ display: 'inline-flex', verticalAlign: 'middle', margin: '0 6px' }}><Avatar c={{ name: s.winner.name, avatar_url: s.winner.avatar_url ?? null }} size={22} /></span><strong>{s.winner.name}</strong></> : <span style={{ color: 'var(--muted-foreground)', fontWeight: 500 }}> · ninguém vendeu ainda</span>}</>}
                {state === 'none' && <span style={{ color: 'var(--muted-foreground)', fontWeight: 500 }}>Sem vendas nesta rodada</span>}
                {state === 'wait' && <span style={{ color: 'var(--muted-foreground)', fontWeight: 500 }}>{s.winner ? `Em andamento · ${s.winner.name}` : 'Aguardando'}</span>}
              </span>
              {value && <strong style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>{value}</strong>}
              {prize && c.prize_mode === 'tiered' && <span style={{ fontSize: 10.5, fontWeight: 700, color: '#d97706', whiteSpace: 'nowrap' }}>🎁 {prize}</span>}
            </div>
          </div>
        )
      })}
      {slots.length === 0 && <p style={{ margin: 0, padding: 14, fontSize: 12, color: 'var(--muted-foreground)' }}>Nenhuma rodada configurada.</p>}
    </div>
  )
}

type Winner = { avatar_url?: string | null; id: string; user_id: string; team: Team; position: number; user_name: string; metric_value: number | null; reached_at: string | null; delivered_at: string | null; prize: string | null }
type Notified = { notifications: number; deliveries: number }
type ListItem = CampaignRow & { phase: Phase; winners: Winner[]; notified: Notified }
type BuilderState = { draft: CampaignDraft; id: string | null; status: 'draft' | 'published' | 'cancelled'; hasOutcome: boolean; notified: Notified }

const FILTERS = [['all', 'Todas'], ['active', 'Em andamento'], ['scheduled', 'Programadas'], ['ended', 'Encerradas'], ['draft', 'Rascunhos'], ['event', '🎪 Eventos']] as const
const MEDALS = ['🥇', '🥈', '🥉']

// ── Filtro de período das campanhas ───────────────────────────────────────────────────────────────────────────────────────
// A campanha aparece se ela ACONTECE (ao menos um dia) dentro do período. Aqui "Este mês" é o mês INTEIRO (uma campanha programada para amanhã aparece),
// "Esta semana" vai de segunda a domingo e "Este ano" até 31/12 — diferente das Vendas, onde o período termina hoje.
const lastDayOf = (firstOfMonth: string) => { const [y, m] = firstOfMonth.split('-').map(Number); return addDaysToDateStr(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1) }
function campanhaPresets(): Periodo[] {
  const t = todayInSaoPaulo(), dow = (weekdayInSaoPaulo(new Date()) + 6) % 7, mon = addDaysToDateStr(t, -dow), first = t.slice(0, 8) + '01', prevLast = addDaysToDateStr(first, -1)
  return [
    { key: 'hoje', label: 'Hoje', start: t, end: t },
    { key: 'ontem', label: 'Ontem', start: addDaysToDateStr(t, -1), end: addDaysToDateStr(t, -1) },
    { key: 'semana', label: 'Esta semana', start: mon, end: addDaysToDateStr(mon, 6) },
    { key: 'mes', label: 'Este mês', start: first, end: lastDayOf(first) },
    { key: 'mes-passado', label: 'Mês passado', start: prevLast.slice(0, 8) + '01', end: prevLast },
    { key: '30d', label: 'Últimos 30 dias', start: addDaysToDateStr(t, -29), end: t },
    { key: '3m', label: 'Últimos 3 meses', start: addDaysToDateStr(t, -89), end: t },
    { key: 'ano', label: 'Este ano', start: `${t.slice(0, 4)}-01-01`, end: `${t.slice(0, 4)}-12-31` },
  ]
}
const campanhaPadrao = (): Periodo => campanhaPresets().find(p => p.key === 'mes')!

function status(c: ListItem): { label: string; color: string } {
  if (c.status === 'draft') return { label: 'Rascunho', color: '#94a3b8' }
  if (c.status === 'cancelled') return { label: 'Cancelada', color: '#ef4444' }
  if (c.phase === 'scheduled') return { label: 'Programada', color: '#f59e0b' }
  if (c.phase === 'active') return c.finalized_at ? { label: 'Corrida encerrada', color: '#94a3b8' } : { label: 'Em andamento', color: '#22c55e' }
  return c.finalized_at ? { label: 'Encerrada', color: '#94a3b8' } : { label: 'Apurando…', color: '#6366f1' }
}

export function CampanhasClient() {
  const [list, setList] = useState<ListItem[]>([])
  const [eligible, setEligible] = useState({ OAO: 0, R1: 0 })
  const [today, setToday] = useState(todaySP())
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all')
  const [periodo, setPeriodo] = useState<Periodo | null>(() => campanhaPadrao())
  const [builder, setBuilder] = useState<BuilderState | null>(null)
  const [delId, setDelId] = useState<string | null>(null)
  const del = list.find(c => c.id === delId) ?? null
  const [detail, setDetail] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [resumo, setResumo] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/admin/campaigns', { cache: 'no-store' }); if (!r.ok) return
      const j = await r.json(); setList(j.campaigns ?? []); setEligible(j.eligible ?? { OAO: 0, R1: 0 }); if (j.today) setToday(j.today)
    } finally { setLoading(false) }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 4000); return () => clearTimeout(id) }, [toast])

  const inPeriod = useMemo(() => (periodo ? list.filter(c => c.starts_on <= periodo.end && c.ends_on >= periodo.start) : list), [list, periodo])
  const shown = useMemo(() => inPeriod.filter(c => filter === 'all' ? true : filter === 'event' ? !!c.event : filter === 'draft' ? c.status === 'draft' : filter === 'ended' ? (c.status === 'published' && c.phase === 'ended') || c.status === 'cancelled' : c.status === 'published' && c.phase === filter), [inPeriod, filter])
  const count = (f: string) => inPeriod.filter(c => f === 'all' ? true : f === 'event' ? !!c.event : f === 'draft' ? c.status === 'draft' : f === 'ended' ? (c.status === 'published' && c.phase === 'ended') || c.status === 'cancelled' : c.status === 'published' && c.phase === f).length

  const post = async (id: string, body: object, ok: string) => {
    const r = await fetch(`/api/admin/campaigns/${id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    setToast(r.ok ? ok : `⛔ ${j?.error ?? 'Não consegui.'}`); await load(); return r.ok ? j : null
  }
  const openNew = () => setBuilder({ draft: emptyDraft(today), id: null, status: 'draft', hasOutcome: false, notified: { notifications: 0, deliveries: 0 } })
  const edit = (c: ListItem) => setBuilder({ draft: c, id: c.id, status: c.status, hasOutcome: !!c.finalized_at || c.winners.length > 0, notified: c.notified })
  const remove = async (c: ListItem) => {
    const r = await fetch(`/api/admin/campaigns/${c.id}`, { method: 'DELETE' }); const j = await r.json().catch(() => ({}))
    setDelId(null)
    setToast(r.ok ? `Campanha excluída${j?.removed?.notifications ? ` · ${j.removed.notifications} aviso${j.removed.notifications > 1 ? 's' : ''} apagado${j.removed.notifications > 1 ? 's' : ''}` : ''}.` : `⛔ ${j?.error ?? 'Não consegui excluir.'}`)
    load()
  }
  const duplicate = async (c: ListItem) => {
    const j = await post(c.id, { action: 'duplicate', shiftDays: 7 }, 'Cópia criada (+7 dias). Ajuste e publique. ✨')
    if (j?.id) { const r = await fetch('/api/admin/campaigns', { cache: 'no-store' }); const jj = await r.json(); const n = (jj.campaigns as ListItem[]).find(x => x.id === j.id); if (n) setBuilder({ draft: n, id: n.id, status: 'draft', hasOutcome: false, notified: n.notified }) }
  }

  return (
    <div style={{ padding: 'clamp(20px,3.2vw,40px)', maxWidth: 1320, margin: '0 auto' }}>
      <CampaignStyles /><VendasStyle />
      <header style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 24 }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, letterSpacing: '-.02em', color: 'var(--foreground)', display: 'flex', alignItems: 'center', gap: 12 }}><Trophy size={24} style={{ color: '#f59e0b' }} />Campanhas</h1>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>Crie premiações para os times. Cada campanha tem as próprias datas — para as outras semanas, duplique.</p>
        </div>
        <Btn size="lg" data-resumo-abrir onClick={() => setResumo(true)}><Gift size={16} />Resumo</Btn>
        <Btn variant="primary" size="lg" data-new onClick={openNew}><Plus size={16} />Nova campanha</Btn>
      </header>

      <div data-campaign-filters style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: periodo && list.length > inPeriod.length ? 12 : 24 }}>
      <div className="cp-tabs" role="group" aria-label="Filtrar campanhas">
        {FILTERS.map(([id, label]) => <button key={id} type="button" className="cp-tab" aria-pressed={filter === id} data-filter={id} onClick={() => setFilter(id)}>{label}{' '}<b>{count(id)}</b></button>)}
      </div>
      <PeriodoFilter value={periodo} onChange={setPeriodo} allowAll presets={campanhaPresets()} padrao={campanhaPadrao()} />
      </div>
      {periodo && list.length > inPeriod.length && (
        <p data-period-hint style={{ margin: '0 0 24px', fontSize: 12.5, color: 'var(--muted-foreground)' }}>
          {list.length - inPeriod.length} {list.length - inPeriod.length === 1 ? 'campanha fora' : 'campanhas fora'} de {periodoRotulo(periodo)} ·{' '}
          <button type="button" data-period-all onClick={() => setPeriodo(null)} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--primary)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', textDecoration: 'underline' }}>ver todo o período</button>
        </p>
      )}

      {loading ? <div style={{ height: 220, borderRadius: 20, background: 'var(--secondary)', opacity: 0.6 }} />
        : shown.length === 0 ? (
          <div data-empty style={{ padding: '64px 24px', textAlign: 'center', borderRadius: 20, border: '1.5px dashed var(--border)', background: 'var(--card)' }}>
            <p style={{ margin: 0, fontSize: 44 }}>🏁</p>
            <p style={{ margin: '14px 0 0', fontSize: 16, fontWeight: 800, color: 'var(--foreground)' }}>{list.length === 0 ? 'Nenhuma campanha ainda' : inPeriod.length === 0 ? 'Nenhuma campanha neste período' : 'Nada neste filtro'}</p>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--muted-foreground)' }}>{list.length === 0 ? 'Crie a primeira premiação para os times.' : 'Troque o filtro ou o período acima.'}</p>
            {list.length === 0 && <div style={{ marginTop: 22 }}><Btn variant="primary" onClick={openNew}><Plus size={15} />Criar a primeira campanha</Btn></div>}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(350px,1fr))', gap: 24 }}>
            {shown.map((c, i) => (
              <CampaignCard key={c.id} c={c} today={today} i={i}
                onView={() => setDetail(c.id)} onPublish={() => post(c.id, { action: 'publish' }, 'Campanha publicada e equipe avisada! 🚀')} onEdit={() => edit(c)}
                onDuplicate={() => duplicate(c)} onDelete={() => { setDelId(c.id); load() }}
                onCancel={() => confirm(`Cancelar "${c.name}"? Os participantes serão avisados.`) && post(c.id, { action: 'cancel' }, 'Campanha cancelada.')} />
            ))}
          </div>
        )}

      <AnimatePresence>{toast && <motion.div role="status" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', zIndex: 400, padding: '11px 18px', borderRadius: 12, background: 'var(--foreground)', color: 'var(--background)', fontSize: 13, fontWeight: 700, boxShadow: '0 10px 30px rgba(0,0,0,.3)' }}>{toast}</motion.div>}</AnimatePresence>
      {builder && <CampaignBuilder key={builder.id ?? 'new'} initial={builder.draft} editingId={builder.id} status={builder.status} hasOutcome={builder.hasOutcome} notified={builder.notified} today={today} eligible={eligible} onClose={() => setBuilder(null)} onSaved={m => { setBuilder(null); setToast(m); load() }} />}
      {resumo && <ResumoPremios campanhas={list} periodoInicial={periodo} presets={campanhaPresets()} padrao={campanhaPadrao()} premioDe={c => prizeHeadline(c)} onClose={() => setResumo(false)} />}
      {del && <ConfirmDelete c={del} onCancel={() => setDelId(null)} onConfirm={() => remove(del)} />}
      {detail && <Detail id={detail} today={today} onClose={() => setDetail(null)} onChanged={load} onDuplicate={async c => { setDetail(null); const it = list.find(x => x.id === c); if (it) await duplicate(it) }} />}
    </div>
  )
}

/** Uma linha "RÓTULO  valor" do card (organiza as informações em fileiras alinhadas). */
function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr)', gap: 12, padding: '12px 0', borderTop: '1px solid var(--border)', alignItems: 'start' }}>
      <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.1em', color: 'var(--muted-foreground)', paddingTop: 2 }}>{k}</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>{children}</div>
    </div>
  )
}

/** O card de uma campanha: faixa colorida, situação, regra/prêmio em fileiras, ganhadores e UMA linha de ações. */
function CampaignCard({ c, today, i, onView, onPublish, onEdit, onDuplicate, onDelete, onCancel }: {
  c: ListItem; today: string; i: number; onView: () => void; onPublish: () => void; onEdit: () => void; onDuplicate: () => void; onDelete: () => void; onCancel: () => void
}) {
  const st = status(c), info = criterionInfo(c.criterion)
  const running = c.status === 'published' && !c.finalized_at
  const delivered = c.winners.filter(w => w.delivered_at).length
  return (
    <motion.article className="cp-card" data-campaign={c.name} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
      <CampaignBanner d={c} today={today} compact />
      <div style={{ padding: '18px 22px 22px', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 28, marginBottom: 12 }}>
          <span data-status style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 12px', borderRadius: 999, background: `${st.color}1f`, color: st.color, fontSize: 12, fontWeight: 800 }}>
            <i style={{ width: 7, height: 7, borderRadius: '50%', background: st.color }} />{st.label}
          </span>
          {!c.event && (c.exclude?.length ?? 0) > 0 && <span data-chip="fora" title="Estes closers não concorrem nem são avisados" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 999, background: 'rgba(100,116,139,.14)', border: '1px solid rgba(100,116,139,.35)', color: 'var(--foreground)', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>🏠 {c.exclude!.length} {c.exclude!.length === 1 ? 'de fora' : 'de fora'}</span>}
          {c.event && <span data-chip="evento" title="Só estes closers concorrem e são avisados" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 11px', borderRadius: 999, background: 'rgba(168,85,247,.12)', border: '1px solid rgba(168,85,247,.35)', color: 'var(--foreground)', fontSize: 12, fontWeight: 800, maxWidth: '55%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>🎪 {c.event.name || 'Evento'} · {c.event.closers.length} {c.event.closers.length === 1 ? 'closer' : 'closers'}</span>}
          {running && <button type="button" className="cp-link" data-act="cancelar" onClick={onCancel} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Ban size={13} />Cancelar campanha</button>}
        </div>

        <div>
          <Fact k="REGRA">
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--foreground)', lineHeight: 1.4 }}>{winnersText(c)}</span>
            <span data-chip="criterio" style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>{info.icon} {info.label}</span>
            {c.offer_codes?.length ? <span data-chip="ofertas" title={c.offer_codes.join(', ')} style={{ fontSize: 12, fontWeight: 700, color: 'var(--foreground)' }}>🏷️ só {c.offer_codes.length === 1 ? 'a oferta' : `as ${c.offer_codes.length} ofertas`}: {offersLabel(c.offer_codes, 3)}</span> : null}
            {c.product_ids?.length ? <span data-chip="produtos" title={c.product_ids.join(', ')} style={{ fontSize: 12, fontWeight: 700, color: 'var(--foreground)' }}>🧩 só {c.product_ids.length === 1 ? 'o produto' : `os ${c.product_ids.length} produtos`} ID: {offersLabel(c.product_ids, 3)}</span> : null}
            {c.offer_codes?.length && c.product_ids?.length ? <span data-chip="condicao" style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>condição: produto <strong style={{ color: 'var(--foreground)' }}>{c.filter_logic === 'or' ? 'OU' : c.filter_logic === 'and' ? 'E' : '?'}</strong> oferta</span> : null}
          </Fact>
          <Fact k="PRÊMIO">
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--foreground)' }}>🎁 {prizeHeadline(c) || <span style={{ opacity: 0.5, fontWeight: 500 }}>sem prêmio definido</span>}</span>
          </Fact>
          <Fact k="AVISOS">
            <span data-notified style={{ fontSize: 13, color: c.notified.notifications > 0 ? 'var(--foreground)' : 'var(--muted-foreground)' }}>
              {c.notified.notifications > 0 ? <>🔔 {c.notified.notifications} aviso{c.notified.notifications > 1 ? 's' : ''} enviado{c.notified.notifications > 1 ? 's' : ''} <span style={{ color: 'var(--muted-foreground)' }}>({c.notified.deliveries} entrega{c.notified.deliveries > 1 ? 's' : ''})</span></> : c.status === 'draft' ? 'Ainda não publicada' : 'Nenhum aviso enviado'}
            </span>
          </Fact>
        </div>

        {c.winners.length > 0 && (
          <div style={{ marginTop: 6, padding: '14px 16px', borderRadius: 14, background: 'var(--secondary)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div data-winners-line style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {TEAMS.filter(t => c.teams[t]).map(t => (
                <p key={t} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--foreground)' }}><strong>{t}:</strong>{' '}{c.criterion === 'hourly' ? (() => { const by = new Map<string, number>(); for (const w of c.winners.filter(x => x.team === t)) by.set(w.user_name.split(' ')[0], (by.get(w.user_name.split(' ')[0]) ?? 0) + 1); const l = [...by].sort((a, b) => b[1] - a[1]); return l.length ? `⏰ ${l.slice(0, 5).map(([n, k]) => `${n} ×${k}`).join(' · ')}${l.length > 5 ? ` · +${l.length - 5}` : ''}` : '—' })() : c.winners.filter(w => w.team === t).map(w => `${c.criterion === 'tier_revenue' ? '🎁' : (MEDALS[w.position - 1] ?? `${w.position}º`)} ${w.user_name.split(' ')[0]}`).join(' ') || '—'}</p>
              ))}
            </div>
            {c.finalized_at && (
              <div>
                <p style={{ margin: '0 0 6px', fontSize: 11.5, color: 'var(--muted-foreground)', fontWeight: 600 }}>Prêmio entregue: {delivered}/{c.winners.length}</p>
                <div style={{ height: 6, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}><div style={{ height: '100%', width: `${(delivered / c.winners.length) * 100}%`, background: 'linear-gradient(90deg,#22c55e,#16a34a)', borderRadius: 999 }} /></div>
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 'auto', paddingTop: 20 }}>
          {c.status === 'published' ? <Btn variant="primary" data-act="ver" onClick={onView} style={{ flex: 1 }}><Eye size={16} />{c.phase === 'ended' ? 'Ganhadores' : 'Ranking'}</Btn>
            : c.status === 'draft' ? <Btn variant="primary" data-act="publicar" onClick={onPublish} style={{ flex: 1 }}><Rocket size={16} />Publicar</Btn>
            : <span style={{ flex: 1 }} />}
          <IconBtn tip="Editar" data-act="editar" onClick={onEdit}><Pencil size={16} /></IconBtn>
          <IconBtn tip="Duplicar (+7 dias)" data-act="duplicar" onClick={onDuplicate}><Copy size={16} /></IconBtn>
          <IconBtn tip="Excluir" danger end data-act="excluir" onClick={onDelete}><Trash2 size={16} /></IconBtn>
        </div>
      </div>
    </motion.article>
  )
}

function Detail({ id, today, onClose, onChanged, onDuplicate }: { id: string; today: string; onClose: () => void; onChanged: () => void; onDuplicate: (id: string) => void }) {
  const [data, setData] = useState<{ campaign: CampaignRow & { phase: Phase }; winners: Winner[]; evaluation: Evaluation; participants: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => { const r = await fetch(`/api/admin/campaigns/${id}`, { cache: 'no-store' }); if (r.ok) setData(await r.json()) }, [id])
  useEffect(() => { load() }, [load])
  const act = async (body: object) => { setBusy(true); await fetch(`/api/admin/campaigns/${id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); await load(); onChanged(); setBusy(false) }
  // marca/desmarca "entregue" NA HORA (otimista) e desfaz se o servidor recusar
  const toggleDelivered = async (w: Winner, on: boolean) => {
    const set = (v: string | null) => setData(d => d && ({ ...d, winners: d.winners.map(x => (x.id === w.id ? { ...x, delivered_at: v } : x)) }))
    set(on ? new Date().toISOString() : null)
    try {
      const r = await fetch(`/api/admin/campaigns/${id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delivered', winnerId: w.id, delivered: on }) })
      if (!r.ok) set(w.delivered_at)
    } catch { set(w.delivered_at) }
    onChanged()
  }
  const c = data?.campaign, info = c ? criterionInfo(c.criterion) : null
  return (
    <div data-detail style={{ position: 'fixed', inset: 0, zIndex: 220, background: 'rgba(8,6,20,.62)', backdropFilter: 'blur(5px)', overflowY: 'auto', padding: 'clamp(10px,2vw,28px)' }} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} style={{ maxWidth: 860, margin: '0 auto', borderRadius: 22, overflow: 'hidden', background: 'var(--background)', border: '1px solid var(--border)', boxShadow: '0 30px 80px rgba(0,0,0,.4)' }}>
        {!data || !c || !info ? <div style={{ height: 200 }} /> : (<>
          <div style={{ position: 'relative' }}>
            <CampaignBanner d={c} today={today} />
            <button onClick={onClose} aria-label="Fechar" style={{ position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: 10, border: 'none', background: 'rgba(0,0,0,.35)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={15} /></button>
          </div>
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--foreground)' }}>🎁 <strong>{prizeHeadline(c)}</strong> · {winnersText(c)} · {data.participants} {data.participants === 1 ? 'pessoa concorre' : 'pessoas concorrem'}{c.offer_codes?.length ? <span data-offers-detail title={c.offer_codes.join(', ')}> · 🏷️ só {c.offer_codes.length === 1 ? 'a oferta' : `as ${c.offer_codes.length} ofertas`}: {offersLabel(c.offer_codes, 3)}</span> : null}{c.product_ids?.length ? <span data-products-detail title={c.product_ids.join(', ')}> · 🧩 só {c.product_ids.length === 1 ? 'o produto' : `os ${c.product_ids.length} produtos`} ID: {offersLabel(c.product_ids, 3)}{c.offer_codes?.length ? ` (${c.filter_logic === 'or' ? 'OU' : 'E'} oferta)` : ''}</span> : null}</p>

            {data.winners.length > 0 && (
              <div data-winners>
                <p style={{ margin: '0 0 8px', fontSize: 10.5, fontWeight: 900, letterSpacing: '.12em', color: 'var(--muted-foreground)' }}>🏆 GANHADORES</p>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  {TEAMS.filter(t => c.teams[t]).map(t => (
                    <div key={t} style={{ flex: 1, minWidth: 250, padding: 12, borderRadius: 14, background: 'var(--card)', border: '1px solid var(--border)', ...(c.criterion === 'hourly' ? { maxHeight: 420, overflowY: 'auto' as const } : {}) }}>
                      <p style={{ margin: '0 0 8px', fontSize: 11.5, fontWeight: 900, color: 'var(--foreground)' }}>Time {t}{c.criterion === 'hourly' && <span style={{ fontWeight: 600, color: 'var(--muted-foreground)' }}> · {data.winners.filter(w => w.team === t).length} {data.winners.filter(w => w.team === t).length === 1 ? 'rodada ganha' : 'rodadas ganhas'}</span>}</p>
                      {data.winners.filter(w => w.team === t).map(w => (
                        <label key={w.id} data-winner={w.user_name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', fontSize: 12.5, color: 'var(--foreground)', cursor: 'pointer' }}>
                          {c.criterion === 'hourly' ? <span data-winner-slot style={{ flex: 'none', minWidth: 104, padding: '2px 8px', borderRadius: 8, background: 'rgba(99,102,241,.12)', color: '#6366f1', fontSize: 11, fontWeight: 800, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{slotLabel(c, w.position)}</span> : <span style={{ width: 22 }}>{c.criterion === 'tier_revenue' ? '🎁' : (MEDALS[w.position - 1] ?? `${w.position}º`)}</span>}
                          <Avatar c={{ name: w.user_name, avatar_url: w.avatar_url ?? null }} size={26} /><span style={{ flex: 1, fontWeight: 700 }}>{w.user_name}{w.metric_value != null && <span style={{ fontWeight: 500, color: 'var(--muted-foreground)' }}> · {metricText(c.criterion, w.metric_value, c)}</span>}{(w.prize || c.prize_mode === 'tiered') && <span data-winner-prize style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#d97706' }}>🎁 {w.prize || prizeFor(c, w.team, w.position) || '—'}</span>}</span>
                          <input type="checkbox" data-delivered={w.user_name} checked={!!w.delivered_at} onChange={e => toggleDelivered(w, e.target.checked)} />
                          <span style={{ fontSize: 10.5, color: w.delivered_at ? '#16a34a' : 'var(--muted-foreground)', fontWeight: 700 }}>{w.delivered_at ? 'entregue' : 'a entregar'}</span>
                        </label>
                      ))}
                      {data.winners.filter(w => w.team === t).length === 0 && <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>Sem ganhadores ainda.</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div data-standings>
              <p style={{ margin: '0 0 8px', fontSize: 10.5, fontWeight: 900, letterSpacing: '.12em', color: 'var(--muted-foreground)' }}>📊 {data.evaluation.final ? 'CLASSIFICAÇÃO FINAL' : 'CLASSIFICAÇÃO AGORA (provisória)'}</p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {data.evaluation.teams.map(t => (
                  <div key={t.team} style={{ flex: 1, minWidth: 280, borderRadius: 14, border: '1px solid var(--border)', background: 'var(--card)', overflow: 'hidden' }}>
                    <p style={{ margin: 0, padding: '9px 12px', fontSize: 11.5, fontWeight: 900, color: 'var(--foreground)', borderBottom: '1px solid var(--border)' }}>Time {t.team} · {info.hourly ? '1 ganhador por rodada' : info.tiers ? 'quem atingir uma faixa ganha' : `premia até o ${t.rule.winners}º`}</p>
                    {info.hourly && t.slots && (() => { const li = hourlyLiveInfo(t.slots); return <p data-hourly-progress style={{ margin: 0, padding: '8px 12px', fontSize: 11.5, color: 'var(--muted-foreground)', borderBottom: '1px solid var(--border)' }}>⏰ {li.closed} de {li.total} rodadas encerradas{li.current ? <> · agora <strong style={{ color: 'var(--foreground)' }}>{li.current.label}</strong> ({li.current.leader ? `líder: ${li.current.leader}` : 'ninguém vendeu ainda'})</> : li.next ? <> · próxima <strong style={{ color: 'var(--foreground)' }}>{li.next}</strong></> : ''}</p> })()}
                    {info.hourly && t.slots ? <HourlyRounds c={c} t={t} /> : t.standings.map(s => (
                      <div key={s.userId} data-row={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', fontSize: 12, borderBottom: '1px solid var(--border)', background: (info.hourly ? s.metric > 0 : info.tiers ? !!s.tierPrize : s.rank <= t.rule.winners && (info.race ? s.qualified : s.metric > 0)) ? 'rgba(34,197,94,.09)' : 'transparent', color: 'var(--foreground)' }}>
                        <span style={{ width: 24, textAlign: 'center', fontWeight: 800 }}>{s.rank <= 3 ? MEDALS[s.rank - 1] : `${s.rank}º`}</span>
                        <Avatar c={{ name: s.name, avatar_url: s.avatar_url ?? null }} size={24} /><span style={{ flex: 1, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}{!info.hourly && c.prize_mode === 'tiered' && s.rank <= t.rule.winners && (info.race ? s.qualified : s.metric > 0) && <span data-row-prize style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 700, color: '#d97706' }}>🎁 {prizeFor(c, t.team, s.rank) || '—'}</span>}</span>
                        <span style={{ color: 'var(--muted-foreground)', fontSize: 11 }}>{s.count} {s.count === 1 ? 'venda' : 'vendas'}</span>
                        <strong style={{ minWidth: 92, textAlign: 'right' }}>{info.hourly ? `${s.metric} ${s.metric === 1 ? 'rodada ganha' : 'rodadas ganhas'}` : info.tiers ? `${metricText(c.criterion, s.metric)}${s.tierPrize ? ` · 🎁 ${s.tierPrize}` : ''}` : info.race ? (s.qualified ? `✅ ${fmtDM(spDay(s.reachedAt!))}` : `${Math.round(s.progress * 100)}%`) : metricText(c.criterion, s.metric)}</strong>
                      </div>
                    ))}
                    {t.standings.length === 0 && <p style={{ margin: 0, padding: 14, fontSize: 12, color: 'var(--muted-foreground)' }}>Nenhum participante neste time.</p>}
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {c.status === 'published' && !c.finalized_at && <Btn data-act="refresh" disabled={busy} onClick={() => act({ action: 'refresh' })}><RefreshCw size={15} />Atualizar apuração agora</Btn>}
              <Btn data-act="dup-next" onClick={() => onDuplicate(c.id)}><Copy size={15} />Duplicar para a próxima semana</Btn>
            </div>
          </div>
        </>)}
      </motion.div>
    </div>
  )
}

function ConfirmDelete({ c, onCancel, onConfirm }: { c: ListItem; onCancel: () => void; onConfirm: () => void }) {
  const [busy, setBusy] = useState(false)
  const n = c.notified, running = c.status === 'published' && !c.finalized_at
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onCancel])
  return (
    <div data-confirm-delete role="dialog" aria-modal="true" onMouseDown={e => { if (e.target === e.currentTarget) onCancel() }} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(8,6,20,.62)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div initial={{ opacity: 0, scale: 0.94, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} style={{ width: 'min(440px,100%)', borderRadius: 20, background: 'var(--card)', border: '1px solid var(--border)', boxShadow: '0 30px 80px rgba(0,0,0,.45)', padding: 22 }}>
        <p style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--foreground)' }}>Excluir “{c.name}”?</p>
        <p style={{ margin: '6px 0 12px', fontSize: 12.5, color: 'var(--muted-foreground)' }}>Isso não dá pra desfazer. Vai ser apagado:</p>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7, color: 'var(--foreground)' }}>
          <li data-del="campanha">a campanha{running ? ' (que ainda está rodando — ela será encerrada)' : ''}</li>
          <li data-del="avisos">{n.notifications > 0 ? <><strong>{n.notifications} aviso{n.notifications > 1 ? 's' : ''}</strong> que ela já enviou ({n.deliveries} entrega{n.deliveries > 1 ? 's' : ''}) — somem do sininho de quem recebeu</> : 'nenhum aviso foi enviado, então não há avisos a apagar'}</li>
          <li data-del="ganhadores">{c.winners.length > 0 ? <>os <strong>{c.winners.length} ganhador{c.winners.length > 1 ? 'es' : ''}</strong> registrados e o controle de entrega dos prêmios</> : 'nenhum ganhador registrado'}</li>
        </ul>
        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <Btn data-del-cancel onClick={onCancel}>Cancelar</Btn>
          <Btn variant="dangersolid" data-del-confirm disabled={busy} onClick={() => { setBusy(true); onConfirm() }}><Trash2 size={15} />{busy ? 'Excluindo…' : 'Excluir definitivamente'}</Btn>
        </div>
      </motion.div>
    </div>
  )
}
