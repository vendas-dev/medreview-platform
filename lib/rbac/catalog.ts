// Catálogo de acessos: cargos e módulos liberáveis (agrupados em seções que espelham o menu).
// Lógica pura — sem React e sem banco — para o formulário de usuário, a rota de salvar, o menu e os testes usarem a mesma regra.

// ── Cargos ────────────────────────────────────────────────────────────────
// O valor é o que fica salvo em profiles.job_role (texto livre no banco). Os quatro primeiros já existiam;
// 'closer' continua sendo o único que abre os campos de time/HubSpot (lib/dashboard/eventGoals usa job_role === 'closer').
export const JOB_ROLES = [
  { value: 'closer',               label: 'Closer' },
  { value: 'supervisor',           label: 'Supervisor' },
  { value: 'gerente',              label: 'Gerente' },
  { value: 'analista-marketing',   label: 'Analista - Marketing' },
  { value: 'analista-sales-ops',   label: 'Analista - Sales Ops' },
  { value: 'analista-crm',         label: 'Analista - CRM' },
  { value: 'coordenador-comercial', label: 'Coordenador Comercial' },
  { value: 'head-comercial',       label: 'Head Comercial' },
  { value: 'head-marketing',       label: 'Head Marketing' },
  { value: 'founder',              label: 'Founder' },
  { value: 'outro',                label: 'Outro' },
] as const

export const JOB_ROLE_VALUES: string[] = JOB_ROLES.map(j => j.value)

export function jobRoleLabel(v: string | null | undefined): string {
  if (!v) return ''
  return JOB_ROLES.find(j => j.value === v)?.label ?? v
}

// ── Níveis de acesso (não mudam) ─────────────────────────────────────────
export const ACCESS_ROLES = ['consultor', 'superadmin'] as const
export type AccessRole = (typeof ACCESS_ROLES)[number]

// ── Módulos por seção ────────────────────────────────────────────────────
// `only`: o item só existe para esse nível (ex.: Administração é só do superadmin; "Minhas Vendas" é só do consultor).
// Sem `only` vale para os dois níveis. Cada item corresponde a UM subitem do menu (veja components/shell/Sidebar.tsx).
export interface ModuleItem { key: string; label: string; hint?: string; only?: AccessRole }
export interface ModuleSection { id: string; label: string; items: ModuleItem[] }

export const MODULE_SECTIONS: ModuleSection[] = [
  {
    id: 'dashboard', label: 'Dashboard',
    items: [
      { key: 'dashboard',          label: 'Dados Gerais' },
      { key: 'dashboard-forecast', label: 'Forecast',  only: 'superadmin' },
      { key: 'dashboard-eventos',  label: 'Eventos',   only: 'superadmin' },
    ],
  },
  {
    id: 'vendas', label: 'Vendas',
    items: [
      { key: 'minhas-vendas',      label: 'Minhas Vendas',      only: 'consultor' },
      { key: 'vendas-gerais',      label: 'Vendas Gerais',      only: 'superadmin' },
      { key: 'vendas-individuais', label: 'Vendas Individuais', only: 'superadmin' },
      { key: 'trocas-venda',       label: 'Trocas de Venda' },
      { key: 'comissionamento',    label: 'Comissionamento', hint: 'Consultor vê só o dele; superadmin vê todos' },
    ],
  },
  {
    id: 'medy', label: 'Medy',
    items: [
      { key: 'medy', label: 'Medy', hint: 'Assistente de IA' },
    ],
  },
  {
    id: 'onboarding', label: 'Onboarding',
    items: [
      { key: 'onboarding',            label: 'Onboarding',           hint: 'Trilha, videoaulas e simulado' },
      { key: 'onboarding-config',     label: 'Config. IA',           only: 'superadmin' },
      { key: 'onboarding-dashboard',  label: 'Dashboard do onboarding', only: 'superadmin' },
      { key: 'onboarding-simulados',  label: 'Simulados',            only: 'superadmin' },
    ],
  },
  {
    id: 'ferramentas', label: 'Ferramentas',
    items: [
      { key: 'telao',           label: 'Telão' },
      { key: 'telao-completo',  label: 'Telão Completo', only: 'superadmin' },
      { key: 'calculadora2',    label: 'Calculadora' },
      { key: 'milestones',      label: 'Milestones' },
      { key: 'templates',       label: 'Templates' },
      { key: 'disparos',        label: 'Disparos' },
      { key: 'links',           label: 'Links' },
      { key: 'medmidia',        label: 'MedMídia' },
      { key: 'validador-aluno', label: 'Validador de Tipo de Aluno' },
    ],
  },
  {
    id: 'administracao', label: 'Administração',
    items: [
      { key: 'admin-metas',        label: 'Meta dos Closers', only: 'superadmin' },
      { key: 'admin-campanhas',    label: 'Campanhas',        only: 'superadmin' },
      { key: 'admin-notificacoes', label: 'Notificação',      only: 'superadmin' },
      { key: 'admin-modulos',      label: 'Módulos',          only: 'superadmin' },
      { key: 'admin-usuarios',     label: 'Usuários',         only: 'superadmin' },
      { key: 'admin-sales-ops-ai', label: 'Sales Ops AI',     only: 'superadmin' },
    ],
  },
]

