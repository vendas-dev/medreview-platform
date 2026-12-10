// ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// FORECAST — A ÚNICA CONTA de projeção, rota e Radar Diário (puro: sem banco, sem tela).
// Tudo que o painel mostra de "projeção" (topo do Forecast, tabela, rota, KPI de Vendas, página inicial, insights de IA) sai das funções daqui.
//
// 1) O ANO PASSADO COMO RÉGUA, A MESMA DATA
//    O peso de cada dia = o que o mesmo dia do ano passado vendeu ÷ o total do mês do ano passado (17/12/2025 vendeu R$ 583.294 de R$ 6.144.766 → 9,5%).
//    As datas do calendário ficam: Natal e Ano-Novo caem sempre no mesmo dia. (Meses em ALINHAR_POR_SEMANA comparam o mesmo dia da SEMANA, 364 dias antes.)
// 2) META PLANEJADA (fixa) = peso × meta do mês.
// 3) META AJUSTADA (muda com o realizado) = (meta − realizado até ONTEM) × peso do dia ÷ soma dos pesos dos dias que faltam (de hoje até o fim do mês).
//    "O que falta, dividido pela curva": dias que venderam muito no ano passado recebem mais meta. Se hoje já passou da meta, o excedente sai das metas dos
//    próximos dias, também pelo peso.
// 4) PROJEÇÃO = realizado até ONTEM ÷ participação acumulada do ano passado até a mesma data (o resto do mês segue a forma do ano passado, na mesma proporção).
//    Ela só muda quando um dia fecha: durante o dia não oscila. Nunca fica abaixo do que já foi vendido (hoje incluído).
// 5) ROTA = a curva de metas planejadas acumuladas (o mesmo desenho do mês inteiro, definido no dia 1).
// ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
export const DIAS_ALINHAMENTO = 364
/** Meses ('AAAA-MM') que comparam o mesmo dia da SEMANA (364 dias antes) em vez da mesma data: preserva a Black Friday de nov/2026 (27/11 sex ↔ 28/11/2025 sex). Os demais meses usam a mesma data. */
export const ALINHAR_POR_SEMANA: ReadonlySet<string> = new Set<string>(['2026-11'])
/** Nome de dias especiais (AAAA-MM-DD deste ano) para o texto do Radar. */
export const NOME_DIA_ESPECIAL: Record<string, string> = { '2026-11-27': 'Black Friday', '2026-11-30': 'Cyber Monday' }

const MS = 86_400_000
export const WD_PT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const sum = (a: number[], from = 0, to = a.length) => { let s = 0; for (let i = Math.max(0, from); i < Math.min(to, a.length); i++) s += a[i] || 0; return s }
const p2 = (n: number) => String(n).padStart(2, '0')

// ── datas (strings AAAA-MM-DD; contas em UTC, sem fuso nem horário de verão) ─────────────────────────────────────────────────
export const addDays = (iso: string, n: number): string => new Date(Date.parse(iso + 'T00:00:00Z') + n * MS).toISOString().slice(0, 10)
export const weekdayOf = (iso: string): number => new Date(iso + 'T00:00:00Z').getUTCDay()               // 0 = domingo
export const wdLabel = (iso: string): string => WD_PT[weekdayOf(iso)]
export const daysInMonthOf = (month: string): number => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()
/** O dia do ano passado que serve de régua para `iso`: a MESMA DATA (29/02 sem ano bissexto no ano passado usa o dia 28); em ALINHAR_POR_SEMANA, 364 dias antes. */
export function refDateOf(iso: string): string {
  if (ALINHAR_POR_SEMANA.has(iso.slice(0, 7))) return addDays(iso, -DIAS_ALINHAMENTO)
  const y = +iso.slice(0, 4) - 1, m = iso.slice(5, 7), d = Math.min(+iso.slice(8, 10), daysInMonthOf(`${y}-${m}`))
  return `${y}-${m}-${p2(d)}`
}
/** Para cada dia do mês (índice 0 = dia 1), a data do ano passado que vale como régua. */
export function refDates(month: string): string[] {
  return Array.from({ length: daysInMonthOf(month) }, (_, i) => refDateOf(`${month}-${p2(i + 1)}`))
}

