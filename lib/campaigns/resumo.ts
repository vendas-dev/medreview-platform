// Resumo de premiações: quanto cada closer ganhou somando os prêmios de várias campanhas.
// Função pura (sem banco, sem React): recebe as campanhas já carregadas e devolve 1 linha por closer.
//
// O prêmio é TEXTO LIVRE digitado na campanha ("R$200!", "200,00", "300", "Vinho CATENA", "R$ 500 + Fone JBL").
// Regra: um pedaço que é só dinheiro (com ou sem R$ / "reais") soma no valor; qualquer outro pedaço é um produto e
// aparece como foi escrito. Pedaços se separam por "+", "&" ou ";". Ex.: "R$ 500 + Vinho" → R$ 500 em dinheiro + 1 Vinho.

export interface PremioLido { dinheiro: number; produtos: string[] }

const SEP = /\s*[+&;]\s*/
// só dinheiro: "R$200!", "R$ 1.500,50", "200,00", "300", "200 reais"
const SO_DINHEIRO = /^(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais|real)?[\s!.]*$/i

function numero(s: string): number {
  // "1.500,50" → 1500.50 · "200,00" → 200 · "200.50" → 200.5 · "1.500" → 1500
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'))
  return Number(s.replace(',', '.'))
}

export function lerPremio(texto: string | null | undefined): PremioLido {
  const out: PremioLido = { dinheiro: 0, produtos: [] }
  const t = (texto ?? '').trim()
  if (!t) return out
  for (const parte of t.split(SEP)) {
    const p = parte.trim().replace(/^[!.,\s]+|[!.,\s]+$/g, '')
    if (!p) continue
    const m = SO_DINHEIRO.exec(p)
    if (m) { const v = numero(m[1]); if (Number.isFinite(v)) out.dinheiro += v; continue }
    out.produtos.push(p)
  }
  out.dinheiro = Math.round(out.dinheiro * 100) / 100
  return out
}

/** "R$200!" → "R$ 200" · "150" → "R$ 150" · "Vinho CATENA" → "Vinho CATENA" (o prêmio do jeito que aparece na tela). */
export function formatarPremio(texto: string | null | undefined, fmt: (v: number) => string): string {
  const l = lerPremio(texto)
  return textoPremio(l.dinheiro, l.produtos.map(nome => ({ nome, qtd: 1 })), fmt) || (texto ?? '').trim()
}

export interface GanhadorEntrada { user_id: string; user_name: string; team?: string; prize: string | null; avatar_url?: string | null; delivered_at?: string | null }
export interface CampanhaEntrada { id: string; name: string; status?: string; starts_on?: string; ends_on?: string; winners: GanhadorEntrada[] }
export interface ProdutoQtd { nome: string; qtd: number }
/** Uma vitória do closer: em qual campanha, o que ganhou e se já foi entregue. */
export interface GanhoDetalhe { campanhaId: string; campanha: string; starts_on: string | null; ends_on: string | null; prize: string; entregue: boolean }
export interface PremioCloser {
  userId: string; nome: string; avatar_url: string | null; team: string | null
  dinheiro: number; produtos: ProdutoQtd[]; premios: number; campanhas: number; entregues: number
  /** cada prêmio ganho (uma linha por vitória), do mais recente para o mais antigo */
  detalhes: GanhoDetalhe[]
  /** "R$ 500 + Vinho CATENA + 2× Fone" — o texto pronto da tela. */
  texto: string
}

export function textoPremio(dinheiro: number, produtos: ProdutoQtd[], fmt: (v: number) => string): string {
  const partes: string[] = []
  if (dinheiro > 0) partes.push(fmt(dinheiro))
  for (const p of produtos) partes.push(p.qtd > 1 ? `${p.qtd}× ${p.nome}` : p.nome)
  return partes.join(' + ')
}

