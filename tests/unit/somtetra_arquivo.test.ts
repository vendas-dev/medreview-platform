import assert from 'node:assert/strict'
const g: any = globalThis
const tocados: string[] = []; let falhaPlay = false
g.fetch = async (url: string) => ({ ok: url === '/sons/tetra.mp3', headers: { get: () => 'audio/mpeg' } })
g.Audio = class { src: string; volume = 1; preload = ''; constructor(s: string) { this.src = s } play() { tocados.push(this.src); return falhaPlay ? Promise.reject(new Error('bloqueado')) : Promise.resolve() } pause() {} }
let t = 9_000_000; Date.now = () => t
;(async () => {
  const m = await import('../../lib/telao/somTetra')
  m.prepararSomTetra(); await new Promise(r => setTimeout(r, 20))
  let r = 0
  t += 2000; m.tocarSomTetra(() => r++)
  assert.equal(r, 0); assert.deepEqual(tocados.filter(x => x === '/sons/tetra.mp3').length >= 1, true); console.log('ok  com public/sons/tetra.mp3: toca o arquivo e NÃO a reserva')
  t += 300; const n = tocados.length; m.tocarSomTetra(() => r++); assert.equal(tocados.length, n); console.log('ok  pedido colado (<0,9 s) não empilha outro som')
  falhaPlay = true; t += 2000; m.tocarSomTetra(() => r++); await new Promise(x => setTimeout(x, 20)); assert.equal(r, 1); console.log('ok  se o navegador bloquear o arquivo, cai na reserva')
  process.exit(0)
})().catch(e => { console.error(e); process.exit(1) })
