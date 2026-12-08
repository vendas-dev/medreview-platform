// ══ Comissionamento OAO — motor de cálculo (puro: sem banco, sem React) ═════════════════════════
// Regra (prompt do comissionamento):
//   variável mensal = RV de referência × [ Σ peso_v × (faturamento válido_v ÷ meta_v) ]   (pesos padrão 40/40/20; sem teto de 100%)
//   rampagem: variável mensal = RV de referência ÷ divisor (2), independente do atingimento.
//   acelerador de fim de semana/feriado: a parcela da variável atribuível às vendas de sáb/dom/feriado (mesma fórmula ponderada,
//     mesmas metas por vertical) × weekend_pct (10%). A parcela original JÁ está na variável; o acelerador é só o extra.
//   acelerador de atingimento (degraus do mês): o degrau mais alto cujo mínimo global foi batido (e, se o degrau exigir,
//     o mínimo POR vertical — ex.: 80% em Anest, 80% em Oft e 100% em Ortop) acrescenta bonus_pct % sobre a variável mensal.
//   RV final = variável mensal + acelerador de fim de semana + acelerador de atingimento. Total = fixo + RV final.
// Premiação de campanha (ex.: Black Friday) é TOTALMENTE À PARTE: não entra em nenhuma conta deste motor, nem soma, nem é usada como base.
// Rampagem NÃO recebe aceleradores (ambos dependem de atingimento, e a regra diz "independente do atingimento").

export const VERTICAIS_OAO = ['anestreview', 'oftreview', 'ortopreview'] as const
export type VerticalOAO = (typeof VERTICAIS_OAO)[number]
// R1: dois componentes. Inbound = vendas Med-Review R1 (faturamento ÷ meta). Embaixadores = % de atingimento remunerável informado à mão (sem faturamento próprio).
export const VERTICAIS_R1 = ['medreview', 'embaixadores'] as const
export const componentesDoTime = (team: string): readonly string[] => (team.toUpperCase() === 'R1' ? VERTICAIS_R1 : VERTICAIS_OAO)
export type PorVertical = Record<string, number>