// ── repartir em centavos sem perder nem criar centavo (maiores restos) ──────────────────────────────────────────────────
export function reparte(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0)
  if (!(soma > 0) || !(total > 0)) return pesos.map(() => 0)
  const exatos = pesos.map(p => total * p / soma), base = exatos.map(Math.floor); let resto = total - base.reduce((a, b) => a + b, 0)
  const ordem = exatos.map((e, i) => ({ i, f: e - base[i] })).sort((a, b) => b.f - a.f || a.i - b.i)
  for (let k = 0; resto > 0 && k < ordem.length; k++, resto--) base[ordem[k].i]++
  return base
}

/** A entrada de toda conta: receita por dia deste ano (`cur`, só vale até hoje) e do dia equivalente do ano passado (`ref`), ambas com N posições. */
export interface SerieDia { cur: number[]; ref: number[]; D: number; N: number }   // D = dia de hoje (1 a N)
const clampD = (s: SerieDia) => Math.min(Math.max(Math.round(s.D) || 1, 1), Math.max(s.N, 1))

// ══ 1) PROJEÇÃO DE FECHAMENTO ═════════════════════════════════════════════════════════════════════════════════════════════
export type RitmoFonte = 'dias' | 'meta' | 'igual' | 'linear'      // de onde veio o ritmo (linear = não há ano passado para comparar)
export interface Projecao {
  realizado: number                 // vendido do dia 1 até hoje (hoje em andamento entra)
  ateOntem: number                  // vendido do dia 1 até ONTEM (só dias fechados): a base da projeção
  refTotal: number                  // o que o ano passado vendeu no período equivalente, mês inteiro
  shareAcum: number                 // participação acumulada do ano passado até ontem (0 a 1): quanto do mês o ano passado já tinha vendido na mesma data
  ritmo: number                     // 1 = igual ao ano passado · 1,2 = 20% acima (vendido até ontem ÷ o que o ano passado vendeu até a mesma data)
  fonte: RitmoFonte
  diasFechados: number
  projecao: number
  resto: number                     // projecao − realizado: o que ainda se espera vender
  meta: number
  pctVsMeta: number | null          // projeção ÷ meta × 100
  faltaPraMeta: number              // meta − realizado (nunca negativo)
  diasRestantes: number             // dias depois de hoje
  precisaDia: number | null         // faltaPraMeta ÷ diasRestantes
}
/** Projeção = realizado até ontem ÷ participação acumulada do ano passado até a mesma data (= ritmo × total do ano passado). Dia 1 (sem dia fechado): segue a meta; sem meta, igual ao ano passado. */
export function projetar(s: SerieDia, meta = 0): Projecao {
  const N = Math.max(s.N, 1), D = clampD(s), fechados = D - 1
  const curAte = sum(s.cur, 0, D), curFech = sum(s.cur, 0, fechados), refFech = sum(s.ref, 0, fechados), refTotal = sum(s.ref, 0, N)
  let ritmo = 1, fonte: RitmoFonte = 'igual', projecao: number
  if (!(refTotal > 0)) { fonte = 'linear'; ritmo = 1; projecao = D > 0 ? curAte / D * N : curAte }
  else {
    if (fechados > 0 && refFech > 0) { ritmo = curFech / refFech; fonte = 'dias' }
    else if (meta > 0) { ritmo = meta / refTotal; fonte = 'meta' }
    projecao = Math.max(curAte, ritmo * refTotal)        // nunca abaixo do que já foi vendido (hoje incluído)
  }
  const diasRestantes = Math.max(N - D, 0), falta = Math.max(meta - curAte, 0)
  return {
    realizado: curAte, ateOntem: curFech, refTotal, shareAcum: refTotal > 0 ? refFech / refTotal : 0, ritmo, fonte, diasFechados: fechados, projecao, resto: Math.max(projecao - curAte, 0), meta,
    pctVsMeta: meta > 0 ? projecao / meta * 100 : null, faltaPraMeta: falta, diasRestantes, precisaDia: diasRestantes > 0 ? falta / diasRestantes : null,
  }
}

