'use client'
import { textoMinimos } from '@/lib/comissionamento/calc'
import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Download, Trash2, X } from 'lucide-react'
import { Btn, Chip } from '@/components/vendas/ui'
import { fmtBRL, verticalCor, verticalLabel } from '@/lib/vendas/format'

export interface ExcecaoItem { id: string; tx: string; criada_em: string | null; status: 'ok' | 'duplicada' | 'ausente'; date: string | null; valor: number; vertical: string | null; produto: string | null; lead: string | null; closer_original: string | null; tipo?: 'adicionar' | 'retirar'; motivo?: string | null }
export interface LinhaExtrato {
  excecao?: boolean
  retirada?: boolean
  id: string | number | null; tx: string | null; date: string; diaSemana: string; produto: string | null; lead: string | null; papel: 'principal' | 'co' | null
  vertical: string; value: number; entra: boolean; naoUtil: boolean; motivoNaoUtil: 'feriado' | 'sabado' | 'domingo' | null
  contrib: number | null; aceleradorFds: number | null
}
export interface PorVerticalExtrato { vertical: string; manual?: boolean; peso: number; fat: number; meta: number; att: number; contrib: number; fatFds: number; contribFds: number }
export interface DadosExtrato {
  name: string; avatar_url?: string | null; cargo: string | null; nivel: string | null; subnivel: number | null; rv_ref: number; ramp: boolean; fixo: number; total: number; rvFinal: number
  variavelBase: number; variavelMensal: number; attGlobal: number; fatTotal: number; meta_total: number; foraDasVerticais: number
  fds: { vendas: number; parcela: number; acelerador: number }
  tier: { aplicado: { min_global: number; bonus_pct: number; min_vertical: Record<'anestreview' | 'oftreview' | 'ortopreview', number | null> } | null; pct: number; bonus: number; barrado: string | null }
  linhas: LinhaExtrato[]; porVertical: PorVerticalExtrato[]; excecoes?: ExcecaoItem[]; retiradas?: { vendas: number; valor: number }
}

