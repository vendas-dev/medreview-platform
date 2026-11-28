// @ts-nocheck — teste com banco de mentira; roda com: node tests/unit/rodar.mjs
// Campanhas · EVENTO: escolher se contam SÓ as vendas daquele evento ou TODAS as vendas do closer no período.
import assert from 'node:assert/strict'
import { fakeAdmin } from './_banco_de_mentira'
import { cleanEvent, eventText, eventSalesOnly, normSaleEvent, saleCountsForEvent, validateEvent, SALE_EVENT_MAX } from '../../lib/campaigns/event'
import { attributeSales, evaluate, howToWin, ruleSignature, validateDraft } from '../../lib/campaigns/engine'
import { draftToDb, publishCampaign, rowToDraft, runCampaignTick } from '../../lib/campaigns/server'
import { parseDraft } from '../../lib/campaigns/api'
import { emptyDraft } from '../../lib/campaigns/types'
import { hCampaignAction, hPatchCampaign, hPreview } from '../../lib/campaigns/handlers'

let n = 0
const t = async (nome: string, f: () => void | Promise<void>) => { await f(); n++; console.log('ok  ' + nome) }
const U = (k: number) => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const [A, B, C, D, ADM] = [U(1), U(2), U(3), U(4), U(9)]
const DAY = '2026-11-24'
const profiles = [
  { id: A, name: 'Ana Souza', role: 'consultor', team: 'OAO', hubspot_id: 'h1', is_active: true },
  { id: B, name: 'Bia Lima', role: 'consultor', team: 'OAO', hubspot_id: 'h2', is_active: true },
  { id: C, name: 'Caio Reis', role: 'consultor', team: 'R1', hubspot_id: 'h3', is_active: true },
  { id: D, name: 'Duda Melo', role: 'consultor', team: 'R1', hubspot_id: 'h4', is_active: true },
  { id: ADM, name: 'Admin', role: 'superadmin', team: null, hubspot_id: null, is_active: true },
]
const sale = (id: string, hub: string, value: number, at: string, event_name: string | null = null) => ({ id, event_type: 'sale', vertical: 'anestreview', value, occurred_at: new Date(at).toISOString(), closer_id: null, closer_hubspot_id: hub, closer_name: null, co_closer_id: null, co_closer_hubspot_id: null, is_self_checkout: false, is_recurring: false, installment_number: null, sale_type: null, offer_code: null, product_id: null, event_name })
// Ana: 100 no evento + 800 venda comum + 5000 de um evento parecido ("Congresso Xtra") → só do evento = 100
// Bia: 300 no evento · Caio: 50 no evento + 1000 de OUTRO evento · Duda: 200 no evento (escrito "CONGRESSO  X " com espaço e caixa diferentes)
const sales = [
  sale('s1', 'h1', 100, `${DAY}T12:00:00-03:00`, 'Congresso X'), sale('s5', 'h1', 800, `${DAY}T13:00:00-03:00`, null), sale('s7', 'h1', 5000, `${DAY}T13:30:00-03:00`, 'Congresso Xtra'),
  sale('s2', 'h2', 300, `${DAY}T12:10:00-03:00`, 'Congresso X'),
  sale('s3', 'h3', 50, `${DAY}T12:20:00-03:00`, 'Congresso X'), sale('s6', 'h3', 1000, `${DAY}T14:00:00-03:00`, 'Outro Evento'),
  sale('s4', 'h4', 200, `${DAY}T12:30:00-03:00`, 'CONGRESSO  X '),
]
const everyone = { name: 'Congresso X', closers: [A, B, C, D] }
const only = { ...everyone, scope: 'event', sale_event: 'Congresso X' }
const mk = (over: any = {}) => ({ ...emptyDraft(DAY), name: 'Corrida do evento', prize: 'Vale 100', criterion: 'revenue_rank', teams: { OAO: { winners: 1, target: null }, R1: { winners: 1, target: null } }, event: everyone, ...over })
const row = (over: any = {}) => ({ id: 'c1', ...draftToDb(mk()), status: 'draft', created_by: ADM, created_at: '2026-11-01T00:00:00Z', launched_at: null, finalized_at: null, ...over })
const mkDb = (over: any = {}) => fakeAdmin({ profiles, closers: [], telao_events: sales, campaigns: [row(over)], notifications: [], notification_recipients: [], campaign_event_log: [], campaign_winners: [] })
const wins = (a: any) => (a.db.campaign_winners as any[]).map(w => `${w.team}:${w.position}:${w.user_id}`).sort()
const roda = async (event: any) => { const a = mkDb({ ...draftToDb(mk({ event })) }); await publishCampaign(a as any, 'c1', new Date(`${DAY}T10:00:00Z`)); await runCampaignTick(a as any, { now: new Date('2026-11-25T12:00:00Z') }); return a }