// ══ 2) ROTA PARA A META (o gráfico "Receita acumulada") ═══════════════════════════════════════════════════════════════════
export interface PontoRota {
  day: number
  cur: number | null                // acumulado de hoje até o fim do dia; null = ainda não chegou
  ref: number                       // acumulado do ano passado (dia equivalente)
  rota: number | null               // acumulado da rota (metas planejadas acumuladas do Radar); null = sem meta
  proj: number | null               // acumulado projetado (a partir de hoje); null = antes de hoje
}
export interface RotaChart {
  pontos: PontoRota[]; N: number; D: number; ultimoFechado: number
  meta: number; refTotal: number; fatorRota: number | null
  curFechado: number; curHoje: number; rotaNoFechado: number | null; refNoFechado: number
  projecao: number; ritmo: number
}
/** A rota é a curva do ano passado escalada para fechar exatamente na meta (peso × meta, acumulado); com o `radar`, ela acumula a meta PLANEJADA de cada dia (inclusive ajustes manuais).
 *  A linha projetada parte do que já foi fechado e reparte o que falta para a projeção pela forma do ano passado, então termina exatamente na projeção (a do card, se vier em `proj`). */
export function buildRota(s: SerieDia, meta = 0, radar?: Radar, proj?: Projecao): RotaChart {
  const N = Math.max(s.N, 1), D = clampD(s), p = proj ?? projetar(s, meta), refTotal = sum(s.ref, 0, N)
  const fator = meta > 0 && refTotal > 0 ? meta / refTotal : null
  const pontos: PontoRota[] = []; let cc = 0, cr = 0
  const usaRadar = !!radar?.ok && radar.linhas.length > 0
  const rotaDe = (d: number, crd: number): number | null => usaRadar ? (radar!.linhas[d - radar!.inicio]?.metaAcum ?? radar!.meta) : fator === null ? null : fator * crd
  const curFech = sum(s.cur, 0, D - 1), curHoje = sum(s.cur, 0, D), refRest = sum(s.ref, D - 1, N), restoProj = Math.max(p.projecao - curFech, 0)
  let refAcumRest = 0
  for (let d = 1; d <= N; d++) {
    cr += s.ref[d - 1] || 0
    let cur: number | null = null, pr: number | null = null
    if (d <= D) { cc += s.cur[d - 1] || 0; cur = cc }
    if (d >= D) { refAcumRest += s.ref[d - 1] || 0; pr = curFech + restoProj * (refRest > 0 ? refAcumRest / refRest : (d - D + 1) / (N - D + 1)) }
    pontos.push({ day: d, cur, ref: cr, rota: rotaDe(d, cr), proj: pr })
  }
  const refFech = sum(s.ref, 0, D - 1)
  return { pontos, N, D, ultimoFechado: D - 1, meta, refTotal, fatorRota: radar?.ok ? radar.fator : fator, curFechado: curFech, curHoje, rotaNoFechado: D - 1 >= 1 ? pontos[D - 2].rota : (fator === null && !radar?.ok ? null : 0), refNoFechado: refFech, projecao: p.projecao, ritmo: p.ritmo }
}

