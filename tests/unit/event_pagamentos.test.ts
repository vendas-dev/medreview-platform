// Hotmart × maquininha no painel de eventos. Rodar: node tests/unit/rodar.mjs
import assert from 'node:assert/strict'
import { aggregate, isMaquininha, type SaleRow } from '../../lib/dashboard/eventGoalsCore'
import { computeLive } from '../../lib/dashboard/eventGoals'

let n = 0; const t = (nome: string, f: () => void) => { f(); n++; console.log('ok  ' + nome) }
const ed = { id: 'e1', name: 'CBA', event_name: 'CBA 2026', start_date: '2026-11-26', end_date: '2026-11-28', notes: null }
const s = (o: Partial<SaleRow>): SaleRow => ({ value: 100, event_name: 'CBA 2026', closer_id: null, closer_hubspot_id: null, is_self_checkout: false, occurred_at: '2026-11-27T15:00:00Z', transaction_id: 'HP0123456789', ...o })

t('HP de 10 dígitos = Hotmart; HP com 5 ou 6 (dígitos ou letras) = maquininha', () => {
  for (const id of ['HP0123456789', 'HP1473091404C1', 'HP1234', 'HP1234567', '', null, undefined, 'XX123456']) assert.equal(isMaquininha({ transaction_id: id }), false, String(id))
  for (const id of ['HP641157', 'HP12345', 'HPGEDQH6', 'HP7WVLF', 'HPmstmhw', ' HP008369 ']) assert.equal(isMaquininha({ transaction_id: id }), true, id)
})
t('o campo maquininha, quando preenchido, manda sobre o formato do HP', () => {
  assert.equal(isMaquininha({ maquininha: true, transaction_id: 'HP0123456789' }), true)
  assert.equal(isMaquininha({ maquininha: false, transaction_id: 'HP641157' }), false)
  assert.equal(isMaquininha({ maquininha: null, transaction_id: 'HP641157' }), true)
})
t('agrega Hotmart × maquininha no total e por dia; total bate com o do evento', () => {
  const a = aggregate([
    s({ value: 1000 }), s({ value: 200, transaction_id: 'HP641157' }), s({ value: 50, transaction_id: 'HPGEDQH6', occurred_at: '2026-11-28T15:00:00Z' }),
    s({ value: 4000, occurred_at: '2026-11-28T15:00:00Z' }), s({ value: 7, transaction_id: 'HP641158', is_refunded: true }), s({ value: 9, event_name: 'Outro', transaction_id: 'HP641159' }),
  ], ed, [])
  assert.deepEqual([a.payments.hotmart.value, a.payments.hotmart.count], [5000, 2])
  assert.deepEqual([a.payments.maquininha.value, a.payments.maquininha.count], [250, 2])
  assert.equal(a.payments.hotmart.value + a.payments.maquininha.value, a.total.value)
  assert.deepEqual([a.payments.byDay['2026-11-27'].hotmart.value, a.payments.byDay['2026-11-27'].maquininha.value], [1000, 200])
  assert.deepEqual([a.payments.byDay['2026-11-28'].hotmart.value, a.payments.byDay['2026-11-28'].maquininha.value], [4000, 50])
  assert.deepEqual(a.payments.byDay['2026-11-26'], { maquininha: { value: 0, count: 0 }, hotmart: { value: 0, count: 0 } })
})
t('venda fora dos dias cadastrados entra no total de pagamentos, não nos dias', () => {
  const a = aggregate([s({ value: 80, transaction_id: 'HP555555', occurred_at: '2026-11-30T15:00:00Z' })], ed, [])
  assert.equal(a.payments.maquininha.value, 80); assert.equal(a.outside.count, 1)
  assert.ok(Object.values(a.payments.byDay).every(d => d.maquininha.count === 0))
})
t('o resto do agregado não muda (total, dias, closers, produtos)', () => {
  const a = aggregate([s({ value: 10 }), s({ value: 20, transaction_id: 'HP641157' })], ed, [])
  assert.equal(a.total.value, 30); assert.equal(a.byDay['2026-11-27'].count, 2); assert.equal(a.others.count, 2); assert.equal(a.products.length, 1)
})

// banco de mentira mínimo: telao_events recusa a coluna `maquininha` quando ela "não existe" (SQL ainda não rodado)
function banco(comColuna: boolean) {
  const vendas = [
    { id: 1, value: 1000, event_name: 'CBA 2026', closer_id: null, closer_hubspot_id: null, is_self_checkout: false, occurred_at: '2026-11-27T15:00:00Z', is_refunded: false, product: 'X', transaction_id: 'HP0123456789', maquininha: null },
    { id: 2, value: 200, event_name: 'CBA 2026', closer_id: null, closer_hubspot_id: null, is_self_checkout: false, occurred_at: '2026-11-27T16:00:00Z', is_refunded: false, product: 'X', transaction_id: 'HP641157', maquininha: null },
    { id: 3, value: 300, event_name: 'CBA 2026', closer_id: null, closer_hubspot_id: null, is_self_checkout: false, occurred_at: '2026-11-27T17:00:00Z', is_refunded: false, product: 'X', transaction_id: 'HP0999999999', maquininha: true },
  ]
  const tabelas: Record<string, any[]> = { telao_events: vendas, event_editions: [{ ...ed }], event_edition_closers: [], event_goals: [], profiles: [] }
  return { from: (nome: string) => {
    let cols = '', single = false
    const q: any = { select: (c: string) => (cols = c, q), eq: () => q, not: () => q, gte: () => q, lte: () => q, order: () => q, limit: () => q, range: () => q, in: () => q, maybeSingle: () => (single = true, q),
      then: (res: any, rej: any) => Promise.resolve((() => {
        if (nome === 'telao_events' && !comColuna && /maquininha/.test(cols)) return { data: null, error: { message: 'column telao_events.maquininha does not exist' } }
        const rows = (tabelas[nome] ?? []).map(r => { if (nome !== 'telao_events' || /maquininha/.test(cols)) return r; const { maquininha: _m, ...resto } = r; return resto })   // sem a coluna no select, o campo nem vem
        return { data: single ? rows[0] ?? null : rows, error: null }
      })()).then(res, rej) }
    return q
  } }
}
const rodaLive = async (comColuna: boolean) => { const l: any = await computeLive(banco(comColuna), 'e1'); return l.actual.payments }
await (async () => {
  const com = await rodaLive(true), sem = await rodaLive(false)
  assert.deepEqual([com.hotmart.value, com.maquininha.value], [1000, 500])        // a venda 3 tem HP de Hotmart mas o campo diz maquininha: o campo manda
  assert.deepEqual([sem.hotmart.value, sem.maquininha.value], [1300, 200])        // sem a coluna: só o formato do HP, e o painel NÃO quebra
  n += 2; console.log('ok  com a coluna: o campo manda'); console.log('ok  sem a coluna (SQL não rodado): o painel segue funcionando pelo formato do HP')
})()
console.log(`\n${n} testes ok`)