/** Mínimo de atingimento (%) exigido em CADA vertical para um degrau valer; null = sem exigência naquela vertical. */
export type MinPorVertical = Record<VerticalOAO, number | null>
export interface Tier { min_global: number; bonus_pct: number; min_vertical: MinPorVertical }
export const semMinimos = (): MinPorVertical => ({ anestreview: null, oftreview: null, ortopreview: null })
const ROTULO_CURTO: Record<VerticalOAO, string> = { anestreview: 'Anest', oftreview: 'Oft', ortopreview: 'Ortop' }
/** Degrau vindo do banco/tela → formato atual. Aceita o formato antigo (um mínimo só para todas as verticais: min_each_vertical). */
export function normalizarTier(t: any): Tier {
  const n = (x: any) => (x == null || x === '' || !isFinite(Number(x)) ? null : Number(x))
  const mv = semMinimos(), antigo = n(t?.min_each_vertical)
  for (const v of VERTICAIS_OAO) mv[v] = n(t?.min_vertical?.[v]) ?? (t?.min_vertical == null ? antigo : null)
  return { min_global: Number(t?.min_global) || 0, bonus_pct: Number(t?.bonus_pct) || 0, min_vertical: mv }
}
/** "pelo menos 80% em Anest, 80% em Oft e 100% em Ortop" (só as verticais com exigência; vazio se não houver). */
export function textoMinimos(mv: MinPorVertical): string {
  const l = VERTICAIS_OAO.filter(v => mv[v] != null).map(v => `${mv[v]}% em ${ROTULO_CURTO[v]}`)
  return l.length === 0 ? '' : `pelo menos ${l.length === 1 ? l[0] : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]}`
}
export interface CommissionConfig {
  weights: PorVertical            // % (soma 100)
  weekend_pct: number             // %
  ramp_divisor: number
  holidays: string[]              // YYYY-MM-DD
  tiers: Tier[]
  comps?: readonly string[]       // componentes do time (padrão: as 3 verticais do OAO)
  /** Só R1: programa de embaixadores. Desligado ⇒ Inbound vale 100% da variável. `att` = % de atingimento remunerável por perfil (só do próprio mês). */
  emb?: { ativo: boolean; att: Record<string, number> }
}
/** Pesos que valem de fato: no R1 sem programa de embaixadores, 100% Inbound (Med-Review R1). */
export function pesosEfetivos(cfg: CommissionConfig): PorVertical {
  const comps = cfg.comps ?? VERTICAIS_OAO
  if (comps.includes('embaixadores') && !cfg.emb?.ativo) return Object.fromEntries(comps.map(c => [c, c === 'medreview' ? 100 : 0]))
  return cfg.weights
}
export const CONFIG_PADRAO: CommissionConfig = {
  weights: { anestreview: 40, oftreview: 40, ortopreview: 20 }, weekend_pct: 10, ramp_divisor: 2, holidays: [], tiers: [],
}
export interface Venda {
  date: string; vertical: string; value: number   // date = YYYY-MM-DD de São Paulo (data da venda)
  id?: string | number; tx?: string | null; produto?: string | null; lead?: string | null; papel?: 'principal' | 'co' | null   // só para o extrato
  excecao?: boolean                // venda incluída à mão no cálculo deste closer/mês (não muda nada fora do comissionamento)
  retirada?: boolean               // venda retirada à mão do cálculo deste closer/mês (exceção de retirada): aparece no extrato, mas não conta
}
/** Uma venda no extrato. `contrib` = quanto ela rende da variável (RV × peso × valor ÷ meta); null em rampagem ou vertical sem meta/fora das 3. */
export interface LinhaExtrato {
  id: string | number | null; tx: string | null; date: string; diaSemana: string; produto: string | null; lead: string | null; papel: 'principal' | 'co' | null
  excecao: boolean
  retirada: boolean
  vertical: string; value: number; entra: boolean; naoUtil: boolean; motivoNaoUtil: 'feriado' | 'sabado' | 'domingo' | null
  contrib: number | null; aceleradorFds: number | null
}
export interface PorVerticalExtrato { vertical: string; manual?: boolean; peso: number; fat: number; meta: number; att: number; contrib: number; fatFds: number; contribFds: number }
export interface CloserInput {
  rv: number; fixo: number; ramp: boolean
  metas: PorVertical; metaTotal: number     // R$ do mês (por vertical e total)
  attManual?: PorVertical                   // componentes sem faturamento (R1 · embaixadores): atingimento em fração (0,8 = 80%)
  vendas: Venda[]
}
export interface Resultado {
  fat: PorVertical; fatTotal: number; foraDasVerticais: number
  retiradas: { vendas: number; valor: number }   // vendas retiradas do cálculo por exceção (não entram em nada)
  att: PorVertical; attGlobal: number              // 0..n (1 = 100%)
  semMeta: string[]
  variavelBase: number                             // fórmula ponderada (sem rampagem)
  variavelMensal: number                           // com rampagem aplicada
  ramp: boolean
  fds: { vendas: number; fat: PorVertical; parcela: number; acelerador: number }
  tier: { aplicado: Tier | null; pct: number; bonus: number; barrado: string | null }
  linhas: LinhaExtrato[]; porVertical: PorVerticalExtrato[]
  rvFinal: number; fixo: number; total: number
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
const zero = (comps: readonly string[] = VERTICAIS_OAO): PorVertical => Object.fromEntries(comps.map(c => [c, 0]))
const NOMES_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const dow = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay()          // 0 dom … 6 sáb
export const ehNaoUtil = (d: string, feriados: Set<string>) => dow(d) === 0 || dow(d) === 6 || feriados.has(d)

/** Soma ponderada Σ peso × (fat ÷ meta). Vertical sem meta contribui 0 (e é avisada). */
function ponderado(comps: readonly string[], fat: PorVertical, metas: PorVertical, w: PorVertical, manual?: PorVertical): number {
  let s = 0
  for (const v of comps) { if (manual && v in manual) s += ((w[v] ?? 0) / 100) * manual[v]; else if (metas[v] > 0) s += ((w[v] ?? 0) / 100) * (fat[v] / metas[v]) }
  return s
}

export function calcular(inp: CloserInput, cfg: CommissionConfig): Resultado {
  const comps = cfg.comps ?? VERTICAIS_OAO, w = pesosEfetivos(cfg)
  const manual = inp.attManual && comps.some(c => c in (inp.attManual ?? {})) ? inp.attManual : undefined
  const feriados = new Set(cfg.holidays)
  const fat = zero(comps), fatNU = zero(comps); let fora = 0, nVendasNU = 0, nRet = 0, valRet = 0
  for (const v of inp.vendas) {
    const val = Number(v.value) || 0
    if (v.retirada) { nRet++; valRet += val; continue }                   // retirada por exceção: não conta em faturamento, atingimento, variável nem acelerador
    if (!comps.includes(v.vertical) || (manual && v.vertical in manual)) { fora += val; continue }
    const k = v.vertical
    fat[k] += val
    if (ehNaoUtil(v.date, feriados)) { fatNU[k] += val; nVendasNU++ }   // feriado em fim de semana: conta UMA vez (é uma venda só)
  }
  const comFat = comps.filter(c => !(manual && c in manual))             // componentes que vêm de venda (faturamento ÷ meta)
  const fatTotal = comFat.reduce((s, c) => s + fat[c], 0)
  const semMeta = comFat.filter(v => !(inp.metas[v] > 0))
  const att = zero(comps); for (const v of comps) att[v] = manual && v in manual ? manual[v] : inp.metas[v] > 0 ? fat[v] / inp.metas[v] : 0
  const metaGlobal = inp.metaTotal > 0 ? inp.metaTotal : comFat.reduce((s, c) => s + (inp.metas[c] || 0), 0)
  const attGlobal = metaGlobal > 0 ? fatTotal / metaGlobal : 0

  const variavelBase = r2(inp.rv * ponderado(comps, fat, inp.metas, w, manual))
  const variavelMensal = inp.ramp ? r2(inp.rv / (cfg.ramp_divisor || 2)) : variavelBase

  const parcela = inp.ramp ? 0 : r2(inp.rv * ponderado(comps, fatNU, inp.metas, w))
  const acelFds = r2(parcela * cfg.weekend_pct / 100)

  // Degrau de atingimento: o mais alto que o closer alcançou.
  let aplicado: Tier | null = null, barrado: string | null = null
  if (!inp.ramp) {
    const ordenados = [...cfg.tiers].sort((a, b) => b.min_global - a.min_global)
    for (const t of ordenados) {
      if (attGlobal * 100 + 1e-9 < t.min_global) continue
      if (VERTICAIS_OAO.some(v => comps.includes(v) && t.min_vertical[v] != null && att[v] * 100 + 1e-9 < t.min_vertical[v]!)) {
        barrado ??= `${t.min_global}% da meta exige ${textoMinimos(t.min_vertical)}`
        continue
      }
      aplicado = t; break
    }
  }
  const pct = aplicado?.bonus_pct ?? 0
  const bonus = r2(variavelMensal * pct / 100)
  const rvFinal = r2(variavelMensal + acelFds + bonus)

  // Extrato: cada venda com a sua parte da variável (mesma fórmula, aplicada venda a venda; a soma bate com a variável ponderada, a menos de centavos de arredondamento).
  const linhas: LinhaExtrato[] = inp.vendas.map((v): LinhaExtrato => {
    const val = Number(v.value) || 0, entra = !v.retirada && comFat.includes(v.vertical), k = v.vertical
    const nu = entra && ehNaoUtil(v.date, feriados), d = dow(v.date)
    const contrib = entra && !inp.ramp && inp.metas[k] > 0 ? inp.rv * ((w[k] ?? 0) / 100) * (val / inp.metas[k]) : null
    return {
      id: v.id ?? null, tx: v.tx ?? null, date: v.date, diaSemana: NOMES_DIA[d], produto: v.produto ?? null, lead: v.lead ?? null, papel: v.papel ?? null, excecao: !!v.excecao, retirada: !!v.retirada,
      vertical: v.vertical, value: r2(val), entra, naoUtil: nu, motivoNaoUtil: !nu ? null : feriados.has(v.date) ? 'feriado' : d === 0 ? 'domingo' : 'sabado',
      contrib: contrib == null ? null : Math.round(contrib * 10000) / 10000,
      aceleradorFds: contrib != null && nu ? Math.round(contrib * cfg.weekend_pct / 100 * 10000) / 10000 : null,
    }
  }).sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)))
  const porVertical: PorVerticalExtrato[] = comps.map(v => {
    const man = !!(manual && v in manual)
    return {
      vertical: v, peso: w[v] ?? 0, fat: r2(fat[v]), meta: inp.metas[v] || 0, att: att[v], manual: man,
      contrib: inp.ramp ? 0 : man ? r2(inp.rv * ((w[v] ?? 0) / 100) * att[v]) : !(inp.metas[v] > 0) ? 0 : r2(inp.rv * ((w[v] ?? 0) / 100) * att[v]),
      fatFds: r2(fatNU[v]), contribFds: inp.ramp || man || !(inp.metas[v] > 0) ? 0 : r2(inp.rv * ((w[v] ?? 0) / 100) * (fatNU[v] / inp.metas[v])),
    }
  })
  return {
    linhas, porVertical,
    fat: Object.fromEntries(comps.map(c => [c, r2(fat[c])])), fatTotal: r2(fatTotal), foraDasVerticais: r2(fora), retiradas: { vendas: nRet, valor: r2(valRet) },
    att, attGlobal, semMeta, variavelBase, variavelMensal, ramp: inp.ramp,
    fds: { vendas: nVendasNU, fat: Object.fromEntries(comps.map(c => [c, r2(fatNU[c])])), parcela, acelerador: acelFds },
    tier: { aplicado, pct, bonus, barrado: aplicado ? null : barrado },
    rvFinal, fixo: r2(inp.fixo), total: r2(inp.fixo + rvFinal),
  }
}

