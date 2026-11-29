// ══ Maquininha: a venda foi paga na MAQUININHA do evento? ═══════════════════════════════════════════════════════════════
// Regra PURA (sem banco, sem tela), usada pela rota de eventos ao gravar a venda. O que manda é o campo `maquininha` da requisição:
//   sim / true / 1 / s  → true (maquininha)      não / false / 0 / n → false (Hotmart)      qualquer outra coisa / ausente → null (não marcado)
// Nunca lança erro: é dado de enriquecimento e NUNCA pode barrar a venda.
const SIM = new Set(['sim', 's', 'true', '1', 'yes', 'y', 'maquininha'])
const NAO = new Set(['nao', 'n', 'false', '0', 'no', 'hotmart'])

export function normalizeMaquininha(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v
  if (v === 1) return true
  if (v === 0) return false
  if (typeof v !== 'string') return null
  const k = v.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  return SIM.has(k) ? true : NAO.has(k) ? false : null
}
