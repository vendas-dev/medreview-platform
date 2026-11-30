// Som "TETRA" das METAS BATIDAS (meta do dia, meta do mês e metas de cada vertical — Telão e Telão Completo).
// Toca o arquivo public/sons/tetra.mp3 (ou .wav/.ogg). Se o arquivo ainda não existir, usa o jingle de antes (função `reserva`), então nada deixa de tocar.
// Mesmo esquema do som de gol (lib/telao/somGol.ts): descobre o arquivo uma vez, pré-carrega e nunca empilha dois sons.

let arquivo: string | null | undefined   // undefined = ainda não verificou; null = não existe
let ultimo = 0
let atual: HTMLAudioElement | null = null
export const MAX_TETRA_S = 8   // trava de segurança: um arquivo muito longo é cortado aqui

/** Chame uma vez quando o som for ligado: descobre se há public/sons/tetra.* e já deixa pré-carregado. */
export function prepararSomTetra() {
  if (arquivo !== undefined || typeof fetch === 'undefined') return
  arquivo = null
  ;(async () => {
    for (const ext of ['mp3', 'wav', 'ogg']) {
      try {
        const r = await fetch(`/sons/tetra.${ext}`, { method: 'HEAD', cache: 'no-store' })
        if (r.ok && (r.headers.get('content-type') ?? '').toLowerCase().includes('audio')) { arquivo = `/sons/tetra.${ext}`; const pre = new Audio(arquivo); pre.preload = 'auto'; return }
      } catch {}
    }
  })()
}

/** Toca o "tetra" (arquivo, se houver; senão chama `reserva`, o jingle antigo). Pedidos colados (<0,9 s) são ignorados. */
export function tocarSomTetra(reserva: () => void, volume = 1) {
  const agora = Date.now()
  if (agora - ultimo < 900) return
  ultimo = agora
  if (arquivo) {
    try {
      if (atual) { atual.pause(); atual = null }
      const a = new Audio(arquivo); a.volume = Math.max(0, Math.min(1, volume)); atual = a
      void a.play().catch(() => { if (atual === a) atual = null; try { reserva() } catch {} })
      setTimeout(() => { if (atual === a) { a.pause(); atual = null } }, MAX_TETRA_S * 1000)
      return
    } catch {}
  }
  try { reserva() } catch {}
}
