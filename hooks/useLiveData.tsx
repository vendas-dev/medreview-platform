'use client'
import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { TelaoEvent, Closer, Goal, MonthRevenue, VerticalId } from '@/lib/telao/types'
import { todayStart, monthStart, monthKey, todayKey } from '@/lib/telao/format'
import { todayInSaoPaulo } from '@/lib/timezone'
import { aplicarMetaRadarHoje, usaMetaRadarHoje } from '@/lib/telao/metaRadarHoje'

interface LiveDataContext {
  events:       TelaoEvent[]
  closers:      Closer[]
  goals:        Goal[]
  monthRevenue: MonthRevenue
  latest:       TelaoEvent | null
  clearLatest:  () => void
  loading:      boolean
  refetch:      () => void
}

const Ctx = createContext<LiveDataContext>({
  events: [], closers: [], goals: [], monthRevenue: { overall: 0, byVertical: {} as any },
  latest: null, clearLatest: () => {}, loading: true, refetch: () => {},
})

// A cada quantos ms o telão busca os dados de novo, além do realtime e do
// foco/visibilidade da aba. Rede de segurança: garante que um telão
// deixado aberto numa TV/monitor da sala (sem ninguém trocar de aba)
// continue atualizando sozinho, mesmo que o realtime tenha algum problema
// de entrega — é esse polling que alimenta a celebração de venda hoje,
// já que o realtime não estava entregando os eventos de INSERT.
const POLL_MS = 15_000

// Meta de hoje do Radar (só nas datas de lib/telao/metaRadarHoje.ts): busca no servidor no máximo 1x por minuto e guarda o último valor bom,
// então uma falha de rede nunca derruba a meta (cai no cálculo de sempre se nunca deu certo).
let radarCache: { dia: string; em: number; valor: number | null } = { dia: '', em: 0, valor: null }
async function metaRadarDeHoje(hojeSP: string): Promise<number | null> {
  if (radarCache.dia === hojeSP && Date.now() - radarCache.em < 60_000) return radarCache.valor
  try {
    const res = await fetch('/api/telao/meta-radar', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!res.ok) throw new Error(String(res.status))
    const j = await res.json()
    const valor = j?.date === hojeSP && typeof j?.meta === 'number' && j.meta > 0 ? j.meta : null
    radarCache = { dia: hojeSP, em: Date.now(), valor }
    return valor
  } catch {
    radarCache = { dia: hojeSP, em: Date.now() - 45_000, valor: radarCache.dia === hojeSP ? radarCache.valor : null }       // tenta de novo em ~15s, mantendo o último valor bom
    return radarCache.valor
  }
}

