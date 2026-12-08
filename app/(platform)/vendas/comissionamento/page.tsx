import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ComissionamentoClient } from './ComissionamentoClient'

export const dynamic = 'force-dynamic'
// "Vendas > Comissionamento": superadmin vê todos os closers do time e configura o mês; consultor vê só o próprio.
export default async function ComissionamentoPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role, team').eq('id', user.id).single()
  return <ComissionamentoClient isSuper={(profile as any)?.role === 'superadmin'} team={(profile as any)?.team ?? null} />
}