// ══ 3) RADAR DIÁRIO ═══════════════════════════════════════════════════════════════════════════════════════════════════════
export type QuandoRadar = 'passou' | 'hoje' | 'amanha' | 'vem'
export interface RadarLinha {
  day: number; date: string; wd: string; refDate: string; refWd: string; quando: QuandoRadar
  peso: number                      // % do mês que este dia pesa (o mesmo dia do ano passado ÷ total do mês do ano passado; já com ajuste manual)
  planejada: number                 // peso × meta do mês (fixa)
  ajustada: number                  // (meta − realizado até ontem) × peso ÷ soma dos pesos de hoje até o fim do mês
  ajuste: number                    // ajustada − planejada (negativo = a meta caiu · positivo = subiu)
  realizado: number | null
  pct: number | null                // realizado ÷ ajustada
  metaAcum: number; realAcum: number | null; difAcum: number | null       // metas planejadas acumuladas · realizado acumulado · realizado acumulado − meta planejada acumulada
  refValor: number; especial: string | null
}
export interface Radar {
  ok: boolean; motivo?: string
  linhas: RadarLinha[]; inicio: number; fator: number; realAntes: number; meta: number; refJanela: number; refTotal: number
  hojeDia: number; dataInicio: string; dataFim: string; refInicio: string; refFim: string
}
/** Ajuste manual do plano: a meta PLANEJADA de `dia` vira `planejada` e a diferença vai para o dia `para` (a soma do plano não muda). Muda o peso efetivo dos dois dias. */
export interface AjusteRadar { dia: string; planejada: number; para: string }
export interface RadarDatas { month: string; today: string; refDates: string[]; ajustes?: AjusteRadar[] }
const r2 = (n: number) => Math.round(n * 100) / 100
export function buildRadar(s: SerieDia, meta: number, dt: RadarDatas): Radar {
  const N = Math.max(s.N, 1), D = clampD(s), dia = (d: number) => `${dt.month}-${p2(d)}`, refTotal = sum(s.ref, 0, N)
  const base: Radar = { ok: false, linhas: [], inicio: 1, fator: 0, realAntes: 0, meta, refJanela: refTotal, refTotal, hojeDia: D, dataInicio: dia(1), dataFim: dia(N), refInicio: dt.refDates[0] ?? '', refFim: dt.refDates[N - 1] ?? '' }
  if (!(meta > 0)) return { ...base, motivo: 'Cadastre a meta do mês para ver o Radar.' }
  if (!(refTotal > 0)) return { ...base, motivo: 'O ano passado não tem vendas neste período para servir de régua.' }
  const plano = reparte(Math.round(meta * 100), s.ref.slice(0, N).map(v => Math.max(v || 0, 0))).map(c => c / 100)          // planejada = peso × meta, em centavos
  for (const aj of dt.ajustes ?? []) {       // ajustes manuais: a planejada de um dia é fixada e a diferença vai para outro dia do mesmo mês
    const i = +aj.dia.slice(8, 10) - 1, j = +aj.para.slice(8, 10) - 1
    if (aj.dia.slice(0, 7) !== dt.month || aj.para.slice(0, 7) !== dt.month || i < 0 || j < 0 || i >= plano.length || j >= plano.length || i === j || !(aj.planejada >= 0)) continue
    const dif = r2(plano[i] - aj.planejada); plano[i] = r2(aj.planejada); plano[j] = r2(plano[j] + dif)
  }
  const cauda = new Array(N + 1).fill(0); for (let i = N - 1; i >= 0; i--) cauda[i] = cauda[i + 1] + plano[i]          // cauda[i] = soma dos pesos do dia i+1 até o fim
  // hoje e o que muda para os dias seguintes: se hoje já passou da meta ajustada, o excedente sai das metas seguintes (pelo peso); se ficou abaixo, só amanhã desconta
  const R0 = Math.max(meta - sum(s.cur, 0, D - 1), 0), aHoje = cauda[D - 1] > 0 ? R0 * plano[D - 1] / cauda[D - 1] : 0, rHoje = s.cur[D - 1] || 0
  const Rfut = Math.max(R0 - Math.max(rHoje, aHoje), 0)
  const linhas: RadarLinha[] = []
  let metaAcum = 0, realAcum = 0
  for (let d = 1; d <= N; d++) {
    const planejada = plano[d - 1], date = dia(d), refDate = dt.refDates[d - 1] ?? ''
    const quando: QuandoRadar = d < D ? 'passou' : d === D ? 'hoje' : d === D + 1 ? 'amanha' : 'vem'
    metaAcum = r2(metaAcum + planejada)
    let ajustada: number, realizado: number | null = null, pct: number | null = null, rAcum: number | null = null, dif: number | null = null
    if (d <= D) {
      const R = Math.max(meta - sum(s.cur, 0, d - 1), 0)       // o que faltava para a meta ao começar este dia
      ajustada = cauda[d - 1] > 0 ? r2(R * planejada / cauda[d - 1]) : 0
      realizado = r2(s.cur[d - 1] || 0); realAcum = r2(realAcum + realizado); rAcum = realAcum; dif = r2(realAcum - metaAcum)
      pct = ajustada > 0 ? realizado / ajustada * 100 : null
    } else ajustada = cauda[D] > 0 ? r2(Rfut * planejada / cauda[D]) : 0
    linhas.push({ day: d, date, wd: wdLabel(date), refDate, refWd: refDate ? wdLabel(refDate) : '', quando, peso: planejada / meta * 100, planejada, ajustada, ajuste: r2(ajustada - planejada), realizado, pct, metaAcum, realAcum: rAcum, difAcum: dif, refValor: s.ref[d - 1] || 0, especial: NOME_DIA_ESPECIAL[date] ?? null })
  }
  return { ok: true, linhas, inicio: 1, fator: meta / refTotal, realAntes: 0, meta, refJanela: refTotal, refTotal, hojeDia: D, dataInicio: dia(1), dataFim: dia(N), refInicio: dt.refDates[0] ?? '', refFim: dt.refDates[N - 1] ?? '' }
}