export function LiveDataProvider({ children }: { children: React.ReactNode }) {
  const [events,       setEvents]       = useState<TelaoEvent[]>([])
  const [closers,      setClosers]      = useState<Closer[]>([])
  const [goals,        setGoals]        = useState<Goal[]>([])
  const [monthRevenue, setMonthRevenue] = useState<MonthRevenue>({ overall: 0, byVertical: {} as any })
  const [latest,       setLatest]       = useState<TelaoEvent | null>(null)
  const [loading,      setLoading]      = useState(true)
  const seenIds = useRef(new Set<string>())
  // Primeira carga não deve "celebrar" nada — senão, ao abrir a página,
  // toda venda do dia (já antiga) dispararia a celebração de uma vez.
  const isInitialLoad = useRef(true)

  // ── Fetch ──────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    const supabase = createClient()

    // Eventos do dia
    const { data: eventsData } = await supabase
      .from('telao_events')
      .select('*')
      .gte('occurred_at', todayStart())
      .order('occurred_at', { ascending: false })
      .limit(500)

    // Closers
    const { data: closersData } = await supabase
      .from('closers')
      .select('*')
      .order('name')

    // ── Metas ──────────────────────────────────────────────────
    // Não são mais definidas no telão (/telao/settings) — agora vêm sempre
    // de /intel/goals (tabela company_goals: "Meta Geral" e "Metas por
    // Vertical", por mês). Sintetizamos aqui o mesmo formato de Goal que o
    // resto do telão já espera (period/period_key/vertical/target_value),
    // pra não precisar mexer em GoalBar nem no restante do componente.
    const monthKeyStr = monthKey()
    const { data: companyGoalsRaw } = await supabase
      .from('company_goals')
      .select('scope, goal_value')
      .eq('month', monthKeyStr)
    const goalMap = Object.fromEntries((companyGoalsRaw ?? []).map((g: any) => [g.scope, Number(g.goal_value) || 0]))

    // company_goals usa o nome por extenso da vertical (ex: "Anest-Review"),
    // o telão usa a chave curta (ex: "anestreview") — precisa converter.
    const VERT_LABEL_TO_KEY: Record<string, VerticalId> = {
      'Med-Review R1': 'medreview', 'Anest-Review': 'anestreview',
      'Oft-Review': 'oftreview', 'Ortop-Review': 'ortopreview',
    }

    // Receita mensal — PAGINADA: o Supabase entrega no máximo 1.000 linhas por consulta e corta em silêncio;
    // num mês forte (Black, vestibular…) passa disso e a receita do mês ficava menor do que a real.
    // Pede de 1.000 em 1.000 e só para quando vem uma página vazia.
    const monthData: { value: number | null; vertical: string; occurred_at: string }[] = []
    for (let from = 0, page = 0; page < 200; page++) {
      const { data: pageRows } = await supabase
        .from('telao_events')
        .select('value, vertical, occurred_at')
        .eq('event_type', 'sale')
        .gte('occurred_at', monthStart())
        .not('value', 'is', null)
        .order('occurred_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + 999)
      if (!pageRows || pageRows.length === 0) break
      monthData.push(...(pageRows as { value: number | null; vertical: string; occurred_at: string }[]))
      from += pageRows.length
    }

    const mr: MonthRevenue = { overall: 0, byVertical: {} as Record<VerticalId, number> }
    // Vendido HOJE (geral e por vertical): a meta do dia parte do que faltava ao COMEÇAR o dia, então as vendas de hoje não podem sair dela.
    const inicioHoje = new Date(todayStart()).getTime()
    const hoje: { overall: number; byVertical: Record<string, number> } = { overall: 0, byVertical: {} }
    for (const row of (monthData ?? [])) {
      const v = row.value ?? 0
      mr.overall += v
      const vk = row.vertical as VerticalId
      mr.byVertical[vk] = (mr.byVertical[vk] ?? 0) + v
      if (new Date(row.occurred_at).getTime() >= inicioHoje) { hoje.overall += v; hoje.byVertical[vk] = (hoje.byVertical[vk] ?? 0) + v }
    }

    // Meta do dia = (meta mensal − realizado ATÉ ONTEM) ÷ dias restantes
    // (incluindo hoje) — as vendas de hoje não saem da meta de hoje (senão
    // elas contam duas vezes: no que falta e no que já foi feito) — não é uma divisão fixa por 30, ela "respira" com o
    // ritmo real: atrasou, a meta diária sobe; adiantou, desce. Dá o norte
    // de quanto precisa vender HOJE pra continuar no caminho de bater a meta.
    const todaySP = todayInSaoPaulo()
    const [anoSP, mesSP] = todaySP.split('-').map(Number)
    const diasNoMes    = new Date(anoSP, mesSP, 0).getDate()
    const diaAtual      = Number(todaySP.slice(8, 10))
    const diasRestantes = Math.max(diasNoMes - diaAtual + 1, 1) // +1 inclui hoje

    function metaDoDia(metaMensal: number, jaRealizadoNoMes: number): number {
      if (metaMensal <= 0) return 0
      const restante = Math.max(metaMensal - jaRealizadoNoMes, 0)
      return restante / diasRestantes
    }

    const synthGoals: Goal[] = []
    const metaGeralMensal = goalMap['geral'] ?? 0
    if (metaGeralMensal > 0) {
      synthGoals.push({ id: 'geral-month', period: 'month', period_key: monthKeyStr, vertical: null, target_value: metaGeralMensal } as unknown as Goal)
      synthGoals.push({ id: 'geral-day',   period: 'day',   period_key: todayKey(),  vertical: null, target_value: metaDoDia(metaGeralMensal, mr.overall - hoje.overall) } as unknown as Goal)
    }
    for (const [label, key] of Object.entries(VERT_LABEL_TO_KEY)) {
      const metaVert = goalMap[label] ?? 0
      if (metaVert <= 0) continue
      synthGoals.push({ id: `${key}-month`, period: 'month', period_key: monthKeyStr, vertical: key, target_value: metaVert } as unknown as Goal)
      synthGoals.push({ id: `${key}-day`,   period: 'day',   period_key: todayKey(),  vertical: key, target_value: metaDoDia(metaVert, (mr.byVertical[key] ?? 0) - (hoje.byVertical[key] ?? 0)) } as unknown as Goal)
    }

    const evs = (eventsData ?? []) as TelaoEvent[]

    // ── Detecção de eventos novos via diff ──────────────────────────
    // Rede de segurança pro caso do realtime não entregar: compara o que
    // acabou de chegar com o que já tinha sido visto antes (seenIds, o
    // MESMO conjunto que o realtime usa) — se achar algo novo, alimenta
    // 'latest' exatamente como o realtime faria, disparando a celebração
    // de venda pelo mesmo caminho. Nunca roda na primeira carga
    // (isInitialLoad), senão toda venda já existente do dia dispararia
    // celebração de uma vez ao abrir a página.
    if (!isInitialLoad.current) {
      const newOnes = evs.filter(e => !seenIds.current.has(e.id))
      if (newOnes.length > 0) {
        const mostRecent = [...newOnes].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0]
        setLatest(mostRecent)
      }
    } else {
      isInitialLoad.current = false
    }

    evs.forEach(e => seenIds.current.add(e.id))

    setEvents(evs)
    setClosers((closersData ?? []) as Closer[])
    setGoals(usaMetaRadarHoje(todaySP) ? aplicarMetaRadarHoje(synthGoals, todaySP, await metaRadarDeHoje(todaySP)) : synthGoals)
    setMonthRevenue(mr)
    setLoading(false)
  }, [])

  // Fetch inicial + refetch em focus/visibility + POLLING periódico
  // (rede de segurança pra telão deixado aberto sem ninguém trocar de aba)
  useEffect(() => {
    fetchAll()

    const onFocus = () => fetchAll()
    const onVis   = () => { if (document.visibilityState === 'visible') fetchAll() }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    const pollId = setInterval(fetchAll, POLL_MS)

    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
      clearInterval(pollId)
    }
  }, [fetchAll])

  // ── Realtime ───────────────────────────────────────────────
  // Mantido rodando em paralelo — se algum dia voltar a entregar eventos
  // (ou entregar de forma intermitente), só acelera a atualização; o
  // polling acima garante que tudo funciona de qualquer forma mesmo que o
  // realtime continue não entregando nada.
  useEffect(() => {
    const supabase = createClient()

    const channel = supabase
      .channel(`telao-realtime-${Math.random()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'telao_events' }, (payload) => {
        const ev = payload.new as TelaoEvent
        if (seenIds.current.has(ev.id)) return
        seenIds.current.add(ev.id)

        // Só adiciona ao feed se for do dia atual
        const evDate = new Date(ev.occurred_at)
        const today  = new Date(); today.setHours(0,0,0,0)
        if (evDate >= today) {
          setEvents(prev => [ev, ...prev])
          setLatest(ev)
        }

        // Sempre incrementa receita mensal se for sale do mês corrente
        if (ev.event_type === 'sale' && ev.value) {
          const evMonth = new Date(ev.occurred_at)
          const now     = new Date()
          if (evMonth.getFullYear() === now.getFullYear() && evMonth.getMonth() === now.getMonth()) {
            setMonthRevenue(prev => ({
              overall:    prev.overall + (ev.value ?? 0),
              byVertical: {
                ...prev.byVertical,
                [ev.vertical]: (prev.byVertical[ev.vertical as VerticalId] ?? 0) + (ev.value ?? 0),
              },
            }))
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'company_goals' }, () => {
        // Metas mudaram em /intel/goals — refaz a busca completa (ela já
        // recalcula a meta do dia com base no realizado mais atual).
        fetchAll()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [fetchAll])

  return (
    <Ctx.Provider value={{
      events, closers, goals, monthRevenue,
      latest, clearLatest: () => setLatest(null),
      loading, refetch: fetchAll,
    }}>
      {children}
    </Ctx.Provider>
  )
}

export function useLiveData() { return useContext(Ctx) }
