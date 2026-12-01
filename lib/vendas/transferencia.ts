// ══ DECISÃO DA TRANSFERÊNCIA DE VENDA (rota pública /api/public/transfer-sale, chamada pelo HubSpot/n8n) ═══════════════════════════════
// Dada a venda e o closer indicado, decide o que fazer — função pura, sem banco, para poder testar cada caso:
//  • 'correct'   — a venda era self-checkout (sem closer por trás): vira venda do closer indicado (como sempre foi).
//  • 'swap'      — a venda JÁ tem um closer como principal e vem outro: TROCA o principal (não vira venda conjunta) e limpa o co-closer antigo.
//  • 'unchanged' — o closer indicado JÁ é o principal: nada a fazer (o HubSpot pode reenviar o mesmo aviso sem efeito colateral).
//  • 'co_closer' — o principal é embaixador (ou não há principal identificável): SOMA o closer como co-closer (venda conjunta), como sempre foi.
export type ModoTransferencia = 'correct' | 'swap' | 'unchanged' | 'co_closer'

export interface VendaTransf {
  is_self_checkout?: boolean | null; seller_type?: string | null; sold_by_ambassador?: boolean | null
  closer_id?: string | null; closer_hubspot_id?: string | number | null; closer_name?: string | null
}
export interface CloserIndicado { name: string | null; hubspotId: string; profileId: string | null; closerId: string | null }

const hub = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())

/** O principal da venda é um closer? (tem closer_id ou hubspot do closer, e não é venda de embaixador / self-checkout) */
export function principalEhCloser(v: VendaTransf): boolean {
  if (v.is_self_checkout === true || v.sold_by_ambassador === true) return false
  if (v.seller_type && v.seller_type !== 'closer') return false
  return !!v.closer_id || !!hub(v.closer_hubspot_id)
}

/** O closer indicado é a MESMA pessoa que já é o principal? (pelo id da tabela closers ou pelo hubspot_id, com trim) */
export function mesmoPrincipal(v: VendaTransf, c: CloserIndicado): boolean {
  if (v.closer_id && c.closerId && v.closer_id === c.closerId) return true
  const h = hub(v.closer_hubspot_id)
  return !!h && h === hub(c.hubspotId)
}

export function decidirTransferencia(v: VendaTransf): 'correct' | 'principal_closer' | 'co_closer' {
  if (v.is_self_checkout === true) return 'correct'
  return principalEhCloser(v) ? 'principal_closer' : 'co_closer'
}

/** Resultado completo: o modo e os campos a gravar (sem transferred_at/transfer_reason, que a rota acrescenta). `updates` é null quando não há nada a gravar. */
export function planejarTransferencia(v: VendaTransf, c: CloserIndicado): { modo: ModoTransferencia; updates: Record<string, unknown> | null; erro?: string } {
  const base = decidirTransferencia(v)
  if (base === 'correct') {
    if (!c.closerId) return { modo: 'correct', updates: null, erro: 'closers' }   // closer_id exige existir na tabela closers
    return { modo: 'correct', updates: { is_self_checkout: false, seller_type: 'closer', closer_id: c.closerId, closer_hubspot_id: c.hubspotId } }
  }
  if (base === 'principal_closer') {
    if (mesmoPrincipal(v, c)) return { modo: 'unchanged', updates: null }
    // troca o principal. Se a pessoa não estiver na tabela closers, grava só o hubspot_id e zera o closer_id antigo (senão o closer anterior continuaria creditado);
    // os painéis também casam pelo hubspot_id, então a venda nunca se perde por causa da atribuição.
    return { modo: 'swap', updates: {
      is_self_checkout: false, seller_type: 'closer',
      closer_id: c.closerId ?? null, closer_hubspot_id: c.hubspotId, closer_name: c.name,
      co_closer_id: null, co_closer_hubspot_id: null,
    } }
  }
  if (!c.profileId) return { modo: 'co_closer', updates: null, erro: 'profiles' }   // co_closer_id exige existir em profiles
  return { modo: 'co_closer', updates: { co_closer_id: c.profileId, co_closer_hubspot_id: c.hubspotId } }
}