/** Dias úteis do mês (seg–sex que não são feriado) — informativo para a tela. */
export function diasUteis(month: string, feriados: string[]): number {
  const [y, m] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = new Set(feriados)
  let c = 0
  for (let d = 1; d <= n; d++) { const s = `${month}-${String(d).padStart(2, '0')}`; if (!ehNaoUtil(s, f)) c++ }
  return c
}

// ── Herança mês a mês (o que não foi configurado no mês vale o do último mês anterior configurado) ─────────
/** Degraus do R1 (uma vertical só: sem mínimo por vertical). Guardados para quando o cálculo do R1 for ativado. */
export interface TierR1 { min_global: number; bonus_pct: number }
export function validarTiersR1(x: any): { ok: true; value: TierR1[] } | { ok: false; error: string } {
  if (!Array.isArray(x) || x.length > 20) return { ok: false, error: 'Degraus do R1 inválidos.' }
  const out: TierR1[] = []
  for (const t of x) { const g = Number(t?.min_global), b = Number(t?.bonus_pct); if (!isFinite(g) || g <= 0 || g > 1000 || !isFinite(b) || b < 0 || b > 1000) return { ok: false, error: 'Degrau do R1 inválido: confira os percentuais.' }; out.push({ min_global: g, bonus_pct: b }) }
  if (new Set(out.map(t => t.min_global)).size !== out.length) return { ok: false, error: 'Dois degraus do R1 com o mesmo atingimento.' }
  return { ok: true, value: out.sort((a, b) => a.min_global - b.min_global) }
}

