import type { Role, ModuleKey } from '@/types/database'
import { SUPERADMIN_ONLY_KEYS } from '@/lib/rbac/catalog'

// Itens de Administração (e demais telas só de superadmin) nunca valem para consultor,
// mesmo que alguém tenha uma liberação antiga no banco. Para superadmin NÃO existe atalho:
// só enxerga o que estiver marcado nas caixinhas do usuário.
export const SUPERADMIN_ONLY: ModuleKey[] = SUPERADMIN_ONLY_KEYS as ModuleKey[]

export function canAccessModule(role: Role, granted: ModuleKey[], module: ModuleKey): boolean {
  if (SUPERADMIN_ONLY.includes(module) && role !== 'superadmin') return false
  return granted.includes(module)
}