await t('cleanEvent: o modo só aparece quando é "só do evento"; qualquer outra coisa deixa a campanha como sempre foi (todas as vendas)', () => {
  assert.deepEqual(cleanEvent({ name: 'X', closers: [A] }), { name: 'X', closers: [A] })
  assert.deepEqual(cleanEvent({ name: 'X', closers: [A], scope: 'all', sale_event: 'Y' }), { name: 'X', closers: [A] })
  assert.deepEqual(cleanEvent({ name: 'X', closers: [A], scope: 'lixo', sale_event: 'Y' }), { name: 'X', closers: [A] })
  assert.deepEqual(cleanEvent({ name: 'X', closers: [A], scope: 'event', sale_event: '  Congresso   X ' }), { name: 'X', closers: [A], scope: 'event', sale_event: 'Congresso X' })
  assert.deepEqual(cleanEvent({ closers: [A], scope: 'event' }), { name: '', closers: [A], scope: 'event', sale_event: '' })
  assert.equal(cleanEvent({ closers: [A], scope: 'event', sale_event: 'x'.repeat(500) }).sale_event.length, SALE_EVENT_MAX)
  assert.deepEqual(cleanEvent({ closers: [A], scope: 'event', sale_event: 42 }), { name: '', closers: [A], scope: 'event', sale_event: '42' })
})
await t('comparação do nome: sem acento, sem diferença de caixa nem de espaços; igualdade exata (não "contém")', () => {
  assert.equal(normSaleEvent('  Congresso   Médico '), 'congresso medico'); assert.equal(normSaleEvent(null), '')
  const d = mk({ event: only })
  assert.equal(eventSalesOnly(d), 'congresso x'); assert.equal(eventSalesOnly(mk({ event: everyone })), null); assert.equal(eventSalesOnly(mk({ event: null })), null)
  assert.equal(eventSalesOnly(mk({ event: { ...only, sale_event: '  ' } })), null)      // modo ligado mas sem nome: ainda não filtra (a validação barra a publicação)
  assert.equal(saleCountsForEvent(d, 'CONGRESSO  x'), true); assert.equal(saleCountsForEvent(d, 'Congresso Xtra'), false)
  assert.equal(saleCountsForEvent(d, null), false); assert.equal(saleCountsForEvent(d, ''), false)
  assert.equal(saleCountsForEvent(mk({ event: everyone }), null), true); assert.equal(saleCountsForEvent(mk({ event: null }), 'qualquer'), true)
})
await t('validação: "só do evento" sem o nome do evento só passa como rascunho; "todas as vendas" e campanha normal não são afetadas', () => {
  assert.equal(validateEvent({ event: { ...only, sale_event: '' } }, true).length, 1); assert.deepEqual(validateEvent({ event: { ...only, sale_event: '' } }, false), [])
  assert.deepEqual(validateEvent({ event: only }, true), []); assert.deepEqual(validateEvent({ event: everyone }, true), []); assert.deepEqual(validateEvent({ event: null }, true), [])
  assert.ok(validateDraft(mk({ event: { ...only, sale_event: '' } }), true).some(e => /qual evento conta/.test(e)))
  assert.deepEqual(validateDraft(mk({ event: only }), true), []); assert.deepEqual(validateDraft(mk({ event: everyone }), true), [])
  assert.deepEqual(validateDraft(mk({ event: { ...only, sale_event: '' } }), false), [])
  assert.ok(validateDraft(mk({ event: { ...only, sale_event: 'x'.repeat(SALE_EVENT_MAX + 1) } }), true).some(e => /até 120/.test(e)))
})
await t('texto da regra: diz que contam só as vendas do evento; no modo "todas" o texto é o de antes', () => {
  assert.match(howToWin(mk({ event: only })), /Contam só as vendas do evento Congresso X\./)
  assert.equal(howToWin(mk({ event: everyone })).includes('Contam só'), false); assert.equal(eventText({ event: everyone }), eventText({ event: { name: 'Congresso X', closers: [A, B, C, D] } }))
  assert.equal(eventText({ event: { ...only, sale_event: '' } }).includes('Contam só'), false)
})
await t('assinatura da regra: mudar o modo ou o evento muda; caixa/acento/espaço não; modo "todas" mantém a assinatura de antes', () => {
  const s = (e: any) => ruleSignature(mk({ event: e }))
  assert.notEqual(s(everyone), s(only)); assert.notEqual(s(only), s({ ...only, sale_event: 'Outro Evento' }))
  assert.equal(s(only), s({ ...only, sale_event: '  congresso   x ' })); assert.equal(s(only), s({ ...only, sale_event: 'CONGRESSO X', name: 'Outro nome' }))
  assert.equal(s(everyone), s({ ...everyone, sale_event: 'sobrou de antes' })); assert.ok(!s(everyone).includes('só-vendas'))      // o nome guardado no modo "todas" não conta
  assert.equal(s(everyone), ruleSignature(mk({ event: { name: 'Congresso X', closers: [D, C, B, A] } })))
})
await t('parseDraft / draftToDb / rowToDraft: o modo vai e volta; "todas" não grava nada novo', () => {
  const d = parseDraft({ ...mk(), event: { ...only, closers: [A, B, C, D] } }); assert.deepEqual(d.event, only)
  assert.deepEqual(draftToDb(d).event, only); assert.deepEqual(rowToDraft({ ...draftToDb(d), id: 'x' }).event, only)
  assert.deepEqual(parseDraft({ ...mk(), event: { ...everyone, scope: 'all', sale_event: 'x' } }).event, everyone)
  assert.deepEqual(draftToDb(parseDraft({ ...mk(), event: everyone })).event, everyone)
})
await t('apuração direta: o nome do evento da venda chega até o crédito, e só as vendas do evento somam', () => {
  const P = profiles.filter(p => p.team).map(p => ({ userId: p.id, name: p.name, team: p.team, hubspotId: p.hubspot_id }))
  const credits = attributeSales(sales as any, P as any, [] as any); assert.ok(credits.every(c => 'eventName' in c)); assert.equal(credits.find(c => c.saleId === 's5')!.eventName, null)
  const total = (ev: any) => Object.fromEntries(evaluate(mk({ event: ev }), P as any, credits, '2026-11-25').teams.flatMap(x => x.standings.map(s => [s.name, s.revenue])))
  assert.deepEqual(total(everyone), { 'Ana Souza': 5900, 'Bia Lima': 300, 'Caio Reis': 1050, 'Duda Melo': 200 })
  assert.deepEqual(total(only), { 'Ana Souza': 100, 'Bia Lima': 300, 'Caio Reis': 50, 'Duda Melo': 200 })
})
await t('SERVIDOR · todas as vendas do closer: Ana (900+) e Caio (1050) ganham, como sempre', async () => {
  const a = await roda(everyone); assert.deepEqual(wins(a), [`OAO:1:${A}`, `R1:1:${C}`])
})
await t('SERVIDOR · só as vendas do evento: a venda comum e a de outro evento não contam — ganham Bia (300) e Duda (200)', async () => {
  const a = await roda(only); assert.deepEqual(wins(a), [`OAO:1:${B}`, `R1:1:${D}`])
  const lm = (a.db.notifications as any[]).find(x => x.event_key === 'launch'); assert.match(lm.body, /Contam só as vendas do evento Congresso X/)
})
await t('SERVIDOR · "só do evento" apontando para um evento sem vendas: ninguém soma, ninguém ganha (e não dá erro)', async () => {
  const a = await roda({ ...only, sale_event: 'Evento que não existe' }); assert.deepEqual(wins(a), [])
})
await t('por hora: a rodada das 13h–14h também ignora venda de fora do evento (Ana vende mais, mas só a Bia vendeu DO evento)', () => {
  const P = profiles.filter(p => p.team).map(p => ({ userId: p.id, name: p.name, team: p.team, hubspotId: p.hubspot_id }))
  const rows = [sale('h-a', 'h1', 800, `${DAY}T13:10:00-03:00`, null), sale('h-b', 'h2', 300, `${DAY}T13:20:00-03:00`, 'Congresso X')]
  const cs = attributeSales(rows as any, P as any, [] as any)
  const hourly = { mode: 'ranges', split: 'hour', metric: 'revenue', ranges: [{ from: 13 * 60, to: 14 * 60 }] }
  const winner = (ev: any) => evaluate(mk({ criterion: 'hourly', hourly, event: ev }), P as any, cs, DAY, 14 * 60 + 10).teams.find(x => x.team === 'OAO')!.winners.map(w => w.name)
  assert.deepEqual(winner(everyone), ['Ana Souza']); assert.deepEqual(winner(only), ['Bia Lima'])
})
await t('PRÉVIA: devolve os participantes do evento nos dois modos (sem quebrar)', async () => {
  const a = mkDb()
  for (const e of [everyone, only]) { const r = await hPreview(a as any, { draft: mk({ event: e }) }, new Date(`${DAY}T15:00:00Z`)); assert.equal(r.status, 200); assert.deepEqual(r.json.participants, { OAO: 2, R1: 2 }) }
})
await t('EDITAR: trocar "todas" por "só do evento" muda a regra e refaz os ganhadores; só mudar a caixa do nome do evento não', async () => {
  const a = await roda(everyone); assert.deepEqual(wins(a), [`OAO:1:${A}`, `R1:1:${C}`])
  const r1 = await hPatchCampaign(a as any, 'c1', { draft: mk({ event: only }) }, new Date('2026-11-25T13:00:00Z')); assert.equal(r1.json.ruleChanged, true)
  assert.deepEqual(wins(a), [`OAO:1:${B}`, `R1:1:${D}`]); assert.deepEqual((a.db.campaigns as any[])[0].event, only)
  const w = wins(a).join(); const r2 = await hPatchCampaign(a as any, 'c1', { draft: mk({ event: { ...only, sale_event: 'CONGRESSO x' } }) }, new Date('2026-11-25T13:10:00Z')); assert.equal(r2.json.ruleChanged, false); assert.equal(wins(a).join(), w)
  const r3 = await hPatchCampaign(a as any, 'c1', { draft: mk({ event: everyone }) }, new Date('2026-11-25T13:20:00Z')); assert.equal(r3.json.ruleChanged, true); assert.deepEqual(wins(a), [`OAO:1:${A}`, `R1:1:${C}`])
  assert.deepEqual((a.db.campaigns as any[])[0].event, everyone)      // voltou ao modo "todas": nada de scope/sale_event na coluna
})
await t('PUBLICAR: "só do evento" sem o nome do evento é recusado; com o nome publica', async () => {
  const bad = mkDb({ ...draftToDb(mk({ event: { ...only, sale_event: '' } })) }); const r = await publishCampaign(bad as any, 'c1', new Date(`${DAY}T10:00:00Z`)); assert.equal(r.ok, false)
  const ok = mkDb({ ...draftToDb(mk({ event: only })) }); assert.equal((await publishCampaign(ok as any, 'c1', new Date(`${DAY}T10:00:00Z`))).ok, true)
})
await t('DUPLICAR: leva o modo e o evento junto', async () => {
  const a = mkDb({ ...draftToDb(mk({ event: only })) }); const r = await hCampaignAction(a as any, 'c1', ADM, { action: 'duplicate' })
  assert.deepEqual((a.db.campaigns as any[]).find(c => c.id === r.json.id).event, only)
})
console.log(`\n${n} testes de "vendas do evento" passaram`)
