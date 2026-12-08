import { comCtx, params } from '@/lib/vendas/route'
import { hComissionamento } from '@/lib/comissionamento/handlers'
export const dynamic = 'force-dynamic'
// Superadmin: todos os closers do time. Consultor: só o próprio comissionamento.
export async function GET(req: Request) { return comCtx(ctx => hComissionamento(ctx, params(req))) }
