import assert from 'node:assert/strict'
import { planejarTransferencia, principalEhCloser, mesmoPrincipal, type CloserIndicado } from '../../lib/vendas/transferencia'
const ok = (n: string, f: () => void) => { f(); console.log('ok  ' + n) }
const B: CloserIndicado = { name: 'Bruna', hubspotId: '222', profileId: 'prof-B', closerId: 'clo-B' }
const embaixador = { seller_type: 'ambassador', sold_by_ambassador: true, is_self_checkout: false, closer_id: null, closer_hubspot_id: null }
const deA = { seller_type: 'closer', sold_by_ambassador: false, is_self_checkout: false, closer_id: 'clo-A', closer_hubspot_id: '111', closer_name: 'Ana' }

ok('venda de EMBAIXADOR + closer indicado → vira conjunta (co-closer), o principal fica como estava', () => {
  const p = planejarTransferencia(embaixador, B); assert.equal(p.modo, 'co_closer')
  assert.deepEqual(p.updates, { co_closer_id: 'prof-B', co_closer_hubspot_id: '222' })
})
ok('venda de embaixador que já tinha co-closer e vem OUTRO: o co-closer é trocado (continua conjunta)', () => {
  const p = planejarTransferencia({ ...embaixador, co_closer_id: 'x' } as any, B); assert.equal(p.modo, 'co_closer'); assert.equal((p.updates as any).co_closer_id, 'prof-B')
})
ok('venda de CLOSER A + indicado B (outro) → TROCA o principal: NÃO é conjunta e o co-closer fica vazio', () => {
  const p = planejarTransferencia(deA, B); assert.equal(p.modo, 'swap')
  assert.deepEqual(p.updates, { is_self_checkout: false, seller_type: 'closer', closer_id: 'clo-B', closer_hubspot_id: '222', closer_name: 'Bruna', co_closer_id: null, co_closer_hubspot_id: null })
  assert.ok(!('co_closer_id' in p.updates! && p.updates!.co_closer_id))
})
ok('closer A que já tinha co-closer antigo (venda conjunta de antes) + indicado C: troca o principal e limpa o co-closer', () => {
  const p = planejarTransferencia({ ...deA, co_closer_id: 'prof-Z', co_closer_hubspot_id: '999' } as any, B); assert.equal(p.modo, 'swap'); assert.equal(p.updates!.co_closer_id, null); assert.equal(p.updates!.co_closer_hubspot_id, null)
})
ok('o indicado JÁ é o principal → nada a gravar (por closer_id)', () => {
  const p = planejarTransferencia({ ...deA, closer_id: 'clo-B', closer_hubspot_id: '222' }, B); assert.equal(p.modo, 'unchanged'); assert.equal(p.updates, null)
})
ok('o indicado já é o principal pelo hubspot_id, mesmo com espaço, número em vez de texto ou closer_id vazio', () => {
  assert.equal(planejarTransferencia({ ...deA, closer_id: null, closer_hubspot_id: ' 222 ' }, B).modo, 'unchanged')
  assert.equal(planejarTransferencia({ ...deA, closer_hubspot_id: 222 as any, closer_id: 'outro' }, B).modo, 'unchanged')
  assert.ok(mesmoPrincipal({ closer_hubspot_id: '222' }, B)); assert.ok(!mesmoPrincipal({ closer_hubspot_id: '111', closer_id: 'clo-A' }, B))
})
ok('principal identificado SÓ pelo hubspot_id (closer_id vazio) e vem outro closer → troca', () => {
  const p = planejarTransferencia({ ...deA, closer_id: null }, B); assert.equal(p.modo, 'swap'); assert.equal(p.updates!.closer_id, 'clo-B')
})
ok('troca para quem NÃO está na tabela closers: grava o hubspot_id, zera o closer_id antigo (senão o anterior continuaria creditado) e não falha', () => {
  const p = planejarTransferencia(deA, { ...B, closerId: null }); assert.equal(p.modo, 'swap'); assert.equal(p.erro, undefined)
  assert.equal(p.updates!.closer_id, null); assert.equal(p.updates!.closer_hubspot_id, '222')
})
ok('SELF-CHECKOUT continua sendo corrigido para o closer (como antes); exige existir em closers', () => {
  const sc = { is_self_checkout: true, seller_type: 'self_checkout', closer_id: null }
  const p = planejarTransferencia(sc, B); assert.equal(p.modo, 'correct')
  assert.deepEqual(p.updates, { is_self_checkout: false, seller_type: 'closer', closer_id: 'clo-B', closer_hubspot_id: '222' })
  assert.equal(planejarTransferencia(sc, { ...B, closerId: null }).erro, 'closers')
})
ok('co-closer exige existir em profiles (embaixador + closer sem perfil → erro, nada gravado)', () => {
  const p = planejarTransferencia(embaixador, { ...B, profileId: null }); assert.equal(p.erro, 'profiles'); assert.equal(p.updates, null)
})
ok('venda "closer" sem nenhum principal identificável continua como antes (soma como co-closer, não inventa troca)', () => {
  const p = planejarTransferencia({ seller_type: 'closer', closer_id: null, closer_hubspot_id: null }, B); assert.equal(p.modo, 'co_closer')
  assert.ok(!principalEhCloser({ seller_type: 'closer' })); assert.ok(principalEhCloser(deA)); assert.ok(!principalEhCloser(embaixador))
})
ok('venda conjunta antiga (principal A + co-closer B) e o aviso de B chega de novo: B passa a PRINCIPAL e deixa de ser conjunta', () => {
  const p = planejarTransferencia({ ...deA, co_closer_id: 'prof-B', co_closer_hubspot_id: '222' } as any, B); assert.equal(p.modo, 'swap'); assert.equal(p.updates!.closer_id, 'clo-B'); assert.equal(p.updates!.co_closer_id, null)
})