/** Entre as linhas (cada uma com `month`), devolve o grupo do último mês ≤ `month` (ou null). */
export function ultimoMesAte<T extends { month: string }>(rows: T[], month: string): { month: string; rows: T[] } | null {
  const ms = [...new Set(rows.map(r => r.month))].filter(m => m <= month).sort()
  const m = ms[ms.length - 1]
  return m ? { month: m, rows: rows.filter(r => r.month === m) } : null
}

// ── Validação da configuração enviada pelo popup ────────────────────────────────────────────────
export function validarConfig(c: any, team = 'OAO'): { ok: true; value: CommissionConfig } | { ok: false; error: string } {
  if (!c || typeof c !== 'object') return { ok: false, error: 'Configuração inválida.' }
  const num = (x: any) => (typeof x === 'number' ? x : Number(x))
  const comps = componentesDoTime(team), r1 = team.toUpperCase() === 'R1'
  const w: PorVertical = zero(comps)
  for (const v of comps) { const n = num(c.weights?.[v]); if (!isFinite(n) || n < 0 || n > 100) return { ok: false, error: 'Pesos devem estar entre 0 e 100.' }; w[v] = n }
  if (Math.abs(comps.reduce((s, v) => s + w[v], 0) - 100) > 0.001) return { ok: false, error: r1 ? 'Os pesos de Inbound e Embaixadores devem somar 100%.' : 'Os pesos das verticais devem somar 100%.' }
  let emb: CommissionConfig['emb']
  if (r1) {
    const att: Record<string, number> = {}
    for (const [uid, x] of Object.entries((c.emb?.att ?? {}) as Record<string, unknown>)) {
      if (x === '' || x == null) continue
      const n = num(x); if (!isFinite(n) || n < 0 || n > 1000) return { ok: false, error: 'Atingimento de Embaixadores deve estar entre 0 e 1000%.' }
      att[uid] = n
    }
    emb = { ativo: c.emb?.ativo === true, att }
  }
  const wk = num(c.weekend_pct); if (!isFinite(wk) || wk < 0 || wk > 100) return { ok: false, error: 'Acelerador de fim de semana deve estar entre 0 e 100%.' }
  const rd = num(c.ramp_divisor); if (!isFinite(rd) || rd < 1 || rd > 20) return { ok: false, error: 'Divisor da rampagem inválido.' }
  const hol = Array.isArray(c.holidays) ? c.holidays : null; if (!hol || hol.some((d: any) => typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d)))) return { ok: false, error: 'Feriados inválidos.' }
  const tiers: Tier[] = []
  if (!Array.isArray(c.tiers) || c.tiers.length > 20) return { ok: false, error: 'Degraus inválidos.' }
  for (const t of c.tiers) {
    const g = num(t?.min_global), b = num(t?.bonus_pct)
    if (!isFinite(g) || g <= 0 || g > 1000 || !isFinite(b) || b < 0 || b > 1000) return { ok: false, error: 'Degrau inválido: confira os percentuais.' }
    const nt = normalizarTier(r1 ? { ...t, min_vertical: undefined, min_each_vertical: null } : t)
    for (const v of VERTICAIS_OAO) { const m = nt.min_vertical[v]; if (m !== null && (m < 0 || m > 1000)) return { ok: false, error: 'Degrau inválido: o mínimo por vertical deve estar entre 0 e 1000%.' } }
    tiers.push({ min_global: g, bonus_pct: b, min_vertical: nt.min_vertical })
  }
  if (new Set(tiers.map(t => t.min_global)).size !== tiers.length) return { ok: false, error: 'Dois degraus com o mesmo atingimento.' }
  return { ok: true, value: { weights: w, weekend_pct: wk, ramp_divisor: rd, holidays: [...new Set<string>(hol)].sort(), tiers: tiers.sort((a, b) => a.min_global - b.min_global), comps, ...(emb ? { emb } : {}) } }
}
