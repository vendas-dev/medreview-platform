// Validador de Tipo de Aluno — lógica pura (sem rede): valida o e-mail e traduz a resposta da integração (n8n) em algo que a tela mostra.
export type TipoAluno = 'Novo aluno' | 'Ex-aluno' | 'Aluno'
export interface ResultadoAluno { tipo: TipoAluno; inicio: string | null; fim: string | null; ativas: number; expiradas: number; produto: string | null }

/** Mesmo valor fixo que a integração espera para seguir o ramo do validador. */
export const DEAL_ID_VALIDADOR = 'validador'
export const URL_PADRAO = 'https://primary-production-7f0e.up.railway.app/webhook/7dd9ad87-eabf-49cf-a9ba-01420fa4527b'

export function normalizarEmail(s: unknown): string { return typeof s === 'string' ? s.trim().toLowerCase() : '' }
export function emailValido(s: string): boolean { return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) }

// ── Busca por CPF ──
/** Como o lead é procurado: pelo e-mail ou pelo CPF. Vai junto na requisição (`tipoBusca`) para a integração saber qual ramo seguir. */
export type TipoBusca = 'email' | 'cpf'
export const soDigitos = (s: unknown): string => (typeof s === 'string' ? s.replace(/\D/g, '') : '')
/** Máscara progressiva XXX.XXX.XXX-XX: só põe o separador quando já existe dígito depois dele (dá para apagar sem travar). Ignora letras e passa de 11 dígitos. */
export function mascararCpf(s: unknown): string {
  const d = soDigitos(s).slice(0, 11)
  if (d.length <= 3) return d
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}
/** CPF válido: 11 dígitos, não todos iguais e os dois dígitos verificadores conferem (aceita com ou sem máscara). */
export function cpfValido(s: unknown): boolean {
  const d = soDigitos(s)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const dv = (n: number) => { let t = 0; for (let i = 0; i < n; i++) t += +d[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === +d[9] && dv(10) === +d[10]
}
/** Corpo enviado à integração (n8n). `tipoBusca` diz qual identificador veio: e-mail → `email`; CPF → `cpf` só com os 11 dígitos (sem máscara). */
export function montarPayload(busca: TipoBusca, valor: string): Record<string, string> {
  return busca === 'cpf' ? { tipoBusca: 'cpf', cpf: soDigitos(valor), dealId: DEAL_ID_VALIDADOR } : { tipoBusca: 'email', email: normalizarEmail(valor), dealId: DEAL_ID_VALIDADOR }
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0 }
const txt = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** A integração devolve um ARRAY com 1 objeto (ou o objeto direto). Reconhece os 3 tipos; qualquer outra coisa → null (a tela mostra erro, não chuta). */
export function lerResposta(bruto: unknown): ResultadoAluno | null {
  const x = Array.isArray(bruto) ? bruto[0] : bruto
  if (!x || typeof x !== 'object') return null
  const o = x as Record<string, unknown>
  const t = typeof o.tipo_cliente === 'string' ? o.tipo_cliente.trim().toLowerCase() : ''
  const tipo: TipoAluno | null = t === 'novo aluno' ? 'Novo aluno' : t === 'ex-aluno' || t === 'ex aluno' ? 'Ex-aluno' : t === 'aluno' ? 'Aluno' : null
  if (!tipo) return null
  const aluno = tipo === 'Aluno'
  return { tipo, inicio: aluno ? txt(o.data_matricula_recente_ativa_inicio) : null, fim: aluno ? txt(o.data_matricula_recente_ativa_fim) : null, ativas: num(o.matriculas_ativas), expiradas: num(o.matriculas_expiradas), produto: tipo === 'Novo aluno' ? null : txt(o.produto_matricula_recente) }
}

/** "2026-11-22 23:59:59" → "22/11/2026" (sem passar por Date: não sofre com fuso). */
export function dataBR(s: string | null): string {
  const m = s && /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—'
}
/** Dias inteiros de `hoje` (YYYY-MM-DD) até a data fim; negativo = já terminou. */
export function diasAte(fim: string | null, hoje: string): number | null {
  const m = fim && /^(\d{4})-(\d{2})-(\d{2})/.exec(fim)
  if (!m) return null
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.parse(hoje + 'T00:00:00Z')) / 86400000)
}

const utc = (s: string | null) => { const m = s && /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null }
/** Quanto da matrícula já passou (0–100), de `inicio` a `fim`, em `hoje` (YYYY-MM-DD). null se faltar data ou o intervalo for inválido. */
export function progressoMatricula(inicio: string | null, fim: string | null, hoje: string): number | null {
  const a = utc(inicio), b = utc(fim), h = utc(hoje)
  if (a === null || b === null || h === null || b <= a) return null
  return Math.max(0, Math.min(100, Math.round(((h - a) / (b - a)) * 100)))
}