/** Soma os prêmios de todas as campanhas dadas, por closer. Campanha cancelada/rascunho não conta. Ordem: mais dinheiro primeiro, depois mais prêmios, depois nome. */
export function resumirPremios(campanhas: CampanhaEntrada[], fmt: (v: number) => string): PremioCloser[] {
  const por = new Map<string, { c: PremioCloser; prods: Map<string, ProdutoQtd>; camps: Set<string> }>()
  for (const camp of campanhas) {
    if (camp.status === 'cancelled' || camp.status === 'draft') continue
    for (const w of camp.winners) {
      let e = por.get(w.user_id)
      if (!e) { e = { c: { userId: w.user_id, nome: w.user_name, avatar_url: w.avatar_url ?? null, team: w.team ?? null, dinheiro: 0, produtos: [], premios: 0, campanhas: 0, entregues: 0, detalhes: [], texto: '' }, prods: new Map(), camps: new Set() }; por.set(w.user_id, e) }
      if (!e.c.avatar_url && w.avatar_url) e.c.avatar_url = w.avatar_url
      const l = lerPremio(w.prize)
      e.c.dinheiro += l.dinheiro
      for (const nome of l.produtos) { const k = nome.toLowerCase(); const x = e.prods.get(k); if (x) x.qtd++; else e.prods.set(k, { nome, qtd: 1 }) }
      e.c.premios++; if (w.delivered_at) e.c.entregues++
      e.c.detalhes.push({ campanhaId: camp.id, campanha: camp.name, starts_on: camp.starts_on ?? null, ends_on: camp.ends_on ?? null, prize: (w.prize ?? '').trim(), entregue: !!w.delivered_at })
      e.camps.add(camp.id)
    }
  }
  return [...por.values()].map(({ c, prods, camps }) => {
    c.dinheiro = Math.round(c.dinheiro * 100) / 100
    c.produtos = [...prods.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR'))
    c.campanhas = camps.size
    c.detalhes.sort((a, b) => (b.starts_on ?? '').localeCompare(a.starts_on ?? '') || a.campanha.localeCompare(b.campanha, 'pt-BR'))
    c.texto = textoPremio(c.dinheiro, c.produtos, fmt) || '—'
    return c
  }).sort((a, b) => b.dinheiro - a.dinheiro || b.premios - a.premios || a.nome.localeCompare(b.nome, 'pt-BR'))
}

// ── Quais campanhas entram na conta ───────────────────────────────────────────────────────────────────────────────────────
export interface CampanhaDatada extends CampanhaEntrada { starts_on: string; ends_on: string }
export interface SelecaoResumo<T extends CampanhaDatada> {
  /** as que entram na soma: as do período (menos as retiradas) + as adicionadas de fora do período */
  contadas: T[]
  /** do período, mas retiradas à mão (dá pra voltar) */
  retiradas: T[]
  /** de fora do período e ainda não adicionadas (o que o "Adicionar campanha" oferece) */
  candidatas: T[]
  /** quais das contadas vieram por "adicionar" (estão fora do período) */
  adicionadasIds: Set<string>
}
/** Mesma regra da listagem: a campanha está no período se ACONTECE (ao menos um dia) dentro dele. periodo = null → todas. Rascunho e cancelada nunca entram. */
export function selecionarCampanhas<T extends CampanhaDatada>(todas: T[], periodo: { start: string; end: string } | null, retiradas: ReadonlySet<string>, adicionadas: ReadonlySet<string>): SelecaoResumo<T> {
  const validas = todas.filter(c => c.status !== 'draft' && c.status !== 'cancelled')
  const noPeriodo = (c: T) => !periodo || (c.starts_on <= periodo.end && c.ends_on >= periodo.start)
  const dentro = validas.filter(noPeriodo), fora = validas.filter(c => !noPeriodo(c))
  const add = fora.filter(c => adicionadas.has(c.id))
  return {
    contadas: [...dentro.filter(c => !retiradas.has(c.id)), ...add].sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.name.localeCompare(b.name, 'pt-BR')),
    retiradas: dentro.filter(c => retiradas.has(c.id)),
    candidatas: fora.filter(c => !adicionadas.has(c.id)).sort((a, b) => b.starts_on.localeCompare(a.starts_on)),
    adicionadasIds: new Set(add.map(c => c.id)),
  }
}
