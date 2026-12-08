import { comCtx, lerJson, params } from '@/lib/vendas/route'
import { hExcecaoAdicionar, hExcecaoBuscar, hExcecaoRemover } from '@/lib/comissionamento/handlers'
export const dynamic = 'force-dynamic'
// Somente superadmin: busca a venda pelo HP e inclui/remove a venda do cálculo de UM closer em UM mês (não altera a venda).
export async function GET(req: Request) { return comCtx(ctx => hExcecaoBuscar(ctx, params(req))) }
export async function POST(req: Request) { const body = await lerJson(req); return comCtx(ctx => hExcecaoAdicionar(ctx, body)) }
export async function DELETE(req: Request) { const body = await lerJson(req); return comCtx(ctx => hExcecaoRemover(ctx, body)) }
