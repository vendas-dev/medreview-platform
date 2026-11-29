import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizeName, matchCloser } from '@/lib/telao/format'
import { Closer } from '@/lib/telao/types'
import { normalizeOfferCode, normalizeProductId } from '@/lib/telao/offer'
import { normalizeMaquininha } from '@/lib/telao/maquininha'

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}

const VerticalEnum = z.enum(['medreview','anestreview','oftreview','ortopreview'])
const SellerEnum    = z.enum(['closer','ambassador','self_checkout'])

const SaleSchema = z.object({
  event_type:          z.literal('sale'),
  vertical:             VerticalEnum,
  lead_name:            z.string().min(1),
  product:              z.string().optional().default(''),
  value:                z.number().nonnegative(),
  closer_name:          z.string().nullable().optional(),
  closer_hubspot_id:    z.string().nullable().optional(),
  seller_type:          SellerEnum,
  sold_by_ambassador:   z.boolean().optional().default(false),
  timestamp:            z.string().optional(),
  // ── Recorrência ──────────────────────────────────────────
  // is_recurring=false (ou omitido) → venda avulsa, sempre 'nova'.
  // is_recurring=true + installment_number=1 → primeira parcela, conta como 'nova'.
  // is_recurring=true + installment_number>1 → conta como 'recorrente',
  //   mesmo que seja a primeira parcela que o sistema vê daquela assinatura
  //   (ex.: integração começou a rodar na parcela 6/12 — não dá pra reconstruir
  //   o histórico retroativo, mas o forecast usa installment_number/total_installments
  //   para saber quantas parcelas ainda faltam).
  is_recurring:         z.boolean().optional().default(false),
  subscription_id:      z.string().nullable().optional(),
  installment_number:   z.number().int().positive().optional(),
  total_installments:   z.number().int().positive().optional(),
  // Cupom usado na venda (opcional — só manda se teve cupom). Só conta como
  // desconto "de verdade" pra fins de dinheiro deixado na mesa quando termina
  // em _X% ou _XX.X% (ex: NT12345678901_7.5%). Cupom sem esse sufixo (ex: só
  // "NT12345678901") é tratado como cupom sem desconto atrelado.
  coupon_code:          z.string().nullable().optional(),
  // Código da OFERTA da Hotmart (cada produto tem várias ofertas, cada uma com um código — ex.: "8h0jsbyi"). Texto de UMA linha, opcional.
  // z.unknown() de propósito: como as demais colunas de enriquecimento, um valor estranho NUNCA barra a venda —
  // normalizeOfferCode() deixa em uma linha (ou vira null).
  offer_code:           z.unknown().optional(),
  // ID do PRODUTO da Hotmart (numérico, ex.: 2366290). Texto de UMA linha, opcional. Mesmo cuidado do offer_code: valor estranho NUNCA barra a venda.
  product_id:           z.unknown().optional(),
  // Pagamento na MAQUININHA do evento: "sim" (ou true) marca como maquininha; "nao" (ou false) marca como Hotmart; ausente = não marcado.
  // z.unknown() de propósito (como offer_code): valor estranho vira "não marcado" e NUNCA barra a venda — ver normalizeMaquininha().
  maquininha:           z.unknown().optional(),
  // Identificador estável do HubSpot — opcional, útil se algum dia o evento
  // vier de lá. Não é confiável pra vendas que vêm direto da Hotmart.
  deal_id:              z.string().nullable().optional(),
  // Código de transação da Hotmart (ex: HP12345678) — esse é o identificador
  // que dá pra usar de verdade pra localizar a venda depois, porque existe
  // tanto na venda (nasce com ela) quanto no card do HubSpot integrado.
  transaction_id:       z.string().nullable().optional(),
  // ── Dados do comprador — pra insights futuros (recompra, geografia,
  // forma de pagamento). Tudo opcional e sem validação de formato: se a
  // fonte não mandar, ou mandar "errado", o evento grava do mesmo jeito —
  // essas colunas são só enriquecimento, nunca bloqueiam a venda de
  // registrar. document aceita CPF ou CNPJ, como vier, sem distinguir.
  document:             z.string().nullable().optional(),
  email:                z.string().nullable().optional(),
  phone:                z.string().nullable().optional(),
  city:                 z.string().nullable().optional(),
  state:                z.string().nullable().optional(),
  payment_type:         z.string().nullable().optional(), // ex: pix, credit_card, boleto
  // Em quantas vezes o cartão foi parcelado NESSA venda — independente de
  // ser recorrente ou avulsa. Propositalmente separado de installment_number
  // (que é só "parcela X de uma assinatura recorrente"). Misturar os dois
  // quebraria o forecast de recorrência e o cálculo de ticket médio, que
  // dependem de installment_number>1 significar "é recorrente".
  payment_installments: z.number().int().positive().nullable().optional(),
  // Nome e categoria do evento (ex: "SP Junho 2026", "Presencial") — só
  // relevante pra vendas com cupom começando em EV_. IMPORTANTE: o campo
  // chama-se "event_category" (não "event_type") de propósito — "event_type"
  // já existe neste mesmo schema como o discriminador sale/ambassador_certified,
  // não pode ser reaproveitado. Se não vier, o sistema tenta puxar da
  // geração do link (mesmo cupom) como fallback — ver mais abaixo.
  event_name:     z.string().nullable().optional(),
  event_category: z.string().nullable().optional(),
})

