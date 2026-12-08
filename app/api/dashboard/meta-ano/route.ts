import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSession } from '@/lib/campaigns/auth'
import { computeRealizadoAno } from '@/lib/dashboard/metaAnoServer'

export const dynamic = 'force-dynamic'

// Meta do ano: quanto já foi vendido de 1º de janeiro até hoje (só o total da empresa, sem detalhe). Qualquer usuário logado: Forecast (superadmin) e home dos closers.
export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    return NextResponse.json(await computeRealizadoAno(createAdminClient()), { headers: { 'Cache-Control': 'no-store' } })
  } catch (e: any) {
    console.error('[forecast/meta-ano]', e?.message ?? e)
    return NextResponse.json({ error: 'Erro ao calcular a receita do ano' }, { status: 500 })
  }
}