/** Módulo antigo "Administração" (um só): não controla nenhum item do menu e some do formulário. */
export const LEGACY_KEYS: string[] = ['admin']

const ALL_ITEMS: ModuleItem[] = MODULE_SECTIONS.flatMap(s => s.items)
const ITEM_BY_KEY = new Map(ALL_ITEMS.map(i => [i.key, i]))

/** Keys que só o superadmin pode ter (consultor nunca recebe, mesmo que alguém tente liberar). */
export const SUPERADMIN_ONLY_KEYS: string[] = [...ALL_ITEMS.filter(i => i.only === 'superadmin').map(i => i.key), ...LEGACY_KEYS]

/** Esse módulo vale para esse nível? Key desconhecida (módulo criado depois) vale para os dois; o módulo antigo "admin" não vale para ninguém. */
export function appliesTo(key: string, role: string): boolean {
  if (LEGACY_KEYS.includes(key)) return false
  const it = ITEM_BY_KEY.get(key)
  if (!it || !it.only) return true
  return it.only === role
}

/** Mantém só os módulos que fazem sentido para o nível escolhido. */
export function sanitizeKeys(keys: string[], role: string): string[] {
  return keys.filter(k => appliesTo(k, role))
}

/** Módulos que um usuário NOVO já recebe marcados, conforme o nível. */
export function defaultKeysFor(role: string): string[] {
  if (role === 'superadmin') return ALL_ITEMS.filter(i => i.only !== 'consultor').map(i => i.key)
  return ['dashboard', 'medy', 'onboarding', 'minhas-vendas', 'trocas-venda', 'telao', 'milestones', 'templates', 'medmidia', 'validador-aluno']
}

export interface ModuleRef { id: string; key: string; label?: string; description?: string | null }

/** Uma seção do formulário já resolvida com os módulos reais do banco, para o nível escolhido. */
export interface ResolvedSection { id: string; label: string; items: (ModuleItem & { id: string })[] }

/**
 * Cruza o catálogo com os módulos ativos do banco, para o NÍVEL escolhido.
 * Item que não se aplica ao nível (ex.: Administração para consultor) não aparece, e seção sem item some.
 * Módulo ativo que o catálogo não conhece cai numa seção "Outros" (nunca some nem é apagado ao salvar).
 */
export function resolveSections(modules: ModuleRef[], role: string = 'superadmin'): ResolvedSection[] {
  const byKey = new Map(modules.map(m => [m.key, m]))
  const used = new Set<string>(LEGACY_KEYS)
  const out: ResolvedSection[] = []
  for (const s of MODULE_SECTIONS) {
    const items = s.items.flatMap(it => {
      used.add(it.key)
      const m = byKey.get(it.key)
      if (!m || !appliesTo(it.key, role)) return []
      return [{ ...it, id: m.id }]
    })
    if (items.length) out.push({ id: s.id, label: s.label, items })
  }
  const rest = modules.filter(m => !used.has(m.key))
  if (rest.length) {
    out.push({
      id: 'outros', label: 'Outros',
      items: rest.map(m => ({ key: m.key, label: m.label ?? m.key, hint: m.description ?? undefined, id: m.id })),
    })
  }
  return out
}

export type SectionState = 'all' | 'some' | 'none'

export function sectionState(section: ResolvedSection, checked: string[]): SectionState {
  const n = section.items.filter(i => checked.includes(i.id)).length
  if (n === 0) return 'none'
  return n === section.items.length ? 'all' : 'some'
}

/**
 * Clique na caixinha da seção: marcada por inteiro → desmarca tudo; vazia ou parcial → marca todos os itens.
 * (Itens de outras seções não são tocados.) `locked` são ids que não podem ser desmarcados (ex.: o próprio acesso a Usuários).
 */
export function toggleSection(section: ResolvedSection, checked: string[], locked: string[] = []): string[] {
  const ids = section.items.map(i => i.id)
  if (sectionState(section, checked) === 'all')
    return checked.filter(id => !ids.includes(id) || locked.includes(id))
  return Array.from(new Set([...checked, ...ids]))
}

export function toggleItem(id: string, checked: string[], locked: string[] = []): string[] {
  if (locked.includes(id)) return checked.includes(id) ? checked : [...checked, id]
  return checked.includes(id) ? checked.filter(x => x !== id) : [...checked, id]
}

/** Ids marcados por padrão na criação para um nível (só os que existem no banco). */
export function defaultCheckedIds(modules: ModuleRef[], role: string = 'consultor'): string[] {
  const keys = defaultKeysFor(role)
  return modules.filter(m => keys.includes(m.key)).map(m => m.id)
}