const AmbassadorSchema = z.object({
  event_type:          z.literal('ambassador_certified'),
  vertical:            VerticalEnum,
  ambassador_name:     z.string().min(1),
  college:             z.string().optional().default(''),
  class:               z.string().optional().default(''),
  closer_name:         z.string().nullable().optional(),
  closer_hubspot_id:   z.string().nullable().optional(),
  seller_type:         SellerEnum,
  timestamp:           z.string().optional(),
})

const PayloadSchema = z.discriminatedUnion('event_type', [SaleSchema, AmbassadorSchema])

// Deriva o tipo de venda a partir dos campos de recorrência
function deriveSaleType(data: z.infer<typeof SaleSchema>): 'nova' | 'recorrente' {
  if (!data.is_recurring) return 'nova'
  const n = data.installment_number ?? 1
  return n > 1 ? 'recorrente' : 'nova'
}

export async function POST(req: NextRequest) {
  try {
    const body   = await req.json()
    const parsed = PayloadSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Payload inválido', details: parsed.error.flatten() },
        { status: 400, headers: CORS }
      )
    }

    const data  = parsed.data
    const admin = createAdminClient()

    const { data: closers } = await admin.from('closers').select('*') as { data: Closer[] | null }
    const closerList = closers ?? []

    // ── Lookup do cupom, feito cedo — usado por TRÊS coisas: fallback de
    // closer pra cupom pré-pronto de evento, fallback de nome/categoria de
    // evento, e o enriquecimento de payment_mode que já existia antes (mais
    // abaixo, reaproveita esse mesmo resultado em vez de buscar de novo).
    let couponLinkRow: {
      id: string; payment_mode: string | null; installments_no_interest: number | null; deal_id: string | null
      owner_hubspot_id: string | null; owner_name: string | null
      event_name: string | null; event_category: string | null
      desconto_ignorado: boolean | null; motivo_desconto: string | null
    } | null = null

    if (data.event_type === 'sale' && data.coupon_code) {
      const { data: linkRow } = await admin
        .from('geracoes_links')
        .select('id, payment_mode, installments_no_interest, deal_id, owner_hubspot_id, owner_name, event_name, event_category, desconto_ignorado, motivo_desconto')
        .eq('coupon_code', data.coupon_code)
        .order('generated_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      couponLinkRow = linkRow as any
    }

    let matched: Closer | null = null
    let isSelfCO = false
    let finalSellerType = data.seller_type ?? 'closer'

    const rawHubspotId = (data.closer_hubspot_id ?? '').trim()
    const rawName      = (data.closer_name ?? '').trim()

    if (rawHubspotId && rawHubspotId !== 'null') {
      matched = closerList.find(c => c.hubspot_id === rawHubspotId) ?? null
    }
    if (!matched && rawName && rawName !== 'null') {
      matched = matchCloser(rawName, closerList)
    }
    if (!matched && !rawHubspotId && !rawName) {
      isSelfCO = true
      finalSellerType = 'self_checkout'
    }
    if (data.seller_type === 'self_checkout') { isSelfCO = true; matched = null }
    if (data.seller_type === 'ambassador')     { finalSellerType = 'ambassador' }

    // ── Correção de bug conhecido da Hotmart ────────────────────────────
    // Em assinaturas recorrentes, só a 1ª parcela vem com o cupom do closer
    // — as parcelas seguintes chegam "limpas" (sem cupom, sem closer_name,
    // sem closer_hubspot_id) e cairiam aqui como self-checkout por engano,
    // mesmo tendo sido uma venda de verdade do closer.
    //
    // Se essa venda é recorrente, tem subscription_id, e caiu como
    // self-checkout por falta de informação, busca no banco a parcela MAIS
    // ANTIGA já gravada dessa mesma assinatura que tenha closer atribuído
    // (normalmente a 1ª, que veio com o cupom) e reaproveita essa
    // atribuição — inclusive se foi venda de embaixador, com ou sem
    // co-closer. Se não achar nenhuma parcela anterior atribuída (ex: essa
    // é mesmo a primeira, ou nenhuma delas nunca teve closer), mantém o
    // comportamento padrão de self-checkout — sem regressão.
    let fallbackAttribution: {
      closer_name: string | null; closer_hubspot_id: string | null; closer_id: string | null
      seller_type: string; sold_by_ambassador: boolean
      co_closer_id: string | null; co_closer_hubspot_id: string | null
    } | null = null

    if (data.event_type === 'sale' && data.is_recurring && data.subscription_id && isSelfCO) {
      const { data: firstInstallment } = await admin
        .from('telao_events')
        .select('closer_name, closer_hubspot_id, closer_id, seller_type, sold_by_ambassador, co_closer_id, co_closer_hubspot_id')
        .eq('subscription_id', data.subscription_id)
        .eq('is_self_checkout', false)
        .order('occurred_at', { ascending: true })
        .limit(1)
        .maybeSingle()

      if (firstInstallment) {
        fallbackAttribution = firstInstallment as any
        isSelfCO = false
        finalSellerType = fallbackAttribution!.seller_type ?? 'closer'
      }
    }

    // ── Fallback de closer pra cupom PRÉ-PRONTO de evento ───────────────
    // Cupons de evento gerados em lote (não pela tela normal de cada
    // closer) às vezes chegam na venda sem proprietário identificado. Se
    // o fallback de recorrência acima não resolveu (ou nem se aplicava) e
    // o cupom começa com "EV_", busca no link que gerou esse mesmo cupom
    // quem era o proprietário dele, e reaproveita essa atribuição — mesma
    // lógica de "não achou nada, mantém self-checkout" como rede de
    // segurança se o link nunca existiu ou não tinha proprietário.
    if (!fallbackAttribution && data.event_type === 'sale' && isSelfCO
        && (data.coupon_code ?? '').toUpperCase().startsWith('EV_') && couponLinkRow
        && (couponLinkRow.owner_hubspot_id || couponLinkRow.owner_name)) {
      const linkMatched = couponLinkRow.owner_hubspot_id
        ? (closerList.find(c => c.hubspot_id === couponLinkRow!.owner_hubspot_id) ?? null)
        : matchCloser(couponLinkRow.owner_name ?? '', closerList)
      fallbackAttribution = {
        closer_name:          linkMatched?.name ?? couponLinkRow.owner_name ?? null,
        closer_hubspot_id:    couponLinkRow.owner_hubspot_id ?? linkMatched?.hubspot_id ?? null,
        closer_id:            linkMatched?.id ?? null,
        seller_type:          'closer',
        sold_by_ambassador:   false,
        co_closer_id:         null,
        co_closer_hubspot_id: null,
      }
      isSelfCO = false
      finalSellerType = 'closer'
    }

    const occurredAt = data.timestamp ? new Date(data.timestamp).toISOString() : new Date().toISOString()

    let insertData: Record<string, unknown> = {
      event_type:          data.event_type,
      vertical:            data.vertical,
      closer_name:         fallbackAttribution ? fallbackAttribution.closer_name : (isSelfCO ? null : (matched?.name ?? (rawName || null))),
      closer_hubspot_id:   fallbackAttribution ? fallbackAttribution.closer_hubspot_id : (rawHubspotId || matched?.hubspot_id || null),
      closer_id:           fallbackAttribution ? fallbackAttribution.closer_id : (matched?.id ?? null),
      is_self_checkout:    isSelfCO,
      seller_type:         finalSellerType,
      sold_by_ambassador:  fallbackAttribution ? fallbackAttribution.sold_by_ambassador : (('sold_by_ambassador' in data ? data.sold_by_ambassador : false) || finalSellerType === 'ambassador'),
      occurred_at:         occurredAt,
      // Se a parcela original tinha co-closer (venda dividida entre
      // embaixador e closer), a parcela recorrente herda a mesma divisão.
      ...(fallbackAttribution?.co_closer_id || fallbackAttribution?.co_closer_hubspot_id
        ? { co_closer_id: fallbackAttribution.co_closer_id, co_closer_hubspot_id: fallbackAttribution.co_closer_hubspot_id }
        : {}),
    }

    // Link que gerou essa venda (se achar por cupom) — usado abaixo pra
    // enriquecer a venda e, depois do insert, marcar o link como convertido.
    let matchedLink: typeof couponLinkRow = null

    if (data.event_type === 'sale') {
      const saleType = deriveSaleType(data)
      const isEventCoupon = (data.coupon_code ?? '').toUpperCase().startsWith('EV_')
      const offerCode = normalizeOfferCode(data.offer_code)
      const productId = normalizeProductId(data.product_id)
      const maquininha = normalizeMaquininha((data as { maquininha?: unknown }).maquininha)
      insertData = {
        ...insertData,
        lead_name:           data.lead_name,
        product:             data.product,
        value:               data.value,
        is_recurring:        data.is_recurring ?? false,
        subscription_id:     data.subscription_id ?? null,
        installment_number:  data.installment_number ?? (data.is_recurring ? 1 : null),
        total_installments:  data.total_installments ?? null,
        sale_type:           saleType,
        coupon_code:         data.coupon_code || null,
        // só envia a coluna quando há código: venda sem oferta grava IGUAL a sempre (e funciona mesmo antes da migração)
        ...(offerCode ? { offer_code: offerCode } : {}),
        ...(productId ? { product_id: productId } : {}),
        // só envia a coluna quando a requisição trouxe sim/não: venda sem o campo grava IGUAL a sempre (e funciona mesmo antes do SQL)
        ...(maquininha !== null ? { maquininha } : {}),
        deal_id:             data.deal_id || null,
        transaction_id:      data.transaction_id || null,
        // Dados do comprador — pra insights futuros (recompra, vendas por
        // estado/cidade, forma de pagamento). Sempre null se não vier, nunca
        // quebra a gravação da venda.
        document:            data.document || null,
        email:                data.email || null,
        phone:                data.phone || null,
        city:                 data.city || null,
        state:                data.state || null,
        payment_type:         data.payment_type || null,
        payment_installments: data.payment_installments ?? null,
        // Nome/categoria do evento — usa o que veio na venda; se faltar e
        // for cupom de evento (EV_), tenta puxar do link que gerou o
        // cupom (cobre o caso de cupom pré-pronto, onde quem dispara a
        // venda pode não ter esse dado à mão na hora).
        event_name:     data.event_name || (isEventCoupon ? (couponLinkRow?.event_name ?? null) : null),
        event_category: data.event_category || (isEventCoupon ? (couponLinkRow?.event_category ?? null) : null),
        // Desconto "não considerado" (Upsell, 2 Links, FIES, Prouni) —
        // vem marcado desde a geração do link e é só copiado pra venda
        // aqui, pelo mesmo cupom. Cupom que nunca passou por geração de
        // link (ex: embaixador) não acha nada e fica false: conta normal.
        desconto_ignorado: couponLinkRow?.desconto_ignorado === true,
        motivo_desconto:   couponLinkRow?.motivo_desconto ?? null,
      }

      // Enriquece a venda com a condição de pagamento do link que a gerou —
      // reaproveita o couponLinkRow já buscado no início da função (antes
      // só existia essa busca aqui, feita de novo; agora usa o mesmo
      // resultado, sem consultar o banco duas vezes pelo mesmo cupom).
      // Cupom de embaixador (ou qualquer cupom que nunca passou pela
      // geração de link) simplesmente não acha nada aqui, e os campos
      // ficam null — comportamento esperado, não erro.
      if (couponLinkRow) {
        matchedLink = couponLinkRow
        insertData.payment_mode = couponLinkRow.payment_mode
        insertData.installments_no_interest = couponLinkRow.installments_no_interest
      }

      // Se essa venda pertence a uma assinatura que já tem uma transferência
      // "em pé" (aprovada anteriormente), aplica automaticamente na parcela
      // nova também — é assim que "todas as parcelas futuras" funciona: elas
      // nem existem ainda no momento da transferência, então cada parcela
      // nova precisa checar essa regra sozinha, na hora que é criada.
      if (data.subscription_id) {
        const { data: transfer } = await admin
          .from('subscription_transfers')
          .select('mode, co_closer_id, co_closer_hubspot_id')
          .eq('subscription_id', data.subscription_id)
          .maybeSingle()

        if (transfer) {
          if (transfer.mode === 'correct') {
            // Corrige a atribuição (era self-checkout, na prática é venda do closer)
            insertData.is_self_checkout  = false
            insertData.seller_type       = 'closer'
            // subscription_transfers.co_closer_id guarda um id de PERFIL
            // (profiles.id), mas telao_events.closer_id aponta pra tabela
            // closers — são ids diferentes. Copiar direto violava a chave
            // estrangeira (telao_events_closer_id_fkey) e a parcela inteira
            // era recusada. Traduz pelo hubspot_id, que é o mesmo nas duas
            // tabelas. Se por algum motivo o closer não for achado, grava
            // sem closer_id mas mantém o hubspot_id: a venda nunca é
            // perdida por causa da atribuição, e os painéis que casam pelo
            // hubspot_id continuam enxergando.
            const transferCloser = transfer.co_closer_hubspot_id
              ? (closerList.find(c => c.hubspot_id && String(c.hubspot_id).trim() === String(transfer.co_closer_hubspot_id).trim()) ?? null)
              : null
            insertData.closer_id         = transferCloser?.id ?? null
            insertData.closer_name       = transferCloser?.name ?? insertData.closer_name ?? null
            insertData.closer_hubspot_id = transfer.co_closer_hubspot_id
          } else {
            // Mantém a atribuição original (embaixador/closer) e soma o co-closer
            insertData.co_closer_id         = transfer.co_closer_id
            insertData.co_closer_hubspot_id = transfer.co_closer_hubspot_id
          }
          insertData.transferred_at = new Date().toISOString()
        }
      }
    } else {
      insertData = { ...insertData, ambassador_name: data.ambassador_name, college: data.college, class: data.class }
    }

    let { data: inserted, error } = await admin.from('telao_events').insert(insertData).select().single()
    // Rede de segurança: se o banco ainda NÃO tem a coluna offer_code ou product_id (migração não rodada), a venda não se perde —
    // grava sem aquele dado e deixa o aviso no log (uma coluna por tentativa).
    let tentativa: Record<string, unknown> = insertData
    for (let t = 0; t < 3 && error; t++) {
      const falta = (['offer_code', 'product_id', 'maquininha'] as const).find(c => c in tentativa && new RegExp(c).test(error!.message ?? ''))
      if (!falta) break
      console.error(`[telao/events] ATENÇÃO: a coluna telao_events.${falta} não existe — rode migration-oferta.sql / migration-produto.sql / migration-maquininha.sql. Gravando a venda SEM esse dado.`)
      tentativa = { ...tentativa }; delete tentativa[falta]
      ;({ data: inserted, error } = await admin.from('telao_events').insert(tentativa).select().single())
    }

    if (error) {
      console.error('[telao/events] Insert error:', error)
      return NextResponse.json({ error: error.message }, { status: 500, headers: CORS })
    }

    // Marca o link como convertido — só depois da venda ter sido gravada com
    // sucesso, pra não marcar conversão de uma venda que na prática falhou.
    if (matchedLink) {
      const { error: linkUpdateError } = await admin.from('geracoes_links').update({
        converted_at: occurredAt,
        converted_transaction_id: (data as any).transaction_id || null,
      }).eq('id', matchedLink.id)
      if (linkUpdateError) console.error('[telao/events] Erro ao marcar link como convertido:', linkUpdateError.message)

      // Os outros links do MESMO negócio que ainda não converteram ficam
      // "superados" por esse — o negócio já foi resolvido, não faz sentido
      // continuar cobrando reemissões antigas do mesmo lead.
      if (matchedLink.deal_id) {
        const { error: supersedeError } = await admin.from('geracoes_links')
          .update({ superseded_by_link_id: matchedLink.id })
          .eq('deal_id', matchedLink.deal_id)
          .neq('id', matchedLink.id)
          .is('converted_at', null)
          .is('superseded_by_link_id', null)
        if (supersedeError) console.error('[telao/events] Erro ao marcar reemissões superadas:', supersedeError.message)
      }
    }

    return NextResponse.json({
      ok:                 true,
      id:                 inserted.id,
      closer_matched:     matched?.name ?? null,
      closer_hubspot_id:  matched?.hubspot_id ?? null,
      is_self_checkout:   isSelfCO,
      seller_type:        finalSellerType,
      sale_type:          data.event_type === 'sale' ? deriveSaleType(data) : null,
      offer_code:        inserted?.offer_code ?? null,
      product_id:       inserted?.product_id ?? null,
      link_matched:       matchedLink ? true : false,
    }, { status: 201, headers: CORS })

  } catch (err: any) {
    console.error('[telao/events] Error:', err)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500, headers: CORS })
  }
}
