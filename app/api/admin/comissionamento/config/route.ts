import { comCtx, lerJson, params } from '@/lib/vendas/route'
import { hConfigLer, hConfigSalvar } from '@/lib/comissionamento/handlers'
export const dynamic = 'force-dynamic'
// Somente superadmin: lê e grava a configuração de comissionamento DO MÊS.
export async function GET(req: Request) { return comCtx(ctx => hConfigLer(ctx, params(req))) }
export async function PUT(req: Request) { const body = await lerJson(req); return comCtx(ctx => hConfigSalvar(ctx, body)) }