const pct = (x: number) => `${(Math.round(x * 10000 + 1e-9) / 100).toString().replace('.', ',')}%`
const dataBR = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
const brl4 = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })
const csvNum = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','))
const csvTxt = (s: string | null | undefined) => `"${String(s ?? '').replace(/"/g, '""')}"`
export function baixarCsvExtrato(c: DadosExtrato, mes: string) {
  const cab = ['Data', 'Dia', 'Vertical', 'Produto', 'Lead', 'Papel', 'Transação', 'Valor (R$)', 'Entra na conta', 'Dia não útil', 'Parte da variável (R$)', 'Acelerador fim de semana (R$)', 'Adicionada por exceção', 'Retirada por exceção']
  const linhas = c.linhas.map(l => [dataBR(l.date), l.diaSemana, verticalLabel(l.vertical), csvTxt(l.produto), csvTxt(l.lead), l.papel === 'co' ? 'co-closer' : 'principal', csvTxt(l.tx), csvNum(l.value), l.entra ? 'sim' : 'não', l.motivoNaoUtil ?? '', csvNum(l.contrib), csvNum(l.aceleradorFds), l.excecao ? 'sim' : 'não', l.retirada ? 'sim' : 'não'].join(';'))
  const resumo = ['', `RESUMO;${c.name};${mes}`, `Referência da variável;${csvNum(c.rv_ref)}`, `Variável mensal;${csvNum(c.variavelMensal)}`, `Acelerador fim de semana/feriado;${csvNum(c.fds.acelerador)}`, `Acelerador de atingimento;${csvNum(c.tier.bonus)}`, `RV final;${csvNum(c.rvFinal)}`, `Fixo;${csvNum(c.fixo)}`, `Remuneração total;${csvNum(c.total)}`]
  const blob = new Blob(['﻿' + [cab.join(';'), ...linhas, ...resumo].join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
  a.download = `extrato-comissao-${c.name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${mes}.csv`
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}


const CSS = `
.ex{--ex-soft:color-mix(in srgb,var(--foreground) 4%,transparent);--ex-line:color-mix(in srgb,var(--border) 85%,transparent)}
.ex-sec{display:flex;flex-direction:column;gap:8px}
.ex-h{margin:0;display:flex;align-items:baseline;gap:8px;font-size:13px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding-bottom:8px;border-bottom:2px solid var(--foreground)}
.ex-h small{font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--muted-foreground)}
.ex-t{width:100%;border-collapse:collapse;font-size:13px}
.ex-t th{text-align:left;padding:7px 10px;font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted-foreground);border-bottom:1px solid var(--ex-line);white-space:nowrap}
.ex-t td{padding:8px 10px;border-bottom:1px solid var(--ex-line);vertical-align:top}
.ex-t tbody tr:nth-child(even) td{background:var(--ex-soft)}
.ex-t .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ex-t .mut{color:var(--muted-foreground)}
.ex-t tfoot td{font-weight:800;border-top:2px solid var(--foreground);border-bottom:none;background:var(--ex-soft)}
.ex-t tbody tr.nu td{background:color-mix(in srgb,#f59e0b 10%,transparent)}
.ex-kv{display:flex;justify-content:space-between;gap:16px;padding:7px 10px;border-bottom:1px solid var(--ex-line);font-size:13px}
.ex-kv span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
.ex-kv.b{font-weight:800}
.ex-kv.sub span:first-child{color:var(--muted-foreground)}
.ex-total{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:14px 16px;border-radius:10px;background:color-mix(in srgb,#16a34a 12%,transparent);border:1px solid color-mix(in srgb,#16a34a 35%,var(--border));font-weight:800}
`
/** R1: Inbound = vendas Med-Review R1; Embaixadores certificados não é vertical de venda (atingimento informado à mão). */
export const rotuloComp = (v: string) => (v === 'embaixadores' ? 'Embaixadores certificados' : v === 'medreview' ? 'Inbound · Med-Review R1' : verticalLabel(v))
export const corComp = (v: string) => (v === 'embaixadores' ? '#d97706' : verticalCor(v))
const Dot = ({ v }: { v: string }) => <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 99, background: corComp(v), marginRight: 7 }} />
const KV = ({ k, v, cls, nota }: { k: React.ReactNode; v: string; cls?: string; nota?: string }) => (
  <div className={`ex-kv ${cls ?? ''}`}><span>{k}{nota && <em style={{ display: 'block', fontStyle: 'normal', fontSize: 11.5, fontWeight: 400, color: 'var(--muted-foreground)' }}>{nota}</em>}</span><span>{v}</span></div>
)
const Sec = ({ n, titulo, sub, children, dataV }: { n: number; titulo: string; sub?: string; children: React.ReactNode; dataV?: string }) => (
  <section data-v={dataV} className="ex-sec"><h3 className="ex-h">{n}. {titulo}{sub && <small>{sub}</small>}</h3>{children}</section>
)

