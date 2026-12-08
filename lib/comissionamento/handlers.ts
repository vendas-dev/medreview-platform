// ══ Comissionamento — regras do servidor (recebe o contexto pronto e devolve { status, json }) ═════
// Quem vê o quê: SUPERADMIN → todos os closers do time; CONSULTOR → só o PRÓPRIO comissionamento.
// Faturamento válido = o MESMO que soma para a meta em "Vendas Individuais": vendas (sem reembolso) pela DATA DA VENDA,
// atribuídas ao closer principal e ao co-closer (troca/transferência conta para quem ficou com a venda).
import { dateInSaoPaulo, monthBoundsSaoPaulo, todayInSaoPaulo } from '@/lib/timezone'
import { dbErr, hub, normName, papelNaVenda, resolveCloser, vendasDosClosers, type Ctx, type Filtros, type R } from '@/lib/vendas/handlers'
import { verticalPorRotulo } from '@/lib/vendas/format'
import { CONFIG_PADRAO, VERTICAIS_OAO, calcular, componentesDoTime, diasUteis, normalizarTier, ultimoMesAte, validarConfig, type CommissionConfig, type PorVertical, type Venda } from './calc'

export const MES_INICIAL = '2026-11'          // primeiro mês com comissionamento
export const TIMES_COMISSAO = ['OAO', 'R1']
const ok = (json: any, status = 200): R => ({ status, json })
const err = (status: number, error: string, extra: Record<string, any> = {}): R => ({ status, json: { error, ...extra } })
const isSuper = (c: Ctx) => c.role === 'superadmin'
const MES = /^\d{4}-(0[1-9]|1[0-2])$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIGRACAO = 'Falta rodar o SQL do Comissionamento no Supabase (migration-comissionamento-2-tabelas.sql).'
const dbE = (e: any): R => (/commission_|ramp/i.test(String(e?.message ?? '')) ? err(503, MIGRACAO, { migracao: true }) : dbErr(e))
const num = (x: any) => { const n = Number(x); return isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100

interface Setup {
  config: CommissionConfig; configOrigem: string | null
  salarios: { cargo: string; nivel: string; subnivel: number; fixo: number; rv: number; faixa: number | null }[]; salariosOrigem: string | null
  niveis: Map<string, { nivel: string; subnivel: number; origem: string }>
}
/** Config, tabela de cargos e níveis efetivos do mês: o que não existe no mês vem do último mês anterior configurado. Feriados valem só no próprio mês. */
/** A tabela de cargos (fixo/RV por nível e subnível) é a mesma para todos os times: fica guardada sob o time OAO. */
const TABELA_CARGOS = 'OAO'
async function carregarSetup(admin: any, month: string, team: string): Promise<{ setup?: Setup; erro?: R }> {
  const [c, s, l] = await Promise.all([
    admin.from('commission_config').select('*').eq('team', team).lte('month', month),
    admin.from('commission_salaries').select('*').eq('team', TABELA_CARGOS).lte('month', month),   // tabela de cargos única, vale para OAO e R1
    admin.from('commission_closer_levels').select('*').eq('team', team).lte('month', month),
  ])
  for (const x of [c, s, l]) if (x.error) return { erro: dbE(x.error) }
  const cg = ultimoMesAte((c.data ?? []) as any[], month)?.rows[0] as any
  const comps = componentesDoTime(team), r1 = team === 'R1'
  const w = cg?.weights ?? (r1 ? { medreview: 60, embaixadores: 40 } : CONFIG_PADRAO.weights)
  // R1: pesos + programa de embaixadores ficam no mesmo jsonb (weights). O atingimento de embaixadores é só do próprio mês (não herda).
  const pesoR1 = (k: string, pad: number) => (w[k] == null ? pad : num(w[k]))
  const config: CommissionConfig = {
    comps,
    weights: r1 ? { medreview: pesoR1('medreview', 60), embaixadores: pesoR1('embaixadores', 40) } : { anestreview: num(w.anestreview), oftreview: num(w.oftreview), ortopreview: num(w.ortopreview) },
    ...(r1 ? { emb: { ativo: w.embaixadores_ativo === true, att: cg && cg.month === month && w.emb_att && typeof w.emb_att === 'object' ? Object.fromEntries(Object.entries(w.emb_att as Record<string, unknown>).map(([k, v]) => [k, num(v)])) : {} } } : {}),
    weekend_pct: cg ? num(cg.weekend_pct) : CONFIG_PADRAO.weekend_pct, ramp_divisor: cg ? num(cg.ramp_divisor) || 2 : 2,
    holidays: cg && cg.month === month && Array.isArray(cg.holidays) ? cg.holidays : [],
    tiers: Array.isArray(cg?.tiers) ? cg.tiers.map(normalizarTier) : [],
  }
  const sal = ultimoMesAte((s.data ?? []) as any[], month)
  const niveis = new Map<string, { nivel: string; subnivel: number; origem: string }>()
  for (const r of ((l.data ?? []) as any[]).sort((a, b) => a.month.localeCompare(b.month))) niveis.set(r.user_id, { nivel: r.nivel, subnivel: r.subnivel, origem: r.month })
  return { setup: { config, configOrigem: cg?.month ?? null, salarios: (sal?.rows ?? []).map((r: any) => ({ cargo: r.cargo, nivel: r.nivel, subnivel: r.subnivel, fixo: num(r.fixo), rv: num(r.rv), faixa: r.faixa == null ? null : num(r.faixa) })).sort((a: any, b: any) => a.nivel.localeCompare(b.nivel) || a.subnivel - b.subnivel), salariosOrigem: sal?.month ?? null, niveis } }
}

function metasDe(g: any, comps: readonly string[]): { porVertical: PorVertical; total: number } {
  const por: PorVertical = Object.fromEntries(comps.map(c => [c, 0]))
  for (const [k, v] of Object.entries((g?.goals_by_vertical ?? {}) as Record<string, unknown>)) {
    const id = verticalPorRotulo(k); if (id && comps.includes(id)) por[id] = num(v)
  }
  return { porVertical: por, total: num(g?.goal_sales) }
}

/** Closer (tabela closers) que corresponde ao perfil: pelo hubspot_id ou, na falta, pelo nome. */
const acharCloser = (closers: any[], p: any) => closers.find(c => (hub(p.hubspot_id) && hub(c.hubspot_id) === hub(p.hubspot_id)) || normName(c.name) === normName(p.name) || normName(c.normalized_name) === normName(p.name)) ?? null
const faltaTabelaExcecoes = (e: any) => /commission_exceptions|does not exist|schema cache/i.test(String(e?.message ?? ''))
const COLS_EXC = 'id, occurred_at, value, vertical, product, lead_name, transaction_id, event_type, is_refunded, closer_id, closer_name, closer_hubspot_id, co_closer_id, co_closer_hubspot_id'

/** GET /api/comissionamento?month=YYYY-MM&team=OAO|R1|TODOS&closerId=<profile id>&inativos=1  (TODOS = só superadmin: junta OAO e R1, cada closer calculado pelas regras do seu time) */
export async function hComissionamento(ctx: Ctx, sp: URLSearchParams): Promise<R> {
  if ((sp.get('team') || '').toUpperCase() !== 'TODOS') return hComissionamentoTime(ctx, sp)
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const partes: R[] = []
  for (const t of TIMES_COMISSAO) { const q = new URLSearchParams(sp); q.set('team', t); const r = await hComissionamentoTime(ctx, q); if (r.status !== 200) return r; partes.push(r) }
  const closers = partes.flatMap(r => r.json.closers as any[]).sort((a, c) => c.total - a.total || a.name.localeCompare(c.name, 'pt-BR'))
  const tot = { fat: r2(closers.reduce((x, c) => x + c.fatTotal, 0)), rv_final: r2(closers.reduce((x, c) => x + c.rvFinal, 0)), fixo: r2(closers.reduce((x, c) => x + c.fixo, 0)), total: r2(closers.reduce((x, c) => x + c.total, 0)) }
  return ok({ elegivel: true, month: partes[0].json.month, team: 'TODOS', config: null, config_origem: null, dias_uteis: null, closers, totais: tot, truncated: partes.some(r => r.json.truncated), excecoes_pendente_migracao: partes.some(r => r.json.excecoes_pendente_migracao) })
}

async function hComissionamentoTime(ctx: Ctx, sp: URLSearchParams): Promise<R> {
  const month = sp.get('month') || todayInSaoPaulo().slice(0, 7)
  if (!MES.test(month)) return err(400, 'Mês inválido.')
  if (month < MES_INICIAL) return err(400, 'O comissionamento vale a partir de novembro/2026.')
  const team = (sp.get('team') || 'OAO').toUpperCase()
  if (!TIMES_COMISSAO.includes(team)) return err(400, 'Comissionamento disponível só para os times OAO e R1.')
  const superUser = isSuper(ctx)
  if (!superUser && (ctx.team ?? '').toUpperCase() !== team) return ok({ elegivel: false, month, team, closers: [], mensagem: 'O comissionamento do seu time ainda não está disponível.' })
  const comps = componentesDoTime(team)

  const closerFiltro = sp.get('closerId'); if (closerFiltro && closerFiltro !== 'todos' && !UUID.test(closerFiltro)) return err(400, 'Closer inválido.')
  const inativos = ['1', 'true'].includes(sp.get('inativos') ?? '')
  const { setup, erro } = await carregarSetup(ctx.admin, month, team); if (erro) return erro

  const [pr, cl] = await Promise.all([
    ctx.admin.from('profiles').select('id, name, team, hubspot_id, role, is_active, avatar_url'),
    ctx.admin.from('closers').select('id, name, normalized_name, hubspot_id'),
  ])
  if (pr.error) return dbE(pr.error); if (cl.error) return dbE(cl.error)
  let perfis = ((pr.data ?? []) as any[]).filter(p => (p.team ?? '').toString().toUpperCase() === team && p.role !== 'superadmin')
  if (!superUser) perfis = perfis.filter(p => p.id === ctx.userId)
  else {
    if (closerFiltro && closerFiltro !== 'todos') perfis = perfis.filter(p => p.id === closerFiltro)
    else if (!inativos) perfis = perfis.filter(p => p.is_active !== false)
  }
  const closerDe = (p: any) => acharCloser((cl.data ?? []) as any[], p)
  const refs = perfis.map(p => ({ perfil: p, closer: closerDe(p) }))

  const { data: goals, error: ge } = await ctx.admin.from('closer_goals').select('user_id, goal_sales, goals_by_vertical, ramp').eq('month', month)
  if (ge) return dbE(ge)
  const goalDe = new Map<string, any>(((goals ?? []) as any[]).map(g => [g.user_id, g]))

  const b = monthBoundsSaoPaulo(month)
  const f: Filtros = { from: b.start, to: b.end, vertical: null, recorrentes: true, inativos: false, team: null, closerId: null, status: null }
  const comCloser = refs.filter(r => r.closer).map(r => ({ id: r.closer.id as string, hubspot_id: (r.closer.hubspot_id ?? null) as string | null }))
  let rows: any[] = [], truncated = false
  if (comCloser.length) {
    const r = await vendasDosClosers(ctx, comCloser, f, 'id, occurred_at, value, vertical, closer_id, closer_hubspot_id, co_closer_id, co_closer_hubspot_id, transaction_id, product, lead_name')
    if (r.error) return dbE(r.error); rows = r.data!; truncated = r.truncated
  }

  // Exceções do mês: vendas incluídas à mão no cálculo de um closer (só comissionamento; a venda em si não muda).
  let excRows: any[] = [], excPendente = false
  { const r = await ctx.admin.from('commission_exceptions').select('*').eq('month', month).eq('team', team)
    if (r.error) { if (faltaTabelaExcecoes(r.error)) excPendente = true; else return dbE(r.error) } else excRows = ((r.data ?? []) as any[]).filter(e => refs.some(x => x.perfil.id === e.user_id)) }
  const vendaExc = new Map<string, any>()
  if (excRows.some(e => e.tipo !== 'retirar')) {
    const r = await ctx.admin.from('telao_events').select(COLS_EXC).in('transaction_id', [...new Set(excRows.filter(e => e.tipo !== 'retirar').map(e => e.transaction_id))]).eq('event_type', 'sale')
    if (r.error) return dbE(r.error); for (const x of (r.data ?? []) as any[]) if (!x.is_refunded) vendaExc.set(x.transaction_id, x)
  }

  const out = refs.map(({ perfil, closer }) => {
    const g = goalDe.get(perfil.id), m = metasDe(g, comps), ramp = !!g?.ramp
    const vendas: Venda[] = closer ? rows.filter(x => papelNaVenda(x, { id: closer.id, hubspot_id: closer.hubspot_id })).map(x => ({ date: dateInSaoPaulo(x.occurred_at), vertical: x.vertical, value: num(x.value), id: x.id, tx: x.transaction_id ?? null, produto: x.product ?? null, lead: x.lead_name ?? null, papel: papelNaVenda(x, { id: closer.id, hubspot_id: closer.hubspot_id }) })) : []
    const excecoes: any[] = []
    for (const e of excRows.filter(x => x.user_id === perfil.id && x.tipo === 'retirar')) {
      // Retirada: a venda continua existindo (e nos dashboards); só deixa de contar neste cálculo. Fica no extrato, marcada como retirada.
      const base = { id: e.id, tx: e.transaction_id, criada_em: e.created_at, tipo: 'retirar', motivo: e.motivo ?? null }
      const alvo = vendas.filter(v => v.tx === e.transaction_id)
      if (!alvo.length) { excecoes.push({ ...base, status: 'ausente', date: null, valor: 0, vertical: null, produto: null, lead: null, closer_original: null }); continue }
      for (const v of alvo) v.retirada = true
      excecoes.push({ ...base, status: 'ok', date: alvo[0].date, valor: r2(alvo.reduce((a, v) => a + v.value, 0)), vertical: alvo[0].vertical, produto: alvo[0].produto ?? null, lead: alvo[0].lead ?? null, closer_original: null })
    }
    for (const e of excRows.filter(x => x.user_id === perfil.id && x.tipo !== 'retirar')) {
      const x = vendaExc.get(e.transaction_id)
      const base = { id: e.id, tx: e.transaction_id, criada_em: e.created_at, tipo: 'adicionar', motivo: e.motivo ?? null }
      if (!x) { excecoes.push({ ...base, status: 'ausente', date: null, valor: 0, vertical: null, produto: null, lead: null, closer_original: null }); continue }
      const ja = vendas.some(v => v.id === x.id)
      excecoes.push({ ...base, status: ja ? 'duplicada' : 'ok', date: dateInSaoPaulo(x.occurred_at), valor: num(x.value), vertical: x.vertical, produto: x.product ?? null, lead: x.lead_name ?? null, closer_original: x.closer_name ?? null })
      if (!ja) vendas.push({ date: dateInSaoPaulo(x.occurred_at), vertical: x.vertical, value: num(x.value), id: x.id, tx: x.transaction_id, produto: x.product ?? null, lead: x.lead_name ?? null, papel: null, excecao: true })
    }
    const nv = setup!.niveis.get(perfil.id), sal = nv ? setup!.salarios.find(s => s.nivel === nv.nivel && s.subnivel === nv.subnivel) : null
    const avisos: string[] = []
    for (const e of excecoes) if (e.tipo === 'retirar') { if (e.status === 'ausente') avisos.push(`Retirada ${e.tx}: a venda não conta neste mês para este closer — nada foi retirado.`) } else if (e.status === 'ausente') avisos.push(`Exceção ${e.tx}: venda não encontrada ou reembolsada — não entrou no cálculo.`); else if (e.status === 'duplicada') avisos.push(`Exceção ${e.tx}: a venda já entra normalmente neste mês — não foi somada de novo.`)
    if (!closer) avisos.push('Sem cadastro de closer vinculado: nenhuma venda encontrada.')
    if (!nv) avisos.push('Sem nível/subnível definido (Configurações › Salários).')
    else if (!sal) avisos.push(`Nível ${nv.nivel} · sub ${nv.subnivel} não existe na tabela de cargos do mês.`)
    const embOn = team === 'R1' && setup!.config.emb?.ativo === true
    const comFat = comps.filter(c => c !== 'embaixadores')
    if (!g || (m.total <= 0 && comFat.every(v => !(m.porVertical[v] > 0)))) avisos.push('Sem meta cadastrada para o mês (Meta dos Closers).')
    else { const sem = comFat.filter(v => !(m.porVertical[v] > 0)); if (sem.length && team !== 'R1') avisos.push(`Sem meta em: ${sem.join(', ')}.`) }
    const embAtt = setup!.config.emb?.att[perfil.id]
    if (embOn && embAtt == null) avisos.push('Programa de embaixadores ativo, mas o atingimento de Embaixadores deste closer não foi informado (Configurações › Embaixadores): a parcela de Embaixadores entrou como 0%.')
    const res = calcular({ rv: sal?.rv ?? 0, fixo: sal?.fixo ?? 0, ramp, metas: m.porVertical, metaTotal: m.total, vendas, ...(embOn ? { attManual: { embaixadores: (embAtt ?? 0) / 100 } } : {}) }, setup!.config)
    return {
      id: perfil.id, team, weekend_pct: setup!.config.weekend_pct, ramp_divisor: setup!.config.ramp_divisor, name: perfil.name, avatar_url: perfil.avatar_url ?? null, ativo: perfil.is_active !== false,
      cargo: sal?.cargo ?? null, nivel: nv?.nivel ?? null, subnivel: nv?.subnivel ?? null, rv_ref: sal?.rv ?? 0,
      metas: m.porVertical, meta_total: m.total, vendas: vendas.length, avisos, excecoes, ...res,
    }
  }).sort((a, c) => c.total - a.total || a.name.localeCompare(c.name, 'pt-BR'))

  const tot = { fat: r2(out.reduce((s, c) => s + c.fatTotal, 0)), rv_final: r2(out.reduce((s, c) => s + c.rvFinal, 0)), fixo: r2(out.reduce((s, c) => s + c.fixo, 0)), total: r2(out.reduce((s, c) => s + c.total, 0)) }
  return ok({ elegivel: true, month, team, componentes: comps, config: setup!.config, config_origem: setup!.configOrigem, dias_uteis: diasUteis(month, setup!.config.holidays), closers: out, totais: tot, truncated, excecoes_pendente_migracao: excPendente })
}

/** GET /api/admin/comissionamento/config?month=&team= — tudo que o popup edita (já com a herança aplicada). */
export async function hConfigLer(ctx: Ctx, sp: URLSearchParams): Promise<R> {
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const month = sp.get('month') || todayInSaoPaulo().slice(0, 7); if (!MES.test(month)) return err(400, 'Mês inválido.')
  const team = (sp.get('team') || 'OAO').toUpperCase(); if (!TIMES_COMISSAO.includes(team)) return err(400, 'Time inválido.')
  const { setup, erro } = await carregarSetup(ctx.admin, month, team); if (erro) return erro
  const { data: perfis, error } = await ctx.admin.from('profiles').select('id, name, team, role, is_active, avatar_url').order('name')
  if (error) return dbE(error)
  const closers = ((perfis ?? []) as any[]).filter(p => (p.team ?? '').toString().toUpperCase() === team && p.role !== 'superadmin')
    .map(p => ({ id: p.id, name: p.name, ativo: p.is_active !== false, nivel: setup!.niveis.get(p.id)?.nivel ?? null, subnivel: setup!.niveis.get(p.id)?.subnivel ?? null }))
  return ok({ month, team, config: setup!.config, config_origem: setup!.configOrigem, salarios: setup!.salarios, salarios_origem: setup!.salariosOrigem, closers })
}

/** PUT /api/admin/comissionamento/config — grava a configuração DO MÊS (config, tabela de cargos e níveis dos closers). */
export async function hConfigSalvar(ctx: Ctx, body: any): Promise<R> {
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const month = String(body?.month ?? ''); if (!MES.test(month)) return err(400, 'Mês inválido.')
  const team = String(body?.team ?? 'OAO').toUpperCase(); if (!TIMES_COMISSAO.includes(team)) return err(400, 'Time inválido.')
  const v = validarConfig(body?.config, team); if (!v.ok) return err(400, v.error)
  const sal = Array.isArray(body?.salarios) ? body.salarios : null; if (!sal || !sal.length || sal.length > 100) return err(400, 'Tabela de cargos inválida.')
  const salarios: any[] = [], vistos = new Set<string>()
  for (const s of sal) {
    const cargo = String(s?.cargo ?? '').trim(), nivel = String(s?.nivel ?? '').trim(), sub = Number(s?.subnivel), fixo = Number(s?.fixo), rv = Number(s?.rv)
    const faixa = s?.faixa === null || s?.faixa === '' || s?.faixa === undefined ? null : Number(s.faixa)
    if (!cargo || !nivel || !Number.isInteger(sub) || sub < 1 || sub > 20 || !isFinite(fixo) || fixo < 0 || !isFinite(rv) || rv < 0 || (faixa !== null && !isFinite(faixa))) return err(400, 'Confira os campos da tabela de cargos (cargo, nível, subnível, fixo e RV).')
    const k = `${nivel}|${sub}`; if (vistos.has(k)) return err(400, `Nível ${nivel} · subnível ${sub} aparece duas vezes.`); vistos.add(k)
    salarios.push({ month, team: TABELA_CARGOS, cargo, nivel, subnivel: sub, fixo: r2(fixo), rv: r2(rv), faixa })
  }
  const lv = Array.isArray(body?.levels) ? body.levels : []
  const niveis: any[] = []
  for (const l of lv) {
    if (!UUID.test(String(l?.user_id ?? ''))) return err(400, 'Closer inválido nos níveis.')
    const nivel = String(l?.nivel ?? '').trim(), sub = Number(l?.subnivel)
    if (!nivel && !l?.subnivel) continue                                   // sem enquadramento: não grava
    if (!vistos.has(`${nivel}|${sub}`)) return err(400, `O nível ${nivel} · sub ${sub} escolhido para um closer não existe na tabela de cargos.`)
    niveis.push({ month, team, user_id: l.user_id, nivel, subnivel: sub })
  }
  const a = ctx.admin
  const c = await a.from('commission_config').upsert({ month, team, weights: team === 'R1' ? { ...v.value.weights, embaixadores_ativo: v.value.emb?.ativo === true, emb_att: v.value.emb?.att ?? {} } : v.value.weights, weekend_pct: v.value.weekend_pct, ramp_divisor: v.value.ramp_divisor, holidays: v.value.holidays.filter(d => d.startsWith(month + '-')), tiers: v.value.tiers, updated_by: ctx.userId, updated_at: new Date().toISOString() }, { onConflict: 'month,team' })
  if (c.error) return dbE(c.error)
  const s1 = await a.from('commission_salaries').upsert(salarios, { onConflict: 'month,team,nivel,subnivel' }); if (s1.error) return dbE(s1.error)
  const atual = await a.from('commission_salaries').select('nivel, subnivel').eq('month', month).eq('team', TABELA_CARGOS); if (atual.error) return dbE(atual.error)
  for (const r of (atual.data ?? []) as any[]) if (!vistos.has(`${r.nivel}|${r.subnivel}`)) { const d = await a.from('commission_salaries').delete().eq('month', month).eq('team', TABELA_CARGOS).eq('nivel', r.nivel).eq('subnivel', r.subnivel); if (d.error) return dbE(d.error) }
  if (niveis.length) { const l1 = await a.from('commission_closer_levels').upsert(niveis, { onConflict: 'month,team,user_id' }); if (l1.error) return dbE(l1.error) }
  const ids = new Set(niveis.map(n => n.user_id))
  const lAtual = await a.from('commission_closer_levels').select('user_id').eq('month', month).eq('team', team); if (lAtual.error) return dbE(lAtual.error)
  for (const r of (lAtual.data ?? []) as any[]) if (!ids.has(r.user_id)) { const d = await a.from('commission_closer_levels').delete().eq('month', month).eq('team', team).eq('user_id', r.user_id); if (d.error) return dbE(d.error) }
  return ok({ ok: true, month })
}

// ── Exceções: venda incluída à mão no comissionamento de UM closer em UM mês ─────────────────────────────
// Só superadmin. NÃO altera a venda (telao_events), nem a data, nem dashboards/faturamento: vale só para este cálculo.
const HP = /^[A-Za-z0-9._:\-]{3,100}$/
const MIGRACAO_EXC = 'Falta rodar o SQL das exceções no Supabase (migration-comissionamento-3-excecoes.sql).'
const MIGRACAO_EXC4 = 'Falta rodar o SQL da exceção de retirada no Supabase (migration-comissionamento-4-excecao-retirar.sql).'
const dbEx = (e: any): R => (faltaTabelaExcecoes(e) ? err(503, MIGRACAO_EXC, { migracao: true }) : dbE(e))

/** GET /api/admin/comissionamento/excecao?hp=<transaction_id> — dados principais da venda + exceções já cadastradas para ela. */
export async function hExcecaoBuscar(ctx: Ctx, sp: URLSearchParams): Promise<R> {
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const hp = (sp.get('hp') ?? '').trim(); if (!HP.test(hp)) return err(400, 'Digite o HP (transaction_id) da venda.')
  const teamQ = (sp.get('team') || 'OAO').toUpperCase()
  const v = await ctx.admin.from('telao_events').select(COLS_EXC).eq('transaction_id', hp); if (v.error) return dbE(v.error)
  const todas = (v.data ?? []) as any[]
  if (!todas.length) return err(404, 'Nenhuma venda encontrada com esse HP.')
  const vendas = todas.filter(x => x.event_type === 'sale')
  if (!vendas.length) return err(404, 'Esse HP existe, mas não é uma venda válida (pode ter sido reembolsada).')
  const cl = await ctx.admin.from('closers').select('id, name, hubspot_id'); if (cl.error) return dbE(cl.error)
  const nome = (id: any, h: any) => ((cl.data ?? []) as any[]).find(c => (id && c.id === id) || (hub(h) && hub(c.hubspot_id) === hub(h)))?.name ?? null
  const ex = await ctx.admin.from('commission_exceptions').select('*').eq('transaction_id', hp)
  const pr = await ctx.admin.from('profiles').select('id, name, team, role, hubspot_id, avatar_url, is_active'); if (pr.error) return dbE(pr.error)
  let excecoes: any[] = []
  if (ex.error) { if (!faltaTabelaExcecoes(ex.error)) return dbE(ex.error) } else {
    excecoes = ((ex.data ?? []) as any[]).map(e => ({ id: e.id, month: e.month, user_id: e.user_id, tipo: e.tipo === 'retirar' ? 'retirar' : 'adicionar', motivo: e.motivo ?? null, closer: ((pr.data ?? []) as any[]).find(p => p.id === e.user_id)?.name ?? null }))
  }
  // Quem tem papel nessa venda (closer ou co-closer) e, portanto, pode ter a venda RETIRADA do cálculo no mês da própria venda.
  const participantes = (x: any) => {
    const mesVenda = dateInSaoPaulo(x.occurred_at).slice(0, 7)
    if (x.is_refunded || mesVenda < MES_INICIAL) return []
    return ((pr.data ?? []) as any[]).filter(p => p.role !== 'superadmin' && TIMES_COMISSAO.includes((p.team ?? '').toString().toUpperCase())).flatMap(p => {
      const t = (p.team ?? '').toString().toUpperCase(), c = acharCloser((cl.data ?? []) as any[], p)
      const papel = c ? papelNaVenda(x, { id: c.id, hubspot_id: c.hubspot_id }) : null
      return papel && componentesDoTime(t).includes(x.vertical) ? [{ user_id: p.id, name: p.name, avatar_url: p.avatar_url ?? null, team: t, papel, month: mesVenda }] : []
    })
  }
  return ok({
    hp, excecoes, migracao_pendente: !!ex.error,
    vendas: vendas.map(x => ({
      id: x.id, transaction_id: x.transaction_id, data: dateInSaoPaulo(x.occurred_at), valor: num(x.value), vertical: x.vertical, produto: x.product ?? null, lead: x.lead_name ?? null,
      participantes: participantes(x),
      closer: x.closer_name ?? nome(x.closer_id, x.closer_hubspot_id), co_closer: nome(x.co_closer_id, x.co_closer_hubspot_id), reembolsada: !!x.is_refunded,
      entra: teamQ === 'TODOS' ? TIMES_COMISSAO.some(t => componentesDoTime(t).includes(x.vertical)) : componentesDoTime(teamQ).includes(x.vertical),
    })),
  })
}

/** POST { transaction_id, user_id, month?, tipo?: 'adicionar' | 'retirar', motivo? }
 *  adicionar: inclui a venda no cálculo do closer naquele mês.
 *  retirar:   tira do cálculo do closer uma venda que hoje conta para ele (o mês é sempre o da própria venda). */
export async function hExcecaoAdicionar(ctx: Ctx, body: any): Promise<R> {
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const tipo = body?.tipo === undefined ? 'adicionar' : body.tipo; if (tipo !== 'adicionar' && tipo !== 'retirar') return err(400, 'Tipo de exceção inválido.')
  const hp = String(body?.transaction_id ?? '').trim(); if (!HP.test(hp)) return err(400, 'HP inválido.')
  const userId = String(body?.user_id ?? ''); if (!UUID.test(userId)) return err(400, 'Escolha o closer.')
  const motivo = body?.motivo == null || body.motivo === '' ? null : String(body.motivo).trim().replace(/\s+/g, ' ')
  if (motivo !== null && motivo.length > 300) return err(400, 'O motivo pode ter no máximo 300 caracteres.')
  const pf = await ctx.admin.from('profiles').select('id, name, team, role, hubspot_id').eq('id', userId).maybeSingle(); if (pf.error) return dbE(pf.error)
  const perfil = pf.data as any
  const team = ((perfil?.team ?? '') as string).toString().toUpperCase()          // o time vem do cadastro do closer (a tela pode estar sem filtro de time)
  if (!perfil || !TIMES_COMISSAO.includes(team) || perfil.role === 'superadmin') return err(400, 'Esse closer não está no comissionamento (times OAO e R1).')
  const v = await ctx.admin.from('telao_events').select(COLS_EXC).eq('transaction_id', hp).eq('event_type', 'sale'); if (v.error) return dbE(v.error)
  const venda = ((v.data ?? []) as any[])[0]
  if (!venda) return err(404, 'Venda não encontrada (ou reembolsada).')
  const mesVenda = dateInSaoPaulo(venda.occurred_at).slice(0, 7)
  const month = tipo === 'retirar' ? mesVenda : String(body?.month ?? ''); if (!MES.test(month)) return err(400, 'Escolha o mês.')
  if (month < MES_INICIAL) return err(400, 'O comissionamento vale a partir de novembro/2026.')
  const mesBR = `${month.slice(5)}/${month.slice(0, 4)}`
  const cl = await ctx.admin.from('closers').select('id, name, normalized_name, hubspot_id'); if (cl.error) return dbE(cl.error)
  const closer = acharCloser((cl.data ?? []) as any[], perfil)
  const contaNormal = !!closer && mesVenda === month && !!papelNaVenda(venda, { id: closer.id, hubspot_id: closer.hubspot_id })
  if (venda.is_refunded) return err(400, tipo === 'retirar' ? 'Venda reembolsada já não conta no comissionamento: não há o que retirar.' : 'Venda reembolsada não pode entrar no comissionamento.')
  if (!componentesDoTime(team).includes(venda.vertical)) return err(400, team === 'R1' ? 'Essa venda não é de Med-Review R1, então não entra no comissionamento do R1.' : 'Essa venda é de uma vertical que não entra no comissionamento do OAO (Anest, Oft ou Ortop).')
  if (tipo === 'adicionar' && contaNormal) return err(400, `Essa venda já entra normalmente no comissionamento de ${perfil.name} em ${mesBR}.`)
  if (tipo === 'retirar' && !contaNormal) return err(400, `Essa venda não conta no comissionamento de ${perfil.name} em ${mesBR} (ele não tem papel nela nesse mês), então não há o que retirar. Para tirar uma venda que foi adicionada por exceção, remova a exceção.`)
  // A mesma venda não pode ser adicionada e retirada no mesmo closer/mês: o usuário remove a anterior primeiro.
  const ja = await ctx.admin.from('commission_exceptions').select('*').eq('month', month).eq('team', team).eq('user_id', userId).eq('transaction_id', hp)
  if (ja.error) return dbEx(ja.error)
  const outra = ((ja.data ?? []) as any[]).find(e => (e.tipo === 'retirar' ? 'retirar' : 'adicionar') !== tipo)
  if (outra) return err(409, `Já existe uma exceção de ${outra.tipo === 'retirar' ? 'retirada' : 'inclusão'} dessa venda para ${perfil.name} em ${mesBR}. Remova-a antes de criar a de ${tipo === 'retirar' ? 'retirada' : 'inclusão'}.`)
  const linha: Record<string, unknown> = { month, team, user_id: userId, transaction_id: hp, created_by: ctx.userId }
  if (tipo === 'retirar' || motivo !== null) { linha.tipo = tipo; linha.motivo = motivo }
  const r = await ctx.admin.from('commission_exceptions').upsert(linha, { onConflict: 'month,team,user_id,transaction_id' })
  if (r.error) return /tipo|motivo/i.test(String(r.error.message)) ? err(503, MIGRACAO_EXC4, { migracao: true }) : dbEx(r.error)
  return ok({ ok: true, closer: perfil.name, month, tipo })
}

/** DELETE { id } — tira a venda do cálculo (a venda em si nunca foi alterada). */
export async function hExcecaoRemover(ctx: Ctx, body: any): Promise<R> {
  if (!isSuper(ctx)) return err(403, 'Somente superadmin.')
  const id = String(body?.id ?? ''); if (!UUID.test(id)) return err(400, 'Exceção inválida.')
  const r = await ctx.admin.from('commission_exceptions').delete().eq('id', id); if (r.error) return dbEx(r.error)
  return ok({ ok: true })
}
