// Campo "maquininha" da requisição de venda. Rodar: node tests/unit/rodar.mjs
import assert from 'node:assert/strict'
import { normalizeMaquininha } from '../../lib/telao/maquininha'
let n = 0; const t = (nome: string, f: () => void) => { f(); n++; console.log('ok  ' + nome) }
t('sim / true / 1 / s (qualquer caixa, com espaços) = maquininha', () => { for (const v of ['sim', 'Sim ', 'SIM', ' s ', 'true', 'yes', true, 1]) assert.equal(normalizeMaquininha(v), true, String(v)) })
t('nao / não / false / 0 / n = Hotmart', () => { for (const v of ['nao', 'não', 'NÃO', 'n', 'false', 'no', false, 0]) assert.equal(normalizeMaquininha(v), false, String(v)) })
t('ausente ou estranho = não marcado (null), nunca erro', () => { for (const v of [undefined, null, '', '   ', 'talvez', 2, -1, {}, [], 'HP123456']) assert.equal(normalizeMaquininha(v), null, JSON.stringify(v)) })
console.log(`\n${n} testes ok`)
