import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { JOB_ROLE_VALUES, ACCESS_ROLES, appliesTo } from '@/lib/rbac/catalog'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: me } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()
  if ((me as any)?.role !== 'superadmin')
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const admin = createAdminClient()

  const formData  = await req.formData()
  const mode      = formData.get('mode') as string
  const name      = formData.get('name') as string
  const email     = formData.get('email') as string
  const password  = formData.get('password') as string
  const role      = formData.get('role') as string
  const job_role  = (formData.get('job_role') as string) || null
  const team      = (formData.get('team') as string) || null
  const hubspot_id = (formData.get('hubspot_id') as string) || null  // ← novo
  const userId    = formData.get('userId') as string | null
  const avatar    = formData.get('avatar') as File | null

  // Validação: nível de acesso e cargo só aceitam os valores conhecidos (cargo vazio = sem cargo).
  if (!(ACCESS_ROLES as readonly string[]).includes(role))
    return NextResponse.json({ error: 'Nível de acesso inválido.' }, { status: 400 })
  if (job_role && !JOB_ROLE_VALUES.includes(job_role))
    return NextResponse.json({ error: 'Cargo inválido.' }, { status: 400 })
  if (mode !== 'create' && !userId)
    return NextResponse.json({ error: 'Usuário não informado.' }, { status: 400 })

  // Módulos: só vale id que existe e está ativo. Os módulos desativados no banco não aparecem no formulário,
  // então a liberação deles que já existia é preservada (só se troca o que o formulário mostrou).
  let requested: string[] = []
  try { requested = JSON.parse((formData.get('modules') as string) || '[]') } catch {
    return NextResponse.json({ error: 'Módulos inválidos.' }, { status: 400 })
  }
  if (!Array.isArray(requested) || requested.some(m => typeof m !== 'string'))
    return NextResponse.json({ error: 'Módulos inválidos.' }, { status: 400 })
  const { data: activeMods } = await admin.from('modules').select('id,key').eq('is_active', true)
  const activeIds = (activeMods ?? []).map((m: any) => m.id as string)
  const keyById = new Map((activeMods ?? []).map((m: any) => [m.id as string, String(m.key)]))
  // Só vale módulo que existe, está ativo E se aplica ao nível escolhido (consultor nunca recebe item de Administração).
  let modules = Array.from(new Set(requested)).filter(id => activeIds.includes(id) && appliesTo(keyById.get(id)!, role))
  // Editando o próprio usuário: o acesso a "Usuários" não pode ser removido (evita se trancar fora).
  if (mode !== 'create' && userId === user.id && role === 'superadmin') {
    const self = (activeMods ?? []).find((m: any) => m.key === 'admin-usuarios')
    if (self && !modules.includes((self as any).id)) modules = [...modules, (self as any).id]
  }

  // Upload de avatar
  let avatar_url: string | undefined
  if (avatar && avatar.size > 0) {
    const ext = avatar.name.split('.').pop() ?? 'jpg'
    const targetId = userId ?? 'new'
    const path = `avatars/${targetId}-${Date.now()}.${ext}`
    const bytes = await avatar.arrayBuffer()
    const { error: uploadErr } = await admin.storage
      .from('avatars')
      .upload(path, bytes, { contentType: avatar.type, upsert: true })
    if (!uploadErr) {
      const { data: urlData } = admin.storage.from('avatars').getPublicUrl(path)
      avatar_url = urlData.publicUrl
    }
  }

  if (mode === 'create') {
    const { data: authData, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name },
    })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    await admin.from('profiles').insert({
      id: authData.user.id, name, email, role,
      job_role, team,
      hubspot_id,                              // ← salva o HubSpot ID
      ...(avatar_url ? { avatar_url } : {}),
    } as any)

    // Também salva o hubspot_id no closer correspondente (se existir)
    if (hubspot_id && job_role === 'closer') {
      await admin.from('closers')
        .update({ hubspot_id })
        .eq('hubspot_id', hubspot_id)
    }

    if (modules.length > 0) {
      const { error: permErr } = await admin.from('user_module_permissions').insert(
        modules.map(mid => ({
          user_id: authData.user.id, module_id: mid, granted: true, granted_by: user.id,
        })) as any
      )
      if (permErr) return NextResponse.json({ error: `Usuário criado, mas não foi possível salvar os módulos: ${permErr.message}` }, { status: 500 })
    }
  } else {
    await admin.from('profiles').update({
      name, email, role, job_role, team,
      hubspot_id,                              // ← atualiza o HubSpot ID
      ...(avatar_url ? { avatar_url } : {}),
    } as any).eq('id', userId!)

    if (password?.trim()) {
      await admin.auth.admin.updateUserById(userId!, { password })
    }

    if (activeIds.length > 0)
      await admin.from('user_module_permissions').delete().eq('user_id', userId!).in('module_id', activeIds)
    if (modules.length > 0) {
      const { error: permErr } = await admin.from('user_module_permissions').insert(
        modules.map(mid => ({
          user_id: userId!, module_id: mid, granted: true, granted_by: user.id,
        })) as any
      )
      if (permErr) return NextResponse.json({ error: `Não foi possível salvar os módulos: ${permErr.message}` }, { status: 500 })
    }
  }

  return NextResponse.json({ ok: true })
}
