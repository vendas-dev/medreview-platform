import type { Role, ModuleKey } from '@/types/database'
import { canAccessModule } from '@/lib/rbac/permissions'

// Filtro do menu: o que o usuário enxerga conforme o nível e as caixinhas de módulos liberadas.
// Cada nó pode ter `mod` (a caixinha que o libera). Nó com filhos aparece só se sobrar ao menos um filho visível.
// Nó sem `mod` e sem filhos fica sempre visível. Não há exceção para superadmin.
interface FNode { mod?: string; adminOnly?: boolean; children?: FNode[]; [k: string]: any }

export function filterNav<T extends FNode>(
  nav: T[],
  ctx: { role: Role; granted: ModuleKey[]; activeKeys: string[] | null },
): T[] {
  const isAdmin = ctx.role === 'superadmin'
  // activeKeys === null → módulos ainda carregando: não esconde por "módulo desativado" nesse instante.
  const gate = (key: string) => {
    if (ctx.activeKeys !== null && !ctx.activeKeys.includes(key)) return false
    return canAccessModule(ctx.role, ctx.granted, key as ModuleKey)
  }
  const walk = (nodes: T[]): T[] => nodes.flatMap(n => {
    if (n.adminOnly && !isAdmin) return []
    if (n.children) {
      const kids = walk(n.children as T[])
      return kids.length ? [{ ...n, children: kids }] : []
    }
    return !n.mod || gate(n.mod) ? [n] : []
  })
  return walk(nav)
}
