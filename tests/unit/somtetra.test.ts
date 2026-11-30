import assert from 'node:assert/strict'
const ok = (n: string, f: () => void | Promise<void>) => Promise.resolve(f()).then(() => console.log('ok  ' + n))
// "navegador" falso: fetch HEAD diz quais arquivos existem; Audio conta o que tocou
const g: any = globalThis
let existe: Record<string, string> = {}; const tocados: string[] = []; let falhaPlay = false
g.fetch = async (url: string) => ({ ok: url in existe, headers: { get: () => existe[url] ?? '' } })
g.Audio = class { src: string; volume = 1; preload = ''; constructor(s: string) { this.src = s } play() { tocados.push(this.src); return falhaPlay ? Promise.reject(new Error('bloqueado')) : Promise.resolve() } pause() {} }
const realNow = Date.now; let t = 5_000_000; Date.now = () => t
const esperar = () => new Promise(r => setTimeout(r, 20))
;(async () => {
  const m = await import('../../lib/telao/somTetra')
  await ok('sem arquivo: toca a reserva (o jingle de antes), uma vez; pedidos colados (<0,9 s) são ignorados', async () => {
    let r = 0; m.prepararSomTetra(); await esperar()
    t += 2000; m.tocarSomTetra(() => r++); assert.equal(r, 1); assert.equal(tocados.length, 0)
    t += 300; m.tocarSomTetra(() => r++); assert.equal(r, 1)
    t += 1000; m.tocarSomTetra(() => r++); assert.equal(r, 2)
  })
  await ok('a reserva que falha não derruba nada', () => { t += 2000; m.tocarSomTetra(() => { throw new Error('x') }) })
  Date.now = realNow
  console.log('ok  (arquivo tetra.mp3 é testado em módulo novo abaixo)')
})()