/** Extrato da comissão de um closer: resumo do mês, a conta em tabelas simples e a lista de todas as vendas (com a parte de cada uma). */
export function ExtratoModal({ c, mes, rotulo, pesoFds, divisor, onClose, onRemoverExcecao }: { c: DadosExtrato; mes: string; rotulo: string; pesoFds: number; divisor: number; onClose: () => void; onRemoverExcecao?: (id: string) => Promise<string | null> }) {
  const [erroExc, setErroExc] = useState<string | null>(null)
  const exc = (c.excecoes ?? []).filter(e => e.tipo !== 'retirar'), ret = (c.excecoes ?? []).filter(e => e.tipo === 'retirar')
  const nSecVendas = 4 + (exc.length > 0 ? 1 : 0) + (ret.length > 0 ? 1 : 0)
  const entram = c.linhas.filter(l => l.entra), fora = c.linhas.filter(l => !l.entra && !l.retirada)
  const somaContrib = entram.reduce((s, l) => s + (l.contrib ?? 0), 0)
  const somaFat = c.porVertical.reduce((s, v) => s + v.fat, 0), somaParte = c.porVertical.reduce((s, v) => s + v.contrib, 0), somaFatFds = c.porVertical.reduce((s, v) => s + v.fatFds, 0), somaParteFds = c.porVertical.reduce((s, v) => s + v.contribFds, 0)
  return (
    <AnimatePresence>
      <motion.div data-v="extrato-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(8,10,20,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <style>{CSS}</style>
        <motion.div data-v="extrato-modal" className="ex" role="dialog" aria-modal="true" aria-label={`Extrato de ${c.name}`} initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }} onClick={e => e.stopPropagation()}
          style={{ width: 'min(980px, 100%)', maxHeight: '93vh', display: 'flex', flexDirection: 'column', background: 'var(--background)', color: 'var(--foreground)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden', boxShadow: '0 24px 70px -20px rgba(0,0,0,.5)' }}>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 24px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Extrato de comissão · {rotulo}</div>
              <div style={{ fontSize: 20, fontWeight: 800, margin: '2px 0 4px' }}>{c.name}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5, color: 'var(--muted-foreground)' }}>
                <span>{c.cargo ?? 'Sem enquadramento'}{c.nivel ? ` · ${c.nivel} · Sub ${c.subnivel}` : ''}</span>
                {c.ramp && <Chip cor="#b45309">Rampagem</Chip>}
              </div>
            </div>
            <Btn data-v="extrato-csv" size="sm" icon={<Download size={14} />} onClick={() => baixarCsvExtrato(c, mes)}>Baixar CSV</Btn>
            <button type="button" data-v="extrato-fechar" aria-label="Fechar" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--muted-foreground)', display: 'inline-flex' }}><X size={22} /></button>
          </header>

          <div style={{ overflowY: 'auto', padding: '22px 24px 28px', display: 'flex', flexDirection: 'column', gap: 28 }}>
            {/* Resumo */}
            <section data-v="extrato-fechamento" className="ex-sec">
              <h3 className="ex-h">Resumo do mês</h3>
              <div>
                <KV k="Fixo" v={fmtBRL(c.fixo)} />
                <KV k="Variável mensal" v={fmtBRL(c.variavelMensal)} nota={c.ramp ? `rampagem: ${fmtBRL(c.rv_ref)} ÷ ${divisor}` : `referência ${fmtBRL(c.rv_ref)} · atingimento por vertical (passo 1)`} />
                <KV k="Acelerador de fim de semana / feriado" v={`+ ${fmtBRL(c.fds.acelerador)}`} nota={c.ramp ? undefined : `${c.fds.vendas} venda${c.fds.vendas === 1 ? '' : 's'} em dia não útil · passo 2`} />
                <KV k="Acelerador de atingimento" v={`+ ${fmtBRL(c.tier.bonus)}`} nota={c.tier.aplicado ? `degrau de ${c.tier.aplicado.min_global}% · +${c.tier.pct}% · passo 3` : 'nenhum degrau atingido · passo 3'} />
                <KV k="RV final (variável + aceleradores)" v={fmtBRL(c.rvFinal)} cls="b" />
              </div>
              <div className="ex-total" style={{ marginTop: 6 }}>
                <span style={{ fontSize: 14 }}>REMUNERAÇÃO TOTAL (fixo + RV final)</span>
                <span data-v="extrato-total" style={{ fontSize: 26, color: '#16a34a', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(c.total)}</span>
              </div>
              <div style={{ marginTop: 6 }}>
                <KV k="Faturamento válido" v={fmtBRL(c.fatTotal)} cls="sub" />
                <KV k="Meta total" v={fmtBRL(c.meta_total)} cls="sub" />
                <KV k="Atingimento global (informativo)" v={pct(c.attGlobal)} cls="sub" />
              </div>
              <p style={{ margin: '4px 10px 0', fontSize: 11.5, color: 'var(--muted-foreground)' }}>A premiação das campanhas é à parte: não está somada nem usada em nenhuma conta deste extrato.</p>
            </section>

            <Sec n={1} titulo="Variável por vertical" dataV="extrato-vertical" sub={c.ramp ? `rampagem: referência ÷ ${divisor}, independente do atingimento` : `referência ${fmtBRL(c.rv_ref)} × peso × (faturamento ÷ meta) · sem teto de 100%`}>
              <div style={{ overflowX: 'auto' }}>
                <table className="ex-t">
                  <thead><tr><th>Vertical</th><th className="r">Peso</th><th className="r">Faturamento</th><th className="r">Meta</th><th className="r">Atingimento</th><th className="r">Valor da parte</th></tr></thead>
                  <tbody>
                    {c.porVertical.map(v => (
                      <tr key={v.vertical} data-v={`ext-vert-${v.vertical}`}>
                        <td><Dot v={v.vertical} />{rotuloComp(v.vertical)}</td><td className="r">{v.peso}%</td><td className="r">{v.manual ? '—' : fmtBRL(v.fat)}</td>
                        <td className="r">{v.manual ? 'informado' : v.meta > 0 ? fmtBRL(v.meta) : 'sem meta'}</td><td className="r" style={{ fontWeight: 700, color: v.att >= 1 ? '#16a34a' : undefined }}>{v.manual || v.meta > 0 ? pct(v.att) : '—'}</td>
                        <td className="r" style={{ fontWeight: 700 }}>{c.ramp ? '—' : fmtBRL(v.contrib)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td colSpan={2}>Total</td><td className="r">{fmtBRL(somaFat)}</td><td className="r">{fmtBRL(c.meta_total)}</td><td className="r">{pct(c.attGlobal)}</td><td className="r">{fmtBRL(c.variavelMensal)}</td></tr></tfoot>
                </table>
              </div>
              {c.ramp
                ? <p style={{ margin: '4px 10px 0', fontSize: 12.5 }}>Variável em rampagem = {fmtBRL(c.rv_ref)} ÷ {divisor} = <strong>{fmtBRL(c.variavelMensal)}</strong>. A tabela mostra o que foi vendido só como informação.</p>
                : <p style={{ margin: '4px 10px 0', fontSize: 12, color: 'var(--muted-foreground)' }}>Cada parte = {fmtBRL(c.rv_ref)} × peso × atingimento da vertical. A soma das partes é a variável mensal.</p>}
            </Sec>

            <Sec n={2} titulo="Fim de semana e feriado" dataV="extrato-fds" sub={c.ramp ? undefined : `vendas de sáb/dom/feriado × ${pesoFds}% sobre a parte da variável que elas geram`}>
              {c.ramp ? <p style={{ margin: '0 10px', fontSize: 13, color: 'var(--muted-foreground)' }}>Em rampagem não há aceleradores.</p> : (<>
                <div style={{ overflowX: 'auto' }}>
                  <table className="ex-t">
                    <thead><tr><th>Vertical</th><th className="r">Vendido em dias não úteis</th><th className="r">Parte da variável nessas vendas</th></tr></thead>
                    <tbody>{c.porVertical.map(v => <tr key={v.vertical}><td><Dot v={v.vertical} />{rotuloComp(v.vertical)}</td><td className="r">{fmtBRL(v.fatFds)}</td><td className="r">{fmtBRL(v.contribFds)}</td></tr>)}</tbody>
                    <tfoot><tr><td>Total ({c.fds.vendas} venda{c.fds.vendas === 1 ? '' : 's'})</td><td className="r">{fmtBRL(somaFatFds)}</td><td className="r">{fmtBRL(somaParteFds)}</td></tr></tfoot>
                  </table>
                </div>
                <KV k={`Acelerador = ${fmtBRL(c.fds.parcela)} × ${pesoFds}%`} v={`+ ${fmtBRL(c.fds.acelerador)}`} cls="b" />
                <p style={{ margin: '2px 10px 0', fontSize: 12, color: 'var(--muted-foreground)' }}>Essa parte já está dentro da variável do passo 1; aqui entra só o extra.</p>
              </>)}
            </Sec>

            <Sec n={3} titulo="Acelerador de atingimento" dataV="extrato-degrau" sub="vale o degrau mais alto alcançado, sobre a variável mensal">
              {c.ramp ? <p style={{ margin: '0 10px', fontSize: 13, color: 'var(--muted-foreground)' }}>Em rampagem não há aceleradores.</p>
                : c.tier.aplicado ? (<>
                  <KV k="Degrau atingido" v={`${c.tier.aplicado.min_global}% da meta${Object.values(c.tier.aplicado.min_vertical ?? {}).some(x => x != null) ? ` · ${textoMinimos(c.tier.aplicado.min_vertical)}` : ''}`} />
                  <KV k={`Acelerador = ${fmtBRL(c.variavelMensal)} × ${c.tier.pct}%`} v={`+ ${fmtBRL(c.tier.bonus)}`} cls="b" />
                </>) : (<>
                  <KV k="Degrau atingido" v="nenhum" />
                  {c.tier.barrado && <p style={{ margin: '2px 10px 0', fontSize: 12.5, color: '#b45309' }}>{c.tier.barrado}.</p>}
                  <KV k="Acelerador" v={fmtBRL(0)} cls="b" />
                </>)}
            </Sec>

            {exc.length > 0 && (
              <Sec n={4} titulo={`Vendas adicionadas no cálculo (${exc.length})`} dataV="extrato-excecoes" sub="incluídas à mão neste mês · só valem para este comissionamento; a venda original não foi alterada">
                <div style={{ overflowX: 'auto' }}>
                  <table className="ex-t" style={{ minWidth: 760 }}>
                    <thead><tr><th>HP</th><th>Data da venda</th><th>Vertical</th><th>Produto / lead</th><th>Vendedor original</th><th className="r">Valor</th><th>Situação</th>{onRemoverExcecao && <th />}</tr></thead>
                    <tbody>
                      {exc.map(e => (
                        <tr key={e.id} data-v="excecao-linha">
                          <td style={{ fontWeight: 700 }}>{e.tx}</td><td style={{ whiteSpace: 'nowrap' }}>{e.date ? dataBR(e.date) : '—'}</td>
                          <td>{e.vertical ? <><Dot v={e.vertical} />{verticalLabel(e.vertical)}</> : '—'}</td>
                          <td>{e.produto ?? '—'}{e.lead && <span className="mut" style={{ display: 'block', fontSize: 11.5 }}>{e.lead}</span>}</td>
                          <td>{e.closer_original ?? '—'}</td><td className="r" style={{ fontWeight: 700 }}>{fmtBRL(e.valor)}</td>
                          <td>{e.status === 'ok' ? <span style={{ color: '#16a34a', fontWeight: 700 }}>somada</span> : e.status === 'duplicada' ? <span style={{ color: '#b45309' }}>já entra no mês</span> : <span style={{ color: '#dc2626' }}>não encontrada</span>}</td>
                          {onRemoverExcecao && <td className="r"><button type="button" aria-label={`Remover exceção ${e.tx}`} data-v="excecao-remover" onClick={async () => { setErroExc(null); const m = await onRemoverExcecao(e.id); if (m) setErroExc(m) }} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#dc2626', display: 'inline-flex' }}><Trash2 size={15} /></button></td>}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td colSpan={5}>Total somado por exceção</td><td className="r">{fmtBRL(exc.filter(e => e.status === 'ok').reduce((s, e) => s + e.valor, 0))}</td><td colSpan={onRemoverExcecao ? 2 : 1} /></tr></tfoot>
                  </table>
                </div>
                {erroExc && <p style={{ margin: '4px 10px 0', fontSize: 12.5, color: '#dc2626' }}>{erroExc}</p>}
              </Sec>
            )}

            {ret.length > 0 && (
              <Sec n={exc.length > 0 ? 5 : 4} titulo={`Vendas retiradas do cálculo (${ret.length})`} dataV="extrato-retiradas" sub="retiradas à mão deste closer neste mês · só valem para este comissionamento; a venda continua existindo e nos dashboards">
                <div style={{ overflowX: 'auto' }}>
                  <table className="ex-t" style={{ minWidth: 760 }}>
                    <thead><tr><th>HP</th><th>Data da venda</th><th>Vertical</th><th>Produto / lead</th><th>Motivo</th><th className="r">Valor retirado</th><th>Situação</th>{onRemoverExcecao && <th />}</tr></thead>
                    <tbody>
                      {ret.map(e => (
                        <tr key={e.id} data-v="retirada-linha">
                          <td style={{ fontWeight: 700 }}>{e.tx}</td><td style={{ whiteSpace: 'nowrap' }}>{e.date ? dataBR(e.date) : '—'}</td>
                          <td>{e.vertical ? <><Dot v={e.vertical} />{rotuloComp(e.vertical)}</> : '—'}</td>
                          <td>{e.produto ?? '—'}{e.lead && <span className="mut" style={{ display: 'block', fontSize: 11.5 }}>{e.lead}</span>}</td>
                          <td>{e.motivo ?? '—'}</td><td className="r" style={{ fontWeight: 700 }}>{e.status === 'ok' ? `− ${fmtBRL(e.valor)}` : '—'}</td>
                          <td>{e.status === 'ok' ? <span style={{ color: '#dc2626', fontWeight: 700 }}>retirada</span> : <span style={{ color: '#b45309' }}>não conta neste mês</span>}</td>
                          {onRemoverExcecao && <td className="r"><button type="button" aria-label={`Desfazer retirada ${e.tx}`} data-v="retirada-remover" onClick={async () => { setErroExc(null); const m = await onRemoverExcecao(e.id); if (m) setErroExc(m) }} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#dc2626', display: 'inline-flex' }}><Trash2 size={15} /></button></td>}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td colSpan={5}>Total retirado por exceção</td><td className="r">{fmtBRL(ret.filter(e => e.status === 'ok').reduce((s, e) => s + e.valor, 0))}</td><td colSpan={onRemoverExcecao ? 2 : 1} /></tr></tfoot>
                  </table>
                </div>
                {erroExc && exc.length === 0 && <p style={{ margin: '4px 10px 0', fontSize: 12.5, color: '#dc2626' }}>{erroExc}</p>}
              </Sec>
            )}

            <Sec n={nSecVendas} titulo={`Vendas do mês (${c.linhas.length})`} dataV="extrato-vendas" sub="pela data da venda, sem reembolsos · linhas amarelas: fim de semana ou feriado">
              <div style={{ overflow: 'auto', maxHeight: 420 }}>
                <table className="ex-t" style={{ minWidth: 820 }}>
                  <thead><tr><th>Data</th><th>Vertical</th><th>Produto / lead</th><th>Papel</th><th className="r">Valor</th><th className="r">Parte da variável</th><th className="r">Acel. fds</th></tr></thead>
                  <tbody>
                    {c.linhas.length === 0 && <tr><td colSpan={7}>Nenhuma venda no mês.</td></tr>}
                    {c.linhas.map((l, i) => (
                      <tr key={`${l.id}-${i}`} data-v="extrato-linha" className={l.naoUtil ? 'nu' : undefined} style={{ opacity: l.entra ? 1 : 0.5, textDecoration: l.retirada ? 'line-through' : undefined }}>
                        <td style={{ whiteSpace: 'nowrap' }}>{dataBR(l.date).slice(0, 5)}<span className="mut" style={{ display: 'block', fontSize: 11.5 }}>{l.diaSemana}{l.motivoNaoUtil === 'feriado' ? ' · feriado' : ''}</span>{l.retirada && <span data-v="linha-retirada" style={{ display: 'inline-block', marginTop: 3, padding: '1px 7px', borderRadius: 99, fontSize: 10.5, fontWeight: 800, background: 'color-mix(in srgb,#dc2626 14%,transparent)', color: '#dc2626', textDecoration: 'none' }}>retirada</span>}{l.excecao && <span data-v="linha-excecao" style={{ display: 'inline-block', marginTop: 3, padding: '1px 7px', borderRadius: 99, fontSize: 10.5, fontWeight: 800, background: 'color-mix(in srgb,#6366f1 15%,transparent)', color: '#6366f1' }}>exceção</span>}</td>
                        <td><Dot v={l.vertical} />{rotuloComp(l.vertical)}{!l.entra && !l.retirada && <em style={{ display: 'block', fontSize: 11, fontStyle: 'normal', color: '#b45309' }}>fora do cálculo deste time — não entra</em>}{l.retirada && <em style={{ display: 'block', fontSize: 11, fontStyle: 'normal', color: '#dc2626' }}>retirada do cálculo por exceção</em>}</td>
                        <td>{l.produto ?? '—'}{l.lead && <span className="mut" style={{ display: 'block', fontSize: 11.5 }}>{l.lead}{l.tx ? ` · ${l.tx}` : ''}</span>}</td>
                        <td>{l.papel === 'co' ? 'co-closer' : 'principal'}</td>
                        <td className="r" style={{ fontWeight: 700 }}>{fmtBRL(l.value)}</td>
                        <td className="r">{l.contrib == null ? '—' : brl4(l.contrib)}</td>
                        <td className="r">{l.aceleradorFds == null ? '—' : brl4(l.aceleradorFds)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td colSpan={4}>Total que entra na conta ({entram.length})</td><td className="r">{fmtBRL(c.fatTotal)}</td><td className="r">{c.ramp ? '—' : brl4(somaContrib)}</td><td className="r">{c.ramp ? '—' : brl4(c.fds.acelerador)}</td></tr></tfoot>
                </table>
              </div>
              {fora.length > 0 && <p style={{ margin: '4px 10px 0', fontSize: 12, color: '#b45309' }}>{fora.length} venda{fora.length === 1 ? '' : 's'} ({fmtBRL(c.foraDasVerticais)}) de outras verticais aparece{fora.length === 1 ? '' : 'm'} esmaecida{fora.length === 1 ? '' : 's'} e não entra{fora.length === 1 ? '' : 'm'} no cálculo.</p>}
              <p style={{ margin: '2px 10px 0', fontSize: 11.5, color: 'var(--muted-foreground)' }}>“Parte da variável” usa 4 casas: a soma das linhas bate com a variável mensal a menos de centavos de arredondamento (a conta oficial é a do passo 1).</p>
            </Sec>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
