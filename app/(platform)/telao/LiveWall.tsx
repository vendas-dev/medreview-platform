'use client'
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Maximize2, Settings, RefreshCw, SlidersHorizontal, X, Volume2, VolumeX, TrendingUp, Award, Target, Zap, Rocket, Expand, Shrink } from 'lucide-react'
import Link from 'next/link'
import { prepararSomGol, tocarSomGol } from '@/lib/telao/somGol'
import { prepararSomTetra, tocarSomTetra } from '@/lib/telao/somTetra'
import { useLiveData, LiveDataProvider } from '@/hooks/useLiveData'
import { createClient as createBrowserClient } from '@/lib/supabase/client'
import { VERTICALS, VERTICAL_LIST, GOLD, VerticalId, FilterState, EMPTY_FILTER, Closer, TelaoEvent, CloserStats } from '@/lib/telao/types'
import { computeCloserStats, fmtBRL, todayKey, monthKey, monthStart, initials, timeAgo, eventMoneyLeftOnTable } from '@/lib/telao/format'
import { todayInSaoPaulo, dayBoundsSaoPaulo, addDaysToDateStr, hourInSaoPaulo, weekdayInSaoPaulo, dateInSaoPaulo } from '@/lib/timezone'
import { DailyRevenueChart, useMonthSales } from './DailyRevenueChart'
import { matchesCloserFilter } from '@/lib/telao/dailySeries'
import { FitColumn, useFitRoot } from './FitColumn'

// ── Persistência de celebrações já vistas ────────────────────────
// Sem isso, o Set fica só na memória do componente — toda vez que a página
// é recarregada (sair e voltar do telão), ele reseta e a celebração de meta
// já batida dispara de novo. Guardando em localStorage, sobrevive a
// navegação/recarregamento (nesse mesmo navegador).
const CELEBRATED_GOALS_KEY = 'telao_celebrated_goals'
function loadCelebratedGoals(): Set<string> {
  try {
    const raw = localStorage.getItem(CELEBRATED_GOALS_KEY)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch { return new Set() }
}
function persistCelebratedGoal(key: string, set: Set<string>) {
  set.add(key)
  try { localStorage.setItem(CELEBRATED_GOALS_KEY, JSON.stringify([...set])) } catch {}
}

// ── Áudio ────────────────────────────────────────────────────
let _ctx: AudioContext | null = null, _ready = false
function initAudio() { prepararSomGol(); prepararSomTetra(); if (_ctx) { _ready = true; return }; _ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); _ready = true }
function tone(f: number, d: number, type: OscillatorType = 'sine', g = .25) {
  if (!_ctx || !_ready) return
  try { const o = _ctx.createOscillator(), gn = _ctx.createGain(); o.connect(gn); gn.connect(_ctx.destination); o.type = type; o.frequency.setValueAtTime(f, _ctx.currentTime); gn.gain.setValueAtTime(g, _ctx.currentTime); gn.gain.exponentialRampToValueAtTime(.001, _ctx.currentTime + d); o.start(); o.stop(_ctx.currentTime + d) } catch {}
}
const playSale = () => { if (_ctx && _ready) tocarSomGol(_ctx) }   // venda = som de GOL (lib/telao/somGol.ts; arquivo opcional em public/sons/gol.mp3)
const playCert = () => [523,523,784,659,784,1047].forEach((f,i) => setTimeout(() => tone(f,.22,'triangle',.28), i*85))
const playMeta = () => { if (_ctx && _ready) tocarSomTetra(playCert) }   // meta do dia / do mês / de vertical batida = som TETRA (lib/telao/somTetra.ts; arquivo public/sons/tetra.mp3; sem ele, o jingle de antes)

// ── Confete ───────────────────────────────────────────────────
// Formatadores criados UMA vez. `hourInSaoPaulo`/`dateInSaoPaulo` criam um Intl.DateTimeFormat a CADA chamada: com um período grande
// (milhares de vendas × 24 horas) isso congelava a tela por vários segundos. Mesmo resultado, muito mais rápido.
const SP_HOUR_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hourCycle: 'h23', hour: '2-digit' })
const SP_DAY_FMT  = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
const spHourOf = (iso: string) => Number(SP_HOUR_FMT.format(new Date(iso)))
const spDayOf  = (iso: string) => SP_DAY_FMT.format(new Date(iso))

function Confete({ color }: { color: string }) {
  const ps = useMemo(() => Array.from({length:80},(_,i) => ({ x:Math.random()*100, y:-5-Math.random()*15, s:Math.random()*10+4, delay:Math.random()*1.5, dur:2.5+Math.random()*2, dx:(Math.random()-.5)*25, c:[color,'#c4b5fd',GOLD,'#fff','#a855f7'][i%5] })),[color])
  return (
    <div style={{position:'fixed',inset:0,pointerEvents:'none',overflow:'hidden',zIndex:999}}>
      {ps.map((p,i) => <motion.div key={i} initial={{x:`${p.x}vw`,y:`${p.y}vh`,rotate:0,opacity:1}} animate={{x:`${p.x+p.dx}vw`,y:'110vh',rotate:720,opacity:0}} transition={{duration:p.dur,delay:p.delay,ease:'linear'}} style={{position:'absolute',width:p.s,height:p.s,background:p.c,borderRadius:p.s<6?2:'50%'}}/>)}
    </div>
  )
}

// ── Avatar ─── CORRIGIDO: usa avatar_url quando disponível ────
function Avatar({ closer, name, size=40, rank }: { closer:Closer|null; name:string; size?:number; rank?:number }) {
  const col   = closer?.color ?? '#7c3aed'
  const halos = ['#FFD700','#C0C0C0','#CD7F32']
  const halo  = rank !== undefined && rank < 3
  const ini   = initials(name) || '?'

  return (
    <div style={{position:'relative',flexShrink:0}}>
      {closer?.avatar_url ? (
        <div style={{
          width:size, height:size, borderRadius:'50%', overflow:'hidden', flexShrink:0,
          border: halo ? `2px solid ${halos[rank!]}` : `1.5px solid ${col}44`,
          boxShadow: halo ? `0 0 ${size*.8}px ${halos[rank!]}44` : `0 0 ${size*.4}px ${col}33`,
        }}>
          <img
            src={closer.avatar_url}
            alt={name}
            style={{width:'100%', height:'100%', objectFit:'cover'}}
            onError={(e:any) => {
              e.currentTarget.style.display = 'none'
              const p = e.currentTarget.parentElement!
              p.style.background = `linear-gradient(135deg,${col},${col}88)`
              p.style.display = 'flex'
              p.style.alignItems = 'center'
              p.style.justifyContent = 'center'
              p.style.fontSize = `${size*.38}px`
              p.style.fontWeight = '900'
              p.style.color = '#fff'
              p.textContent = ini
            }}
          />
        </div>
      ) : (
        <div style={{
          width:size, height:size, borderRadius:'50%',
          background:`linear-gradient(135deg,${col},${col}88)`,
          display:'flex', alignItems:'center', justifyContent:'center',
          fontSize:size*.38, fontWeight:900, color:'#fff',
          fontFamily:"'Space Grotesk',sans-serif",
          border: halo ? `2px solid ${halos[rank!]}` : `1.5px solid ${col}44`,
          boxShadow: halo ? `0 0 ${size*.8}px ${halos[rank!]}44` : `0 0 ${size*.4}px ${col}33`,
        }}>
          {ini}
        </div>
      )}
      {halo && <span style={{position:'absolute',top:-4,right:-4,fontSize:Math.max(10,size*.3)}}>{['🥇','🥈','🥉'][rank!]}</span>}
    </div>
  )
}

// ── Helpers de lookup por hubspot_id ──────────────────────────
// A maioria dos eventos tem closer_id=null e só tem closer_hubspot_id.
// Essas funções garantem que sempre achamos o closer certo.
function findCloser(
  closerId: string | null,
  hubspotId: string | null,
  byId: Record<string, Closer>,
  byHubId: Record<string, Closer>
): Closer | null {
  if (closerId && byId[closerId]) return byId[closerId]
  if (hubspotId && byHubId[hubspotId]) return byHubId[hubspotId]
  return null
}

// ── Relógio ───────────────────────────────────────────────────
// ── CountUp ─── conta do valor antigo até o novo, em vez de só "pular" ──
function CountUp({ value, format, duration=700 }: { value:number; format:(v:number)=>string; duration?:number }) {
  const [display, setDisplay] = useState(value)
  const prevRef = useRef(value)
  useEffect(() => {
    const from = prevRef.current, to = value
    if (from === to) return
    prevRef.current = to
    const start = performance.now()
    let raf: number
    const step = (now:number) => {
      const t = Math.min((now-start)/duration, 1)
      const eased = 1 - Math.pow(1-t, 3)
      setDisplay(from + (to-from)*eased)
      if (t<1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return <>{format(display)}</>
}

// ── Clock ──────────────────────────────────────────────────────
function Clock({ isDark=true }: { isDark?:boolean }) {
  const [t,setT]=useState(''); const [d,setD]=useState('')
  useEffect(()=>{ const tick=()=>{ const n=new Date(); setT(n.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})); setD(n.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})) }; tick(); const id=setInterval(tick,1000); return ()=>clearInterval(id) },[])
  return <div suppressHydrationWarning style={{textAlign:'right'}}><p style={{fontSize:15,fontWeight:900,color:isDark?'#e9d5ff':'#4c1d95',margin:0,fontVariantNumeric:'tabular-nums',fontFamily:"'JetBrains Mono',monospace",letterSpacing:'.06em'}}>{t}</p><p style={{fontSize:7,color:isDark?'#a78bfa':'#7c3aed',margin:0,textTransform:'capitalize',fontFamily:"'Space Grotesk',sans-serif"}}>{d}</p></div>
}

// ── Hero ─────────────────────────────────────────────────────
function TrendBadge({ label, pct, isDark=true }: { label:string; pct:number|null; isDark?:boolean }) {
  if (pct === null) return null
  const up = pct >= 0
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:4, fontSize:10, fontWeight:800, color: up?'#16a34a':'#dc2626', fontFamily:"'JetBrains Mono',monospace" }}>
      {up?'▲':'▼'} {Math.abs(pct).toFixed(0)}% <span style={{ color:isDark?'rgba(196,181,253,.75)':'rgba(91,33,182,.8)', fontWeight:700 }}>{label}</span>
    </span>
  )
}

// ── Termômetro de ritmo — 🟢 acima / 🟡 no ritmo / 🔴 abaixo ────
function PaceThermometer({ status, isDark=true }: { status:'acima'|'no-ritmo'|'abaixo'|null; isDark?:boolean }) {
  if (!status) return null
  const cfg = {
    'acima':    { emoji:'🟢', label:'ACIMA DO RITMO', color:'#22c55e', bg:'rgba(34,197,94,.12)',  border:'rgba(34,197,94,.35)' },
    'no-ritmo': { emoji:'🟡', label:'NO RITMO',        color:'#eab308', bg:'rgba(234,179,8,.12)',  border:'rgba(234,179,8,.35)' },
    'abaixo':   { emoji:'🔴', label:'ABAIXO DO RITMO', color:'#ef4444', bg:'rgba(239,68,68,.12)',  border:'rgba(239,68,68,.35)' },
  }[status]
  return (
    <div style={{display:'inline-flex',alignItems:'center',gap:8,padding:'6px 14px',borderRadius:999,background:cfg.bg,border:`1px solid ${cfg.border}`}}>
      <span style={{fontSize:13}}>{cfg.emoji}</span>
      <span style={{fontSize:11,fontWeight:900,color:cfg.color,letterSpacing:'.1em',fontFamily:"'JetBrains Mono',monospace"}}>{cfg.label}</span>
    </div>
  )
}

// ── ScoreboardHero ─── Placar dominante: substitui HeroMetrics + os dois
// GoalBar (dia/mês) por um único bloco consolidado, hierarquizando o que
// mais importa num telão ao vivo: o número de hoje, se está no ritmo, e
// quanto falta pra meta. A meta do mês vira uma linha discreta no rodapé.
function ScoreboardHero({
  events, accent, vf, isDark=true, trend,
  yesterdayRev, yesterdaySameHourRev,
  showGoals, metaDiaAtual, metaMesAtual, mesAcumulado,
  expectedRevenueNow, horasRestantesHoje, periodLabel=null, periodHours,
}: {
  events:TelaoEvent[]; accent:string; vf:VerticalId|null; isDark?:boolean; trend?:{label:string;value:number}[]
  yesterdayRev?:number; yesterdaySameHourRev?:number
  showGoals:boolean; metaDiaAtual:number; metaMesAtual:number; mesAcumulado:number
  expectedRevenueNow:number|null; horasRestantesHoje:number
  periodLabel?:string|null; periodHours?:number      // filtro de data ativo: rótulo do período e quantas horas ele tem
}) {
  const sales=events.filter(e=>e.event_type==='sale'), certs=events.filter(e=>e.event_type==='ambassador_certified')
  const revenue=sales.reduce((s,e)=>s+(e.value??0),0)
  const vert=vf?VERTICALS[vf]:null

  const novaSalesForTicket = sales.filter(e => (e.sale_type ?? 'nova') === 'nova')
  const novaRevForTicket = novaSalesForTicket.reduce((s,e)=>s+(e.value??0),0)
  const avgTicket = novaSalesForTicket.length>0 ? novaRevForTicket/novaSalesForTicket.length : 0
  const hoursElapsed = periodLabel ? Math.max(periodHours ?? 24, 1) : Math.max(hourInSaoPaulo(new Date()) + (new Date().getMinutes()/60), 1)
  const salesPerHour = sales.length/hoursElapsed

  const pctVsSameHour = (yesterdaySameHourRev && yesterdaySameHourRev>0) ? ((revenue-yesterdaySameHourRev)/yesterdaySameHourRev)*100 : null
  const pctVsYesterday = (yesterdayRev && yesterdayRev>0) ? ((revenue-yesterdayRev)/yesterdayRev)*100 : null

  const pctDia = metaDiaAtual>0 ? Math.min((revenue/metaDiaAtual)*100,100) : 0
  const doneDia = metaDiaAtual>0 && revenue>=metaDiaAtual
  const faltamDia = Math.max(metaDiaAtual-revenue,0)
  const pctMes = metaMesAtual>0 ? Math.min((mesAcumulado/metaMesAtual)*100,100) : 0

  let status: 'acima'|'no-ritmo'|'abaixo'|null = null
  let ritmoNecessarioPorHora: number|null = null
  if (expectedRevenueNow!==null && expectedRevenueNow>0) {
    const razao = revenue/expectedRevenueNow
    status = razao>=1.05 ? 'acima' : razao>=0.95 ? 'no-ritmo' : 'abaixo'
    if (status==='abaixo' && faltamDia>0) ritmoNecessarioPorHora = faltamDia/horasRestantesHoje
  }

  const labelMuted = isDark ? '#a78bfa' : '#6d28d9'
  const heroText   = isDark ? '#e9d5ff' : '#3b0764'

  return (
    <div data-hero data-hero-total={revenue} data-hero-count={sales.length} data-hero-label={periodLabel ?? 'hoje'} style={{background:isDark?'linear-gradient(135deg,rgba(88,28,135,.35),rgba(59,7,100,.25),rgba(15,3,25,.4))':'linear-gradient(135deg,rgba(196,181,253,.55),rgba(233,213,255,.65),rgba(255,255,255,.5))',border:isDark?'1px solid rgba(168,85,247,.25)':'1px solid rgba(139,92,246,.35)',borderRadius:24,padding:'18px 24px',position:'relative',overflow:'hidden',backdropFilter:'blur(20px)',boxShadow:isDark?'0 0 60px rgba(88,28,135,.2),inset 0 1px 0 rgba(255,255,255,.06)':'0 8px 32px rgba(139,92,246,.18),inset 0 1px 0 rgba(255,255,255,.5)'}}>
      <div style={{position:'absolute',top:-60,right:-60,width:240,height:240,borderRadius:'50%',background:`radial-gradient(${accent}${isDark?'22':'33'},transparent 70%)`,pointerEvents:'none'}}/>
      {vert&&<motion.img src={vert.mascot} alt={vert.label} initial={{opacity:0,scale:.8,x:20}} animate={{opacity:.16,scale:1,x:0}} transition={{type:'spring',stiffness:220,damping:18}} style={{position:'absolute',right:16,bottom:0,height:110,objectFit:'contain',filter:'grayscale(.3)',pointerEvents:'none',zIndex:0}}/>}

      {/* Layout em duas colunas de verdade — esquerda com largura travada
          (pra tudo alinhar direitinho: número, chips e barra de meta com o
          mesmo limite), direita com o gráfico centralizado verticalmente e
          o termômetro fixo no topo. Empilha em telas estreitas via .sd-hero-row. */}
      <div className="sd-hero-row" style={{position:'relative',zIndex:1,display:'flex',gap:24,alignItems:'stretch',justifyContent:'space-between'}}>
        <div style={{flex:'0 1 620px',minWidth:0,maxWidth:620}}>
          <p style={{fontSize:10,fontWeight:800,color:isDark?'#c084fc':'#7c3aed',textTransform:'uppercase',letterSpacing:'.14em',margin:'0 0 2px',fontFamily:"'JetBrains Mono',monospace"}}>{`${vert?vert.label:'Geral'} · ${periodLabel ?? 'Hoje'}`}</p>
          <p style={{fontSize:42,fontWeight:900,color:accent,margin:'4px 0 14px',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.03em',lineHeight:1}}><CountUp value={revenue} format={fmtBRL}/></p>

          {/* Chips de KPI — fundo neutro (quase igual ao card principal),
              só o ícone e o número ganham cor — o R$ de cima continua sendo
              o que mais chama atenção. */}
          <div data-hero-kpis style={{display:'flex',gap:10,flexWrap:'wrap',marginBottom:14}}>
            {[
              { label:'Vendas',    value:<CountUp value={sales.length} format={v=>Math.round(v).toString()}/>, color:accent, Icon:TrendingUp },
              { label:'Ticket',    value:fmtBRL(avgTicket), color:accent, Icon:Target },
              { label:'Vendas/h',  value:salesPerHour.toFixed(1), color:accent, Icon:Zap },
              ...(certs.length>0 ? [{ label:'Embaixadores', value:certs.length as any, color:GOLD, Icon:Award }] : []),
            ].map((kpi,i) => (
              <div key={i} data-hero-kpi style={{display:'flex',alignItems:'center',gap:9,padding:'8px 14px 8px 10px',borderRadius:14,background:isDark?'rgba(255,255,255,.035)':'rgba(255,255,255,.5)'}}>
                <div style={{width:26,height:26,borderRadius:9,background:`${kpi.color}22`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <kpi.Icon size={13} style={{color:kpi.color}}/>
                </div>
                <div style={{display:'flex',flexDirection:'column',lineHeight:1.1}}>
                  <span style={{fontSize:17,fontWeight:900,color:kpi.color,fontFamily:"'Space Grotesk',sans-serif",fontVariantNumeric:'tabular-nums'}}>{kpi.value}</span>
                  <span style={{fontSize:9,fontWeight:700,color:heroText,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.04em',opacity:.7}}>{kpi.label}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Comparação principal — só uma domina, a outra fica discreta */}
          {!periodLabel && <div data-hero-compare style={{display:'flex',alignItems:'baseline',gap:16,flexWrap:'wrap',marginBottom:14}}>
            <TrendBadge label="vs mesma hora ontem" pct={pctVsSameHour} isDark={isDark}/>
            <span style={{fontSize:9,opacity:.55}}><TrendBadge label="vs ontem" pct={pctVsYesterday} isDark={isDark}/></span>
          </div>}

          {showGoals && metaDiaAtual>0 && (
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:6}}>
                <p style={{fontSize:11,fontWeight:800,color:labelMuted,textTransform:'uppercase',letterSpacing:'.1em',margin:0,fontFamily:"'JetBrains Mono',monospace"}}>{periodLabel ? 'Meta do dia' : 'Meta de hoje'}</p>
                <p style={{fontSize:13,fontWeight:800,margin:0,fontFamily:"'JetBrains Mono',monospace"}}><span style={{color:accent}}>{fmtBRL(revenue)}</span><span style={{color:labelMuted,fontWeight:600}}> / {fmtBRL(metaDiaAtual)}</span></p>
              </div>
              <div style={{height:14,background:isDark?'rgba(168,85,247,.12)':'rgba(139,92,246,.18)',borderRadius:999,overflow:'hidden',marginBottom:7}}>
                <motion.div initial={{width:0}} animate={{width:`${pctDia}%`}} transition={{duration:.9,ease:'easeOut'}} style={{height:'100%',borderRadius:999,background:doneDia?'linear-gradient(90deg,#22c55e,#16a34a)':`linear-gradient(90deg,${accent}77,${accent})`,boxShadow:`0 0 10px ${doneDia?'#22c55e66':accent+'55'}`}}/>
              </div>
              <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                <span style={{fontSize:11,fontWeight:700,color:doneDia?'#16a34a':labelMuted,fontFamily:"'JetBrains Mono',monospace",letterSpacing:'.04em'}}>
                  {doneDia ? '✅ META BATIDA!' : (<>Estamos em <span style={{color:accent,fontWeight:900}}>{pctDia.toFixed(0)}%</span> · Faltam <span style={{color:accent,fontWeight:900}}>{fmtBRL(faltamDia)}</span></>)}
                </span>
                {!doneDia && ritmoNecessarioPorHora!==null && (
                  <span style={{fontSize:11,fontWeight:800,color:'#fca5a5',background:'rgba(239,68,68,.18)',padding:'2px 9px',borderRadius:999,fontFamily:"'JetBrains Mono',monospace"}}>
                    🔥 Ritmo necessário: {fmtBRL(ritmoNecessarioPorHora)}/h
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {trend && (
          <div className="sd-hero-trend" style={{flexShrink:0,width:vert?200:290,display:'flex',flexDirection:'column'}}>
            {showGoals && !periodLabel && <div style={{display:'flex',justifyContent:'flex-end',marginBottom:4}}><PaceThermometer status={status} isDark={isDark}/></div>}
            <div data-hero-spark style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',minHeight:110}}>
              <Sparkline data={trend} accent={accent} compact={!!vert} isDark={isDark}/>
            </div>
            {showGoals && !periodLabel && metaMesAtual>0 && (
              <p style={{fontSize:10,color:labelMuted,margin:'6px 0 0',textAlign:'right',fontFamily:"'JetBrains Mono',monospace",fontWeight:700,letterSpacing:'.04em'}}>
                MÊS · <span style={{color:accent,fontWeight:900}}>{fmtBRL(mesAcumulado)}</span> / {fmtBRL(metaMesAtual)} · {pctMes.toFixed(0)}%
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}


function HeroMetrics({ events, accent, vf, yesterdayRev, yesterdaySameHourRev, trend, isDark=true }: { events:TelaoEvent[]; accent:string; vf:VerticalId|null; yesterdayRev?:number; yesterdaySameHourRev?:number; trend?:{label:string;value:number}[]; isDark?:boolean }) {
  const sales=events.filter(e=>e.event_type==='sale'), certs=events.filter(e=>e.event_type==='ambassador_certified')
  const revenue=sales.reduce((s,e)=>s+(e.value??0),0)
  const vert=vf?VERTICALS[vf]:null

  // Ticket médio só considera a 1ª parcela de cada venda — parcelas
  // recorrentes 2+ não entram, senão distorce a média pra baixo (mesma regra
  // do /intel e do dashboard). A receita acima continua somando tudo.
  const novaSalesForTicket = sales.filter(e => (e.sale_type ?? 'nova') === 'nova')
  const novaRevForTicket = novaSalesForTicket.reduce((s,e)=>s+(e.value??0),0)
  const avgTicket = novaSalesForTicket.length>0 ? novaRevForTicket/novaSalesForTicket.length : 0
  const hoursElapsed = Math.max(hourInSaoPaulo(new Date()) + (new Date().getMinutes()/60), 1)
  const salesPerHour = sales.length/hoursElapsed

  const pctVsYesterday = (yesterdayRev && yesterdayRev>0) ? ((revenue-yesterdayRev)/yesterdayRev)*100 : null
  const pctVsSameHour  = (yesterdaySameHourRev && yesterdaySameHourRev>0) ? ((revenue-yesterdaySameHourRev)/yesterdaySameHourRev)*100 : null
  const labelMuted = isDark ? '#a78bfa' : '#6d28d9'
  const heroText   = isDark ? '#e9d5ff' : '#3b0764'

  return (
    <div style={{background:isDark?'linear-gradient(135deg,rgba(88,28,135,.35),rgba(59,7,100,.25),rgba(15,3,25,.4))':'linear-gradient(135deg,rgba(196,181,253,.55),rgba(233,213,255,.65),rgba(255,255,255,.5))',border:isDark?'1px solid rgba(168,85,247,.25)':'1px solid rgba(139,92,246,.35)',borderRadius:24,padding:'24px 28px',position:'relative',overflow:'hidden',backdropFilter:'blur(20px)',boxShadow:isDark?'0 0 60px rgba(88,28,135,.2),inset 0 1px 0 rgba(255,255,255,.06)':'0 8px 32px rgba(139,92,246,.18),inset 0 1px 0 rgba(255,255,255,.5)'}}>
      <div style={{position:'absolute',top:-60,right:-60,width:240,height:240,borderRadius:'50%',background:`radial-gradient(${accent}${isDark?'22':'33'},transparent 70%)`,pointerEvents:'none'}}/>
      {vert&&<motion.img src={vert.mascot} alt={vert.label} initial={{opacity:0,scale:.8,x:20}} animate={{opacity:1,scale:1,x:0}} transition={{type:'spring',stiffness:220,damping:18}} style={{position:'absolute',right:16,bottom:0,height:130,objectFit:'contain',filter:`drop-shadow(0 0 20px ${accent}66)`,pointerEvents:'none'}}/>}
      {trend && <Sparkline data={trend} accent={accent} compact={!!vert} isDark={isDark}/>}
      <div style={{position:'relative',zIndex:1}}>
        <p style={{fontSize:10,fontWeight:800,color:isDark?'#c084fc':'#7c3aed',textTransform:'uppercase',letterSpacing:'.12em',margin:'0 0 4px',fontFamily:"'JetBrains Mono',monospace"}}>{vert?`${vert.label} · Hoje`:'Geral · Hoje'}</p>
        <div style={{display:'flex',alignItems:'baseline',gap:14,flexWrap:'wrap',marginBottom:6}}>
          <motion.p key={revenue} initial={{scale:1}} animate={{scale:[1,1.04,1]}} transition={{duration:.4}} style={{fontSize:44,fontWeight:900,color:accent,margin:0,fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.03em',lineHeight:1}}>{fmtBRL(revenue)}</motion.p>
        </div>
        <div style={{display:'flex',gap:14,flexWrap:'wrap',marginBottom:18}}>
          <TrendBadge label="vs ontem" pct={pctVsYesterday} isDark={isDark}/>
          <TrendBadge label="vs mesma hora ontem" pct={pctVsSameHour} isDark={isDark}/>
        </div>
        <div style={{display:'flex',gap:24,flexWrap:'wrap'}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <div style={{width:32,height:32,borderRadius:10,background:isDark?'rgba(168,85,247,.15)':'rgba(124,58,237,.15)',border:isDark?'1px solid rgba(168,85,247,.2)':'1px solid rgba(124,58,237,.3)',display:'flex',alignItems:'center',justifyContent:'center'}}><TrendingUp size={15} style={{color:isDark?'#a855f7':'#7c3aed'}}/></div>
            <div><p style={{fontSize:20,fontWeight:900,color:heroText,margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>{sales.length}</p><p style={{fontSize:9,color:labelMuted,margin:0,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>Vendas</p></div>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <div style={{width:32,height:32,borderRadius:10,background:'rgba(245,158,11,.15)',border:'1px solid rgba(245,158,11,.3)',display:'flex',alignItems:'center',justifyContent:'center'}}><Award size={15} style={{color:GOLD}}/></div>
            <div><p style={{fontSize:20,fontWeight:900,color:GOLD,margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>{certs.length}</p><p style={{fontSize:9,color:labelMuted,margin:0,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>Embaixadores</p></div>
          </div>
          {sales.length>0 && (
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <div style={{width:32,height:32,borderRadius:10,background:'rgba(34,197,94,.15)',border:'1px solid rgba(34,197,94,.3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:14}}>🎯</div>
              <div><p style={{fontSize:20,fontWeight:900,color:isDark?'#4ade80':'#16a34a',margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>{fmtBRL(avgTicket)}</p><p style={{fontSize:9,color:labelMuted,margin:0,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>Ticket médio</p></div>
            </div>
          )}
          {sales.length>0 && (
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <div style={{width:32,height:32,borderRadius:10,background:'rgba(59,130,246,.15)',border:'1px solid rgba(59,130,246,.3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:14}}>⚡</div>
              <div><p style={{fontSize:20,fontWeight:900,color:isDark?'#60a5fa':'#2563eb',margin:0,fontFamily:"'Space Grotesk',sans-serif"}}>{salesPerHour.toFixed(1)}</p><p style={{fontSize:9,color:labelMuted,margin:0,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>Vendas/h</p></div>
          </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── Sparkline ─── linha suave, sem rigidez, valores nas pontas ──
function smoothPath(pts: {x:number;y:number}[]): string {
  if (pts.length < 2) return ''
  let d = `M ${pts[0].x},${pts[0].y}`
  for (let i=0; i<pts.length-1; i++) {
    const p0 = pts[i-1] ?? pts[i]
    const p1 = pts[i]
    const p2 = pts[i+1]
    const p3 = pts[i+2] ?? p2
    const c1x = p1.x + (p2.x-p0.x)/6, c1y = p1.y + (p2.y-p0.y)/6
    const c2x = p2.x - (p3.x-p1.x)/6, c2y = p2.y - (p3.y-p1.y)/6
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`
  }
  return d
}

function CompactBars({ data, accent, isDark=true }: { data:{label:string;value:number}[]; accent:string; isDark?:boolean }) {
  if (data.length < 2 || !data.some(d=>d.value>0)) return null
  const max = Math.max(...data.map(d=>d.value), 1)
  const H = 90
  const fmtShort = (v:number) => v>=1000?`${(v/1000).toFixed(1)}k`:v.toFixed(0)
  const labelC = isDark ? 'rgba(168,85,247,.45)' : 'rgba(109,40,217,.55)'
  const valueC = isDark ? 'rgba(233,213,255,.5)' : 'rgba(91,33,182,.55)'
  return (
    <div style={{ position:'relative', width:'100%', maxWidth:210, pointerEvents:'none' }}>
      <p style={{ margin:'0 0 11px', fontSize:9, fontWeight:800, color:labelC, textTransform:'uppercase', letterSpacing:'.1em', fontFamily:"'JetBrains Mono',monospace", textAlign:'center' }}>Últimos dias</p>
      <div style={{ display:'flex', alignItems:'flex-end', gap:7, height:H }}>
        {data.map((d,i)=>{
          const isLast = i===data.length-1
          const h = Math.max((d.value/max)*H, d.value>0?7:2)
          return (
            <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:5, height:'100%', justifyContent:'flex-end' }}>
              <span style={{ fontSize:8.5, fontWeight:isLast?900:700, color:isLast?accent:valueC, fontFamily:"'JetBrains Mono',monospace", whiteSpace:'nowrap' }}>
                {d.value>0?fmtShort(d.value):''}
              </span>
              <motion.div initial={{height:0}} animate={{height:h}} transition={{duration:.5,delay:i*.05,ease:'easeOut'}}
                style={{ width:'100%', borderRadius:'4px 4px 0 0', background:isLast?accent:`${accent}55`, boxShadow:isLast?`0 0 8px ${accent}66`:'none' }}/>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Sparkline({ data, accent, compact=false, isDark=true }: { data:{label:string;value:number}[]; accent:string; compact?:boolean; isDark?:boolean }) {
  if (compact) return <CompactBars data={data} accent={accent} isDark={isDark}/>
  if (data.length < 2 || !data.some(d=>d.value>0)) return null
  const W=380, H=130, padX=10, padY=24
  const max = Math.max(...data.map(d=>d.value), 1)
  const min = Math.min(...data.map(d=>d.value), 0)
  const range = Math.max(max-min, 1)
  const step = (W-padX*2)/(data.length-1)
  const pts = data.map((d,i)=>({ x: padX+i*step, y: padY + (H-padY-12) * (1-(d.value-min)/range) }))
  const linePath = smoothPath(pts)
  const areaPath = `${linePath} L ${pts[pts.length-1].x},${H} L ${pts[0].x},${H} Z`
  const gid = 'sparkgrad'
  const titleC = isDark ? 'rgba(168,85,247,.45)' : 'rgba(109,40,217,.55)'
  const valueC = isDark ? 'rgba(233,213,255,.55)' : 'rgba(91,33,182,.6)'
  const dayC   = isDark ? 'rgba(168,85,247,.4)'  : 'rgba(109,40,217,.45)'
  const dotFill = isDark ? '#fff' : '#f5f3ff'
  return (
    <div style={{ position:'relative', width:'100%', maxWidth:W, height:H, pointerEvents:'none' }}>
      <p style={{ position:'absolute', top:-18, left:0, right:0, textAlign:'center', margin:0, fontSize:8, fontWeight:800, color:titleC, textTransform:'uppercase', letterSpacing:'.12em', fontFamily:"'JetBrains Mono',monospace" }}>Últimos dias</p>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ overflow:'visible' }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity=".35"/>
            <stop offset="100%" stopColor={accent} stopOpacity="0"/>
          </linearGradient>
        </defs>
        <motion.path d={areaPath} fill={`url(#${gid})`} initial={{opacity:0}} animate={{opacity:1}} transition={{duration:.6}}/>
        <motion.path d={linePath} fill="none" stroke={accent} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
          initial={{ pathLength:0 }} animate={{ pathLength:1 }} transition={{ duration:1.1, ease:'easeOut' }}/>
        {pts.map((p,i)=>{
          const isLast = i===pts.length-1
          return (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r={isLast?4:2.5} fill={isLast?accent:dotFill} stroke={accent} strokeWidth={isLast?0:1.5}/>
              <text x={p.x} y={p.y-8} textAnchor="middle" fontSize={9} fontWeight={isLast?900:700} fill={isLast?accent:valueC} fontFamily="'JetBrains Mono',monospace">
                {data[i].value>=1000?`${(data[i].value/1000).toFixed(1)}k`:data[i].value.toFixed(0)}
              </text>
              <text x={p.x} y={H+6} textAnchor="middle" fontSize={8} fill={dayC} fontFamily="'JetBrains Mono',monospace">{data[i].label}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
function VerticalCards({ events, selected, onSelect, isDark, verticals=VERTICAL_LIST }: { events:TelaoEvent[]; selected:VerticalId|null; onSelect:(v:VerticalId|null)=>void; isDark:boolean; verticals?:typeof VERTICAL_LIST }) {
  return (
    <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10}}>
      {verticals.map(v=>{
        const count=events.filter(e=>e.vertical===v.id).length
        const revenue=events.filter(e=>e.vertical===v.id&&e.event_type==='sale').reduce((s,e)=>s+(e.value??0),0)
        const active=selected===v.id
        return (
          <motion.button key={v.id} data-vcard={v.id} data-total={revenue} data-count={count} whileHover={{scale:1.02}} whileTap={{scale:.98}} onClick={()=>onSelect(active?null:v.id)}
            style={{background:active?`linear-gradient(135deg,${v.accent}25,${v.accent}10)`:'rgba(255,255,255,.02)',border:`1.5px solid ${active?v.accent+'66':'rgba(255,255,255,.06)'}`,borderRadius:18,padding:'14px 14px 8px',cursor:'pointer',textAlign:'left',position:'relative',overflow:'hidden',backdropFilter:'blur(8px)',boxShadow:active?`0 0 24px ${v.glow},inset 0 1px 0 rgba(255,255,255,.06)`:'none',transition:'all .2s'}}>
            <img src={v.mascot} alt={v.label} style={{position:'absolute',right:-10,bottom:-6,height:72,objectFit:'contain',opacity:active?1:(isDark?0.35:0.72),filter:`drop-shadow(0 0 12px ${active?v.accent+'99':v.accent+'44'})`,transition:'opacity .2s, filter .2s',pointerEvents:'none'}}/>
            <div style={{position:'relative',zIndex:1}}>
              <span style={{fontSize:9,fontWeight:800,color:active?v.accent:(isDark?'#a898c9':'#6d28d9'),letterSpacing:'.1em',fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase'}}>{v.short}</span>
              <p style={{fontSize:16,fontWeight:900,color:active?v.accent:(isDark?'#9ca3af':'#4c1d95'),margin:'4px 0 4px',fontFamily:"'Space Grotesk',sans-serif",fontVariantNumeric:'tabular-nums'}}>{fmtBRL(revenue)}</p>
              <p style={{fontSize:10,color:active?v.accent+'aa':(isDark?'#9d8bc4':'#7c3aed'),margin:0,fontFamily:"'JetBrains Mono',monospace"}}>{count}v · {v.label.split('-')[0]}</p>
            </div>
          </motion.button>
        )
      })}
    </div>
  )
}

// ── GoalBar ───────────────────────────────────────────────────
function GoalBar({ period, periodKey, vertical, current, goals, accent, extra, isDark=true }: { period:'day'|'month'; periodKey:string; vertical:string|null; current:number; goals:any[]; accent:string; extra?:{label:string;value:number}; isDark?:boolean }) {
  const goal=goals.find(g=>g.period===period&&g.period_key===periodKey&&g.vertical===vertical)
  const target=goal?.target_value??0, pct=target>0?Math.min((current/target)*100,100):0, done=pct>=100
  const muted = isDark ? '#a898c9' : '#6d28d9'
  const muted2 = isDark ? '#3b1d6e' : '#7c3aed'
  return (
    <div style={{background:isDark?'rgba(255,255,255,.025)':'rgba(255,255,255,.55)',border:isDark?'1px solid rgba(168,85,247,.1)':'1px solid rgba(139,92,246,.25)',borderRadius:18,padding:'16px 18px',backdropFilter:'blur(8px)'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:12}}>
        <div><p style={{fontSize:9,fontWeight:800,color:muted,textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 4px',fontFamily:"'JetBrains Mono',monospace"}}>{period==='day'?'Meta do Dia':'Meta do Mês'}</p>{extra&&<p style={{fontSize:9,color:muted2,margin:0,fontFamily:"'JetBrains Mono',monospace"}}>{extra.label}: {fmtBRL(extra.value)}</p>}</div>
        <div style={{textAlign:'right'}}><p style={{fontSize:22,fontWeight:900,color:done?'#16a34a':accent,margin:0,fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em'}}>{fmtBRL(current)}</p>{target>0&&<p style={{fontSize:10,color:muted2,margin:0,fontFamily:"'JetBrains Mono',monospace"}}>/ {fmtBRL(target)}</p>}</div>
      </div>
      <div style={{height:5,background:isDark?'rgba(168,85,247,.1)':'rgba(139,92,246,.18)',borderRadius:999,overflow:'hidden',marginBottom:8}}>
        <motion.div initial={{width:0}} animate={{width:`${pct}%`}} transition={{duration:.9,ease:'easeOut'}} style={{height:'100%',borderRadius:999,background:done?'linear-gradient(90deg,#22c55e,#16a34a)':`linear-gradient(90deg,${accent}66,${accent})`,boxShadow:`0 0 8px ${done?'#22c55e66':accent+'44'}`}}/>
      </div>
      <p style={{fontSize:10,color:done?'#16a34a':muted2,margin:0,fontFamily:"'JetBrains Mono',monospace",fontWeight:done?800:600}}>{done?'✅ META BATIDA!':target>0?`${pct.toFixed(0)}% — faltam ${fmtBRL(target-current)}`:'— sem meta definida'}</p>
    </div>
  )
}

// ── EventFeed ─── CORRIGIDO: lookup por hubspot_id ────────────
function EventFeed({ events, byId, byHubId }: { events:TelaoEvent[]; byId:Record<string,Closer>; byHubId:Record<string,Closer> }) {
  return (
    <div style={{flex:1,overflowY:'auto',display:'flex',flexDirection:'column',gap:8,paddingRight:4,paddingBottom:4}}>
      <AnimatePresence initial={false}>
        {events.slice(0,30).map(ev=>{
          const closer = findCloser(ev.closer_id, (ev as any).closer_hubspot_id, byId, byHubId)
          const name=ev.is_self_checkout?'Self Checkout':(closer?.name??ev.closer_name??'?')
          const coCloser = findCloser((ev as any).co_closer_id, (ev as any).co_closer_hubspot_id, byId, byHubId)
          const v=VERTICALS[ev.vertical]
          const isSale=ev.event_type==='sale'
          const isAmb=ev.sold_by_ambassador||ev.seller_type==='ambassador'
          return (
            <motion.div key={ev.id}
              initial={{opacity:0,x:20,scale:.94}} animate={{opacity:1,x:0,scale:1}} exit={{opacity:0,x:20,scale:.96}}
              transition={{type:'spring',stiffness:300,damping:22}}
              style={{background:'var(--tw-card)',border:'1px solid var(--tw-border)',boxShadow:'var(--tw-shadow)',borderLeft:`3px solid ${v.accent}`,borderRadius:10,padding:'9px 11px',display:'flex',alignItems:'center',gap:10,flexShrink:0,position:'relative',overflow:'hidden'}}>
              <motion.div initial={{opacity:.5}} animate={{opacity:0}} transition={{duration:1.3,ease:'easeOut'}}
                style={{position:'absolute',inset:0,background:`${v.accent}35`,pointerEvents:'none'}}/>
              <Avatar closer={closer} name={name} size={30}/>
              <div style={{flex:1,minWidth:0}}>
                <div style={{display:'flex',alignItems:'center',gap:5,marginBottom:4,flexWrap:'nowrap'}}>
                  <span style={{fontSize:9,fontWeight:800,padding:'2px 7px',borderRadius:5,background:v.accent+'25',color:v.accent,fontFamily:"'JetBrains Mono',monospace",letterSpacing:'.06em',flexShrink:0}}>{v.short}</span>
                  <span style={{fontSize:9,color:isSale?'#7c3aed':GOLD,fontFamily:"'JetBrains Mono',monospace",flexShrink:0,whiteSpace:'nowrap'}}>{isSale?'💰 VENDA':'🎓 EMBAIXADOR'}</span>
                  {isAmb&&<span style={{fontSize:9,color:'#22c55e',fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}>🌟 AMB</span>}
                  {(ev as any).is_recurring && (ev as any).installment_number > 1 && (
                    <span style={{fontSize:9,color:'#0d9488',background:'rgba(13,148,136,.15)',padding:'2px 6px',borderRadius:5,fontFamily:"'JetBrains Mono',monospace",flexShrink:0,whiteSpace:'nowrap'}}>
                      🔄 {(ev as any).installment_number}/{(ev as any).total_installments}
                    </span>
                  )}
                  {(ev as any).transferred_at && (
                    <span title={(ev as any).transfer_reason ?? 'Venda transferida/co-atribuída'} style={{fontSize:9,color:'#f97316',background:'rgba(249,115,22,.15)',padding:'2px 6px',borderRadius:5,fontFamily:"'JetBrains Mono',monospace",flexShrink:0,whiteSpace:'nowrap'}}>
                      🔁 {coCloser?.name ? `+ ${coCloser.name.split(' ')[0]}` : 'transferida'}
                    </span>
                  )}
                  {/* Closer + tempo — junto na mesma linha das badges, empurrado
                      pra direita, poupando uma linha inteira do card (era uma
                      linha própria embaixo antes). */}
                  <span style={{fontSize:9,color:'var(--tw-muted)',margin:'0 0 0 auto',fontFamily:"'JetBrains Mono',monospace",flexShrink:0,whiteSpace:'nowrap',paddingLeft:6,overflow:'hidden',textOverflow:'ellipsis'}}>{name.split(' ')[0]} · {timeAgo(ev.occurred_at)}</span>
                </div>
                <p style={{fontSize:12,fontWeight:700,color:'var(--tw-text)',margin:'0 0 1px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{isSale?ev.lead_name:ev.ambassador_name}</p>
                {isSale&&ev.product&&<p style={{fontSize:10,color:'var(--tw-muted-text)',margin:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontFamily:"'JetBrains Mono',monospace"}}>{ev.product}</p>}
              </div>
              {isSale&&ev.value&&(
                <div style={{textAlign:'right',flexShrink:0}}>
                  <motion.p initial={{scale:.6,opacity:0}} animate={{scale:1,opacity:1}} transition={{delay:.15,type:'spring',stiffness:340,damping:16}}
                    style={{fontSize:14,fontWeight:900,color:v.accent,fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",margin:0}}>{fmtBRL(ev.value)}</motion.p>
                </div>
              )}
            </motion.div>
          )
        })}
      </AnimatePresence>
      {events.length===0&&<div style={{textAlign:'center',padding:'40px 0',color:'#9d8bc4'}}><p style={{fontSize:32}}>⚡</p><p style={{fontSize:11,marginTop:8,fontFamily:"'JetBrains Mono',monospace"}}>Aguardando eventos...</p></div>}
    </div>
  )
}

// ── Ranking ─── CORRIGIDO: enriquece closer via hubspot_id ────
// ── Canais em linha ─── Imparáveis (soma geral dos closers, sem separar por
// time), Self Checkout e Embaixadores — 3 cards lado a lado, logo abaixo do
// Ritmo de Vendas. Segue a MESMA linguagem visual do resto do painel (em vez
// de criar um estilo próprio): fundo/borda/raio do GoalBar e dos
// VerticalCards, ícone em tile igual ao dos chips de KPI do placar, rótulo
// em JetBrains Mono 9px, valor em Space Grotesk 900 na cor de destaque
// (accent). A % da fatia do canal e a quantidade de vendas ganham um foco
// discreto (chip no tom do tile do ícone / número em destaque) — sem barra,
// que só repetiria a %. Nenhuma cor nova: tudo vem de `accent`.
// Os 3 canais SEMPRE aparecem (mesmo zerados) pra linha manter a mesma cara
// o dia todo. A % é a fatia do canal na receita do período — os 3 baldes
// juntos cobrem todas as vendas, então somam 100%.
function CanaisRow({ self, ambassador, imparaveis, accent, isDark=true }: { self:{revenue:number;count:number}; ambassador:{revenue:number;count:number}; imparaveis:{revenue:number;count:number}; accent:string; isDark?:boolean }) {
  const total = imparaveis.revenue + self.revenue + ambassador.revenue
  const items = [
    { key:'imp',  label:'Imparáveis',    sub:'Time comercial', Icon:Rocket,    data:imparaveis },
    { key:'self', label:'Self Checkout', sub:'Compra direta',  Icon:RefreshCw, data:self },
    { key:'amb',  label:'Embaixadores',  sub:'Indicações',     Icon:Award,     data:ambassador },
  ]
  const muted  = isDark ? '#a898c9' : '#6d28d9'   // rótulos (igual VerticalCards / GoalBar)
  const muted2 = isDark ? '#9d8bc4' : '#7c3aed'   // linha de apoio

  return (
    <div className="tw-canais-row" data-canais data-imp={imparaveis.revenue} data-imp-count={imparaveis.count} data-self={self.revenue} data-self-count={self.count} data-amb={ambassador.revenue} data-amb-count={ambassador.count} style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:10}}>
      {items.map((c, i) => {
        const share = total > 0 ? (c.data.revenue / total) * 100 : 0
        const empty = c.data.revenue <= 0 && c.data.count <= 0
        return (
          <motion.div key={c.key} initial={{opacity:0,y:8}} animate={{opacity:empty?.7:1,y:0}} whileHover={{scale:1.02}}
            transition={{delay:i*.03,type:'spring',stiffness:260,damping:24}}
            style={{background:isDark?'rgba(255,255,255,.025)':'rgba(255,255,255,.55)',border:isDark?'1px solid rgba(168,85,247,.1)':'1px solid rgba(139,92,246,.25)',borderRadius:18,padding:'14px 16px',backdropFilter:'blur(8px)'}}>
            <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:10}}>
              <div style={{width:26,height:26,borderRadius:9,background:`${accent}22`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                <c.Icon size={13} style={{color:accent}}/>
              </div>
              <span style={{flex:1,minWidth:0,fontSize:9,fontWeight:800,color:muted,textTransform:'uppercase',letterSpacing:'.1em',fontFamily:"'JetBrains Mono',monospace",whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.label}</span>
              <span style={{flexShrink:0,fontSize:11,fontWeight:900,color:accent,background:`${accent}22`,borderRadius:8,padding:'3px 8px',fontFamily:"'Space Grotesk',sans-serif",fontVariantNumeric:'tabular-nums',letterSpacing:'-.01em'}}>{share.toFixed(share>=10||share===0?0:1)}%</span>
            </div>

            <motion.p key={c.data.revenue} initial={{scale:1}} animate={{scale:[1,1.12,1]}} transition={{duration:.35}}
              style={{fontSize:20,fontWeight:900,color:accent,margin:'0 0 2px',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',transformOrigin:'left center'}}>
              {fmtBRL(c.data.revenue)}
            </motion.p>
            <p style={{display:'flex',alignItems:'baseline',gap:5,margin:0,whiteSpace:'nowrap',overflow:'hidden'}}>
              <span style={{fontSize:14,fontWeight:900,color:isDark?'#fff':'#1e0040',fontFamily:"'Space Grotesk',sans-serif",fontVariantNumeric:'tabular-nums'}}>{c.data.count}</span>
              <span style={{fontSize:10,color:muted2,fontFamily:"'JetBrains Mono',monospace",overflow:'hidden',textOverflow:'ellipsis'}}>{c.data.count===1?'venda':'vendas'} · {c.sub}</span>
            </p>
          </motion.div>
        )
      })}
    </div>
  )
}

// useLayoutEffect só no navegador (no servidor cai pra useEffect, sem aviso).
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

function Ranking({ stats, accent, peek=false }: { stats:CloserStats[]; accent:string; peek?:boolean }) {
  const max=stats[0]?.revenue??1
  const listRef = useRef<HTMLDivElement>(null)
  const [peekH, setPeekH] = useState<number|null>(null)
  const visibleCount = Math.min(stats.length, 15)

  // Modo "peek" (painéis da direita): mostra exatamente os 3 primeiros
  // colocados e só a BORDINHA do 4º, pra indicar que dá pra rolar — sem
  // ocupar a altura de uma lista inteira. A altura é MEDIDA nas linhas
  // reais (e não chutada em px), então continua certa com qualquer zoom,
  // fonte ou tamanho de tela. Com 3 linhas ou menos não há o que rolar:
  // mostra tudo, sem limite.
  useIsoLayoutEffect(() => {
    if (!peek) { setPeekH(null); return }
    const el = listRef.current
    if (!el) return
    const measure = () => {
      const rows = Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement)
      if (rows.length <= 3) { setPeekH(null); return }
      const GAP = 4
      const top3 = rows[0].offsetHeight + rows[1].offsetHeight + rows[2].offsetHeight + GAP * 3
      setPeekH(Math.round(top3 + rows[3].offsetHeight * 0.4))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    Array.from(el.children).forEach(c => ro.observe(c))
    return () => ro.disconnect()
  }, [peek, visibleCount])

  return (
    <div ref={listRef} style={peek
      ? {flex:'0 1 auto',minHeight:0,maxHeight:peekH??undefined,overflowY:'auto',display:'flex',flexDirection:'column',gap:4,paddingBottom:4}
      : {flex:1,overflowY:'auto',display:'flex',flexDirection:'column',gap:4,paddingBottom:4}}>
      <AnimatePresence initial={false}>
      {stats.slice(0,15).map((s,i)=>{
        const pct=max>0?(s.revenue/max)*100:0, top3=i<3, halos=['#FFD700','#C0C0C0','#CD7F32']
        return (
          <motion.div key={s.closer?.id??s.name} layout initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} transition={{delay:i*.03,type:'spring',stiffness:260,damping:24}}
            style={{background:top3?`linear-gradient(135deg,${halos[i]}08,rgba(255,255,255,.02))`:'rgba(255,255,255,.02)',border:`1px solid ${top3?halos[i]+'22':'rgba(255,255,255,.05)'}`,borderRadius:10,padding:'7px 11px',position:'relative',overflow:'hidden',flexShrink:0}}>
            <div style={{position:'absolute',inset:0,width:`${pct}%`,background:top3?`${halos[i]}06`:'rgba(168,85,247,.03)',borderRadius:10,transition:'width .6s ease'}}/>
            <div style={{position:'relative',display:'flex',alignItems:'center',gap:8}}>
              <span style={{fontSize:top3?15:10,width:20,textAlign:'center',fontWeight:900,color:top3?halos[i]:'var(--muted-foreground)',fontFamily:top3?'inherit':"'JetBrains Mono',monospace",flexShrink:0}}>{top3?['🥇','🥈','🥉'][i]:`#${i+1}`}</span>
              <Avatar closer={s.closer} name={s.name} size={top3?30:24} rank={i}/>
              <div style={{flex:1,minWidth:0}}>
                <p style={{fontSize:top3?12:11,fontWeight:800,color:'var(--foreground)',margin:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontFamily:"'Space Grotesk',sans-serif"}}>{s.name}{s.isAmbassador&&<span style={{fontSize:8,color:'#22c55e',marginLeft:3}}>🌟</span>}</p>
                <p style={{fontSize:8,color:'var(--muted-foreground)',margin:0,fontFamily:"'JetBrains Mono',monospace"}}>{s.sales}v{s.certs>0?` · ${s.certs}★`:''}</p>
              </div>
              <motion.span key={s.revenue} initial={{scale:1}} animate={{scale:[1,1.12,1]}} transition={{duration:.35}} style={{fontSize:top3?13:11,fontWeight:900,color:top3?accent:'var(--muted-foreground)',fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",flexShrink:0}}>{fmtBRL(s.revenue)}</motion.span>
            </div>
          </motion.div>
        )
      })}
      </AnimatePresence>
      {stats.length===0&&<div style={{textAlign:'center',padding:'32px 0',color:'#9d8bc4'}}><p style={{fontSize:24}}>🏆</p><p style={{fontSize:11,marginTop:8,fontFamily:"'JetBrains Mono',monospace"}}>Sem dados ainda</p></div>}
    </div>
  )
}

// ── HourlyChart ─── Ritmo de vendas hora a hora, JANELA FIXA das 8h às 23h (horário de Brasília) ──
// Sempre as mesmas 16 horas, na mesma posição: dá pra bater o olho e comparar o dia com o anterior. Horas que ainda não chegaram ficam apagadas;
// a hora atual fica destacada. Vendas fora dessa janela (antes das 8h ou depois das 23h) não somem do total: o painel avisa quanto foi ("fora de 8h–23h").
const PACE_FIRST = 8, PACE_LAST = 23
const PACE_HOURS = Array.from({ length: PACE_LAST - PACE_FIRST + 1 }, (_, i) => PACE_FIRST + i)
const PACE_CELL_H = 64        // altura de cada quadrado do "Ritmo de Vendas" (era 46). Aumente/diminua aqui; o gráfico do mês absorve a diferença.
// Tamanho do número (R$) no quadrado: curto = grande, longo = menor, para SEMPRE caber (ex.: "R$ 123.5k" tem 6 caracteres). strong = hora de maior intensidade.
const paceValueFont = (total:number, strong:boolean) => { const len = total>=1000 ? (total/1000).toFixed(1).length+1 : total.toFixed(0).length; return len<=4 ? (strong?16:14) : len===5 ? (strong?15:14) : (strong?13:12) }
function HourlyChart({ events, closers, byHubId, accent, pulseHour, bestHour, isDark=true, allDay=false }: { events:TelaoEvent[]; closers:Closer[]; byHubId:Record<string,Closer>; accent:string; pulseHour?:number|null; bestHour?:number|null; isDark?:boolean; allDay?:boolean }) {
  const byId = useMemo(() => Object.fromEntries(closers.map(c=>[c.id,c])), [closers])

  const buckets = useMemo(() => {
    const b = PACE_HOURS.map(h => ({ hour:h, total:0, count:0, topName:null as string|null, topRevenue:0, topHubId:null as string|null, topCloserId:null as string|null }))
    events.forEach(e => {
      if (e.event_type!=='sale') return
      const h = spHourOf(e.occurred_at)
      if (h < PACE_FIRST || h > PACE_LAST) return
      const bucket = b[h - PACE_FIRST]
      bucket.total += (e.value??0)
      bucket.count += 1
      if ((e.value??0) >= bucket.topRevenue) {
        bucket.topRevenue = e.value??0
        bucket.topName    = e.closer_name ?? null
        bucket.topHubId   = (e as any).closer_hubspot_id ?? null
        bucket.topCloserId= e.closer_id ?? null
      }
    })
    return b
  }, [events])

  const maxTotal = Math.max(...buckets.map(b=>b.total), 1)
  const curHour = hourInSaoPaulo(new Date())
  // Horas sem venda ficam quase invisíveis — só um traço bem sutil, pra não competir visualmente com as horas que realmente têm receita.
  const emptyBg     = isDark ? 'rgba(255,255,255,.012)' : 'rgba(139,92,246,.04)'
  const emptyBorder = isDark ? '1px solid rgba(255,255,255,.03)' : '1px solid rgba(139,92,246,.08)'

  return (
    <div data-hourly="16" style={{display:'flex',gap:4,overflowX:'auto'}}>
      {buckets.map(b=>{
        const intensity = b.total/maxTotal // 0..1
        const isNow = !allDay && b.hour===curHour
        const isFuture = !allDay && b.hour>curHour         // hora que ainda não chegou: apagada
        const isBest = bestHour!=null && b.hour===bestHour && b.total>0
        const closer = b.topCloserId ? byId[b.topCloserId] : (b.topHubId ? byHubId[b.topHubId] : null)
        const label = String(b.hour).padStart(2,'0')+'h'
        const cellBg = b.total>0
          ? `linear-gradient(180deg, ${accent}${Math.round(28+intensity*72).toString(16).padStart(2,'0')} 0%, ${accent}${Math.round(10+intensity*30).toString(16).padStart(2,'0')} 100%)`
          : emptyBg
        return (
          <div key={b.hour} data-hour={b.hour} data-total={b.total} data-future={isFuture?'1':'0'} data-now={isNow?'1':'0'} title={b.total>0?`${label} — ${fmtBRL(b.total)} · ${b.count}v${b.topName?` · top: ${b.topName}`:''}`:label}
            style={{flex:'1 0 46px',minWidth:0,display:'flex',flexDirection:'column',alignItems:'center',gap:3,opacity:isFuture?.5:1}}>
            <div style={{
              width:'100%',height:PACE_CELL_H,borderRadius:10,position:'relative',overflow:'hidden',
              background: cellBg,
              border: isBest ? `1.5px solid ${GOLD}` : (isNow ? `1.5px solid ${accent}` : (b.total>0 ? `1px solid ${accent}2a` : emptyBorder)),
              boxShadow: isBest ? `0 0 12px ${GOLD}66` : (isNow ? `0 0 10px ${accent}55` : 'none'),
              animation: isNow && pulseHour===b.hour ? 'cellPulse .7s ease-out' : 'none',
              display:'flex',alignItems:'center',justifyContent:'center',
              transition:'background .4s ease, border-color .3s ease',
            }}>
              {isBest && <span style={{position:'absolute',top:3,left:4,fontSize:13,lineHeight:1}}>🔥</span>}
              {closer && b.total>0 && !allDay && (
                <div style={{position:'absolute',top:4,right:4}}><Avatar closer={closer} name={b.topName||'?'} size={20}/></div>
              )}
              {b.total>0 && (
                <span style={{fontSize:paceValueFont(b.total,intensity>.45),fontWeight:800,color:intensity>.45?'#fff':(isDark?accent:'#3b0764'),fontFamily:"'JetBrains Mono',monospace"}}>
                  {b.total>=1000?`${(b.total/1000).toFixed(1)}k`:b.total.toFixed(0)}
                </span>
              )}
            </div>
            <span style={{fontSize:12,color:isNow?accent:(isDark?'#9d8bc4':'#7c3aed'),fontFamily:"'JetBrains Mono',monospace",fontWeight:isNow?800:600}}>{label}</span>
          </div>
        )
      })}
    </div>
  )
}

// ── Ticker ────────────────────────────────────────────────────
function Ticker({ events }: { events:TelaoEvent[] }) {
  const sales=events.filter(e=>e.event_type==='sale'&&e.value).slice(0,20)
  if(!sales.length) return null
  const items=[...sales,...sales]
  return (
    <div style={{background:'rgba(88,28,135,.15)',borderTop:'1px solid rgba(168,85,247,.1)',overflow:'hidden',height:26,display:'flex',alignItems:'center'}}>
      <div style={{display:'flex',animation:'ticker 40s linear infinite',whiteSpace:'nowrap'}}>
        {items.map((ev,i)=>{ const v=VERTICALS[ev.vertical]; return <span key={`${ev.id}-${i}`} style={{display:'inline-flex',alignItems:'center',gap:6,padding:'0 20px',borderRight:'1px solid rgba(168,85,247,.1)',fontFamily:"'JetBrains Mono',monospace",fontSize:10}}><span style={{color:v.accent,fontWeight:700}}>{v.short}</span><span style={{color:'#a898c9'}}>{ev.lead_name}</span><span style={{color:GOLD,fontVariantNumeric:'tabular-nums',fontWeight:700}}>{fmtBRL(ev.value!)}</span></span> })}
      </div>
    </div>
  )
}

// ── Celebration ─── CORRIGIDO: lookup por hubspot_id ─────────
// ── GoalCelebration ─── meta do dia batida (geral ou de uma vertical) —
// diferente da celebração de venda: sem contador, foco no marco atingido.
// ── CloserGoalCelebration ─── closer bateu a meta individual do mês ────
function CloserGoalCelebration({ closer, name, value, onDone }: { closer:Closer|null; name:string; value:number; onDone:()=>void }) {
  const color = closer?.color ?? GOLD

  useEffect(() => {
    playCert()
    const t = setTimeout(onDone, 6500)
    return () => clearTimeout(t)
  }, [])

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{position:'fixed',inset:0,zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',background:`radial-gradient(ellipse at 50% 40%,${color}25,rgba(13,0,21,.96) 65%)`,backdropFilter:'blur(14px)'}}>
      <Confete color={color}/>
      <motion.div initial={{scale:.6,y:40}} animate={{scale:1,y:0}} exit={{scale:.9,opacity:0}} transition={{type:'spring',stiffness:190,damping:18}} style={{textAlign:'center',maxWidth:600,padding:'0 40px',position:'relative',zIndex:1001}}>
        <motion.div initial={{scale:0}} animate={{scale:1}} transition={{delay:.1,type:'spring',stiffness:220,damping:16}} style={{margin:'0 auto 18px',display:'flex',justifyContent:'center'}}>
          <Avatar closer={closer} name={name} size={96}/>
        </motion.div>
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.15}} style={{fontSize:13,fontWeight:800,color,textTransform:'uppercase',letterSpacing:'.18em',marginBottom:10,fontFamily:"'JetBrains Mono',monospace"}}>
          🏆 META DO MÊS BATIDA!
        </motion.p>
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.2}} style={{fontSize:32,fontWeight:900,color:'#f3e8ff',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em',lineHeight:1.1}}>
          {name}
        </motion.p>
        <motion.p initial={{scale:.4,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring',stiffness:300,damping:14,delay:.3}} style={{fontSize:60,fontWeight:900,color,fontVariantNumeric:'tabular-nums',lineHeight:1,fontFamily:"'Space Grotesk',sans-serif",textShadow:`0 0 60px ${color}88`,margin:0}}>
          {fmtBRL(value)}
        </motion.p>
        <motion.p initial={{opacity:0}} animate={{opacity:1}} transition={{delay:.5}} style={{fontSize:14,color:'rgba(233,213,255,.7)',marginTop:16,fontFamily:"'JetBrains Mono',monospace"}}>
          🎉 Parabéns pelo empenho esse mês!
        </motion.p>
      </motion.div>
    </motion.div>
  )
}

function GoalCelebration({ vertical, value, onDone }: { vertical:VerticalId|null; value:number; onDone:()=>void }) {
  const v = vertical ? VERTICALS[vertical] : null
  const color = v?.accent ?? GOLD

  useEffect(() => {
    playMeta()
    const t = setTimeout(onDone, 6500)
    return () => clearTimeout(t)
  }, [])

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{position:'fixed',inset:0,zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',background:`radial-gradient(ellipse at 50% 40%,${color}25,rgba(13,0,21,.96) 65%)`,backdropFilter:'blur(14px)'}}>
      <Confete color={color}/>
      <motion.div initial={{scale:.6,y:40}} animate={{scale:1,y:0}} exit={{scale:.9,opacity:0}} transition={{type:'spring',stiffness:190,damping:18}} style={{textAlign:'center',maxWidth:600,padding:'0 40px',position:'relative',zIndex:1001}}>
        {v && <motion.img src={v.mascot} alt={v.label} initial={{scale:0,rotate:-8}} animate={{scale:1,rotate:0}} transition={{type:'spring',stiffness:230,damping:16,delay:.1}} style={{height:150,objectFit:'contain',margin:'0 auto 16px',display:'block',filter:`drop-shadow(0 0 40px ${color}88)`}}/>}
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.15}} style={{fontSize:13,fontWeight:800,color,textTransform:'uppercase',letterSpacing:'.18em',marginBottom:10,fontFamily:"'JetBrains Mono',monospace"}}>
          🎯 META DO DIA BATIDA!
        </motion.p>
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.2}} style={{fontSize:32,fontWeight:900,color:'#f3e8ff',marginBottom:16,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em',lineHeight:1.1}}>
          {v ? v.label : 'Meta Geral'}
        </motion.p>
        <motion.p initial={{scale:.4,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring',stiffness:300,damping:14,delay:.3}} style={{fontSize:64,fontWeight:900,color,fontVariantNumeric:'tabular-nums',lineHeight:1,fontFamily:"'Space Grotesk',sans-serif",textShadow:`0 0 60px ${color}88`,margin:0}}>
          {fmtBRL(value)}
        </motion.p>
        <motion.p initial={{opacity:0}} animate={{opacity:1}} transition={{delay:.5}} style={{fontSize:14,color:'rgba(233,213,255,.7)',marginTop:16,fontFamily:"'JetBrains Mono',monospace"}}>
          👏 Time inteiro, parabéns pelo empenho hoje!
        </motion.p>
      </motion.div>
    </motion.div>
  )
}

function Celebration({ ev, byId, byHubId, onDone }: { ev:TelaoEvent; byId:Record<string,Closer>; byHubId:Record<string,Closer>; onDone:()=>void }) {
  const [count,setCount]=useState(0)
  const v=VERTICALS[ev.vertical], isSale=ev.event_type==='sale', target=ev.value??0
  const closer = findCloser(ev.closer_id, (ev as any).closer_hubspot_id, byId, byHubId)
  const name=ev.is_self_checkout?'Self Checkout':(closer?.name??ev.closer_name??'?')

  useEffect(()=>{
    if(isSale){ playSale(); let c=0; const step=target/60; const id=setInterval(()=>{ c=Math.min(c+step,target); setCount(Math.floor(c)); if(c>=target)clearInterval(id) },16) }
    else playCert()
    const t=setTimeout(onDone,7000); return()=>clearTimeout(t)
  },[])

  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} style={{position:'fixed',inset:0,zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',background:`radial-gradient(ellipse at 60% 40%,${v.accent}20,rgba(13,0,21,.96) 65%)`,backdropFilter:'blur(14px)'}}>
      <Confete color={v.accent}/>
      <motion.div initial={{scale:.7,y:40}} animate={{scale:1,y:0}} exit={{scale:.9,opacity:0}} transition={{type:'spring',stiffness:200,damping:20}} style={{textAlign:'center',maxWidth:580,padding:'0 40px',position:'relative',zIndex:1001}}>
        <motion.img src={v.mascot} alt={v.label} initial={{scale:0,rotate:-10}} animate={{scale:1,rotate:0}} transition={{type:'spring',stiffness:240,damping:16,delay:.1}} style={{height:160,objectFit:'contain',margin:'0 auto 20px',display:'block',filter:`drop-shadow(0 0 40px ${v.accent}88)`}}/>
        {/* Avatar do closer na celebração */}
        <motion.div initial={{scale:0}} animate={{scale:1}} transition={{delay:.15,type:'spring',stiffness:220,damping:16}}
          style={{margin:'0 auto 16px',display:'flex',justifyContent:'center'}}>
          <Avatar closer={closer} name={name} size={64}/>
        </motion.div>
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.2}} style={{fontSize:11,fontWeight:800,color:v.accent,textTransform:'uppercase',letterSpacing:'.16em',marginBottom:10,fontFamily:"'JetBrains Mono',monospace"}}>
          {isSale?'💰 VENDA FECHADA!':'🎓 EMBAIXADOR CERTIFICADO!'}
          {(ev as any).is_recurring && (ev as any).installment_number > 1 && (
            <span style={{ marginLeft:10, color:'#0d9488' }}>🔄 RECORRENTE {(ev as any).installment_number}/{(ev as any).total_installments}</span>
          )}
        </motion.p>
        <motion.p initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:.25}} style={{fontSize:38,fontWeight:900,color:'#f3e8ff',marginBottom:8,fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em',lineHeight:1.1}}>{isSale?name:ev.ambassador_name}</motion.p>
        <motion.p initial={{opacity:0}} animate={{opacity:1}} transition={{delay:.3}} style={{fontSize:15,color:'#7c3aed',marginBottom:30,fontFamily:"'Space Grotesk',sans-serif"}}>{isSale?`${ev.lead_name} · ${ev.product}`:`${ev.college}${ev.class?` · Turma ${ev.class}`:''}`}</motion.p>
        {isSale&&<motion.p initial={{scale:.4,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring',stiffness:300,damping:14,delay:.4}} style={{fontSize:72,fontWeight:900,color:v.accent,fontVariantNumeric:'tabular-nums',lineHeight:1,fontFamily:"'Space Grotesk',sans-serif",textShadow:`0 0 60px ${v.accent}88`,margin:0}}>{fmtBRL(count)}</motion.p>}
        <motion.div initial={{opacity:0}} animate={{opacity:1}} transition={{delay:.55}} style={{display:'inline-flex',alignItems:'center',gap:8,marginTop:24,padding:'8px 20px',borderRadius:999,background:`${v.accent}18`,border:`1px solid ${v.accent}33`}}>
          <img src={v.mascot} alt="" style={{height:20,objectFit:'contain'}}/>
          <span style={{fontSize:12,fontWeight:700,color:v.accent,fontFamily:"'JetBrains Mono',monospace"}}>{v.label}</span>
        </motion.div>
      </motion.div>
    </motion.div>
  )
}

// ── Presets rápidos de data (estilo HubSpot), sempre em horário de SP ──
// ── Período ativo (filtro de data) ────────────────────────────
// TODA a tela do telão acompanha esse período: placar, cards de vertical, canais, mesa, gráfico por dia, feed e rankings.
interface PeriodInfo { start:string; end:string; startISO:string; endISO:string; singleDay:boolean; isTodayOnly:boolean; label:string; days:number; key:string }
function periodInfo(f: FilterState, today: string): PeriodInfo | null {
  if (!f.start) return null
  const a = f.start, b = f.end ?? f.start
  const start = a <= b ? a : b, end = a <= b ? b : a          // De/Até invertidos: usa o intervalo certo
  const dm = (d:string) => `${d.slice(8,10)}/${d.slice(5,7)}`
  const singleDay = start === end
  const label = singleDay ? (start === today ? 'Hoje' : start === addDaysToDateStr(today,-1) ? `Ontem · ${dm(start)}` : dm(start)) : `${dm(start)} – ${dm(end)}`
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1
  return { start, end, startISO: dayBoundsSaoPaulo(start).start, endISO: dayBoundsSaoPaulo(end).end, singleDay, isTodayOnly: singleDay && start === today, label, days, key: `${start}|${end}` }
}

function datePresets(): { label:string; start:string; end:string }[] {
  const today = todayInSaoPaulo()
  const wd = weekdayInSaoPaulo(new Date()) // 0=dom..6=sáb
  const daysSinceMonday = (wd+6)%7
  return [
    { label:'Hoje',            start:today,                              end:today },
    { label:'Ontem',           start:addDaysToDateStr(today,-1),          end:addDaysToDateStr(today,-1) },
    { label:'Esta semana',     start:addDaysToDateStr(today,-daysSinceMonday), end:today },
    { label:'Este mês',        start:today.slice(0,8)+'01',               end:today },
    { label:'Últimos 7 dias',  start:addDaysToDateStr(today,-6),          end:today },
    { label:'Últimos 30 dias', start:addDaysToDateStr(today,-29),         end:today },
    { label:'Últimos 3 meses', start:addDaysToDateStr(today,-89),         end:today },
  ]
}

// ── Dinheiro deixado na mesa ─── calculado a partir do cupom (_X% no final) ──
function MoneyLeftOnTable({ value, totalRevenue, isDark=true }: { value:number; totalRevenue:number; isDark?:boolean }) {
  const muted = isDark ? '#a898c9' : '#6d28d9'
  const pct = totalRevenue>0 ? (value/totalRevenue)*100 : 0
  const empty = value === 0
  return (
    <div data-mesa={value} style={{background:empty?(isDark?'rgba(255,255,255,.02)':'rgba(255,255,255,.5)'):(isDark?'linear-gradient(135deg,rgba(245,158,11,.06),rgba(255,255,255,.02))':'linear-gradient(135deg,rgba(245,158,11,.1),rgba(255,255,255,.5))'),border:empty?(isDark?'1px solid rgba(168,85,247,.1)':'1px solid rgba(139,92,246,.2)'):(isDark?'1px solid rgba(245,158,11,.15)':'1px solid rgba(245,158,11,.3)'),borderRadius:14,padding:empty?'8px 14px':'11px 16px',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',gap:12,transition:'padding .3s ease'}}>
      <div style={{width:empty?28:38,height:empty?28:38,borderRadius:empty?8:11,background:'rgba(245,158,11,.15)',border:'1px solid rgba(245,158,11,.3)',display:'flex',alignItems:'center',justifyContent:'center',fontSize:empty?13:18,flexShrink:0,transition:'all .3s ease'}}>💸</div>
      <div style={{flex:1,minWidth:0}}>
        <p style={{fontSize:empty?10:12,fontWeight:900,color:'#d97706',textTransform:'uppercase',letterSpacing:'.1em',margin:0,fontFamily:"'JetBrains Mono',monospace"}}>Deixado na Mesa</p>
      </div>
      <div style={{textAlign:'right',flexShrink:0}}>
        <p style={{fontSize:empty?15:20,fontWeight:900,color:value>0?'#f59e0b':muted,margin:0,fontVariantNumeric:'tabular-nums',fontFamily:"'Space Grotesk',sans-serif",letterSpacing:'-.02em'}}>{fmtBRL(value)}</p>
        <p style={{fontSize:9,fontWeight:700,color:value>0?'#d97706':muted,margin:0,fontFamily:"'JetBrains Mono',monospace"}}>{value===0?'sem descontos no período':`${pct.toFixed(1)}% da receita do período`}</p>
      </div>
    </div>
  )
}

// ── FilterBar ─────────────────────────────────────────────────
function FilterBar({ filter, onChange, closers, events, isAdmin, activeVertical, isDark=true }: { filter:FilterState; onChange:(f:FilterState)=>void; closers:Closer[]; events:TelaoEvent[]; isAdmin:boolean; activeVertical:VerticalId|null; isDark?:boolean }) {
  const [open,setOpen]=useState(false)
  const [draft,setDraft]=useState(filter)
  const count=(filter.start?1:0)+(filter.end?1:0)+filter.closerKeys.length

  const allFilterClosers = useMemo(()=>{
    const map = new Map<string,{id:string;name:string;color:string}>()
    closers.forEach(c => map.set(c.id, { id:c.id, name:c.name, color:c.color }))
    const filtEvents = activeVertical ? events.filter(e=>e.vertical===activeVertical) : events
    filtEvents.forEach(ev => {
      if(ev.is_self_checkout) return
      if(ev.closer_id && !map.has(ev.closer_id)) {
        map.set(ev.closer_id, { id:ev.closer_id, name:ev.closer_name??'?', color:'#7c3aed' })
      } else if(!ev.closer_id && ev.closer_name) {
        const key=`name-${ev.closer_name}`
        if(!map.has(key)) map.set(key, { id:key, name:ev.closer_name, color:'#7c3aed' })
      }
    })
    return Array.from(map.values()).sort((a,b)=>a.name.localeCompare(b.name))
  },[closers,events,activeVertical])



  if(!isAdmin) return (
    <div style={{position:'relative'}}>
      <motion.button whileTap={{scale:.97}} onClick={()=>{ setDraft(filter); setOpen(o=>!o) }}
        style={{display:'flex',alignItems:'center',gap:6,height:34,padding:'0 14px',borderRadius:10,border:`1px solid ${count>0?'rgba(168,85,247,.5)':'rgba(255,255,255,.08)'}`,background:count>0?'rgba(168,85,247,.12)':'rgba(255,255,255,.03)',color:count>0?'#c4b5fd':'#a898c9',fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:"'Space Grotesk',sans-serif",backdropFilter:'blur(4px)'}}>
        <SlidersHorizontal size={13}/> Período
        {count>0&&<span style={{background:'#7c3aed',color:'#fff',fontSize:9,borderRadius:999,padding:'1px 6px',fontWeight:900}}>{count}</span>}
      </motion.button>
      <AnimatePresence>
        {open&&(
          <>
            <div style={{position:'fixed',inset:0,zIndex:50}} onClick={()=>setOpen(false)}/>
            <motion.div initial={{opacity:0,y:-6,scale:.97}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:-6}}
              style={{position:'absolute',top:40,right:0,zIndex:100,width:280,background:'var(--card)',border:'1px solid var(--border)',borderRadius:18,padding:20,boxShadow:'0 24px 60px rgba(0,0,0,.25)',backdropFilter:'blur(20px)'}}>
              <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}>
                <span style={{fontSize:13,fontWeight:800,color:'var(--foreground)'}}>Período</span>
                <button onClick={()=>setOpen(false)} style={{background:'none',border:'none',color:'var(--muted-foreground)',cursor:'pointer'}}><X size={14}/></button>
              </div>

              <p style={{fontSize:9,color:'var(--muted-foreground)',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,fontFamily:"'JetBrains Mono',monospace"}}>Atalhos rápidos</p>
              <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14}}>
                {datePresets().map(p=>{
                  const active = draft.start===p.start && draft.end===p.end
                  return (
                    <button key={p.label} onClick={()=>{ const nd={...draft,start:p.start,end:p.end}; setDraft(nd); onChange(nd) }}
                      style={{height:26,padding:'0 10px',borderRadius:7,border:`1px solid ${active?'#a855f7':'var(--border)'}`,background:active?'rgba(168,85,247,.15)':'transparent',color:active?'#a855f7':'var(--muted-foreground)',fontSize:10.5,fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
                      {p.label}
                    </button>
                  )
                })}
              </div>

              <p style={{fontSize:9,color:'var(--muted-foreground)',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,fontFamily:"'JetBrains Mono',monospace"}}>Personalizado</p>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:16}}>
                {(['start','end'] as const).map(k=>(
                  <div key={k}><label style={{fontSize:9,color:'var(--muted-foreground)',display:'block',marginBottom:4,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>{k==='start'?'De':'Até'}</label><input type="date" value={draft[k]??''} onChange={e=>{ const nd={...draft,[k]:e.target.value||null}; setDraft(nd); onChange(nd) }} style={{width:'100%',height:34,padding:'0 8px',borderRadius:9,border:'1px solid var(--border)',background:'var(--background)',color:'var(--foreground)',fontSize:11,fontFamily:"'JetBrains Mono',monospace",outline:'none'}}/></div>
                ))}
              </div>

              <button onClick={()=>{ const e={...EMPTY_FILTER}; setDraft(e); onChange(e); setOpen(false) }} style={{width:'100%',height:32,borderRadius:9,border:'1px solid var(--border)',background:'transparent',color:'var(--muted-foreground)',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>× Limpar período</button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )

  return (
    <div style={{position:'relative'}}>
      <motion.button whileTap={{scale:.97}} onClick={()=>{ setDraft(filter); setOpen(o=>!o) }}
        style={{display:'flex',alignItems:'center',gap:6,height:34,padding:'0 14px',borderRadius:10,border:`1px solid ${count>0?'rgba(168,85,247,.5)':'rgba(255,255,255,.08)'}`,background:count>0?'rgba(168,85,247,.12)':'rgba(255,255,255,.03)',color:count>0?'#c4b5fd':'#a898c9',fontSize:12,fontWeight:700,cursor:'pointer',fontFamily:"'Space Grotesk',sans-serif",backdropFilter:'blur(4px)'}}>
        <SlidersHorizontal size={13}/> Filtros
        {count>0&&<span style={{background:'#7c3aed',color:'#fff',fontSize:9,borderRadius:999,padding:'1px 6px',fontWeight:900}}>{count}</span>}
      </motion.button>
      <AnimatePresence>
        {open&&(
          <>
            <div style={{position:'fixed',inset:0,zIndex:50}} onClick={()=>setOpen(false)}/>
            <motion.div initial={{opacity:0,y:-6,scale:.97}} animate={{opacity:1,y:0,scale:1}} exit={{opacity:0,y:-6}}
              style={{position:'absolute',top:40,right:0,zIndex:100,width:300,background:'var(--card)',border:'1px solid var(--border)',borderRadius:18,padding:20,boxShadow:'0 24px 60px rgba(0,0,0,.25)',backdropFilter:'blur(20px)'}}>
              <div style={{display:'flex',justifyContent:'space-between',marginBottom:14}}>
                <span style={{fontSize:13,fontWeight:800,color:'var(--foreground)'}}>Filtros</span>
                <button onClick={()=>setOpen(false)} style={{background:'none',border:'none',color:'var(--muted-foreground)',cursor:'pointer'}}><X size={14}/></button>
              </div>

              <p style={{fontSize:9,color:'var(--muted-foreground)',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,fontFamily:"'JetBrains Mono',monospace"}}>Atalhos rápidos</p>
              <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14}}>
                {datePresets().map(p=>{
                  const active = draft.start===p.start && draft.end===p.end
                  return (
                    <button key={p.label} onClick={()=>{ const nd={...draft,start:p.start,end:p.end}; setDraft(nd); onChange(nd) }}
                      style={{height:26,padding:'0 10px',borderRadius:7,border:`1px solid ${active?'#a855f7':'var(--border)'}`,background:active?'rgba(168,85,247,.15)':'transparent',color:active?'#a855f7':'var(--muted-foreground)',fontSize:10.5,fontWeight:700,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
                      {p.label}
                    </button>
                  )
                })}
              </div>

              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:14}}>
                {(['start','end'] as const).map(k=>(
                  <div key={k}><label style={{fontSize:9,color:'var(--muted-foreground)',display:'block',marginBottom:4,fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.08em'}}>{k==='start'?'De':'Até'}</label><input type="date" value={draft[k]??''} onChange={e=>setDraft(p=>({...p,[k]:e.target.value||null}))} style={{width:'100%',height:34,padding:'0 8px',borderRadius:9,border:'1px solid var(--border)',background:'var(--background)',color:'var(--foreground)',fontSize:11,fontFamily:"'JetBrains Mono',monospace",outline:'none'}}/></div>
                ))}
              </div>
              <p style={{fontSize:9,color:'var(--muted-foreground)',textTransform:'uppercase',letterSpacing:'.08em',marginBottom:8,fontFamily:"'JetBrains Mono',monospace"}}>Closers ({allFilterClosers.length})</p>
              <div style={{maxHeight:180,overflowY:'auto',display:'flex',flexDirection:'column',gap:3,marginBottom:14}}>
                <label onClick={()=>setDraft(p=>({...p,closerKeys:p.closerKeys.includes('self')?p.closerKeys.filter(k=>k!=='self'):[...p.closerKeys,'self']}))}
                  style={{display:'flex',alignItems:'center',gap:8,padding:'6px 8px',borderRadius:8,cursor:'pointer',background:draft.closerKeys.includes('self')?'rgba(168,85,247,.1)':'transparent'}}>
                  <div style={{width:13,height:13,borderRadius:3,border:`1.5px solid ${draft.closerKeys.includes('self')?'#a855f7':'rgba(168,85,247,.2)'}`,background:draft.closerKeys.includes('self')?'#a855f7':'transparent',display:'flex',alignItems:'center',justifyContent:'center'}}>{draft.closerKeys.includes('self')&&<span style={{fontSize:8,color:'#fff',fontWeight:900}}>✓</span>}</div>
                  <span style={{width:7,height:7,borderRadius:'50%',background:'#a898c9',flexShrink:0}}/>
                  <span style={{fontSize:11,color:draft.closerKeys.includes('self')?'#c4b5fd':'#a898c9'}}>↻ Self Checkout</span>
                </label>
                {allFilterClosers.map(c=>{
                  const sel=draft.closerKeys.includes(c.id)
                  return (
                    <label key={c.id} onClick={()=>setDraft(p=>({...p,closerKeys:sel?p.closerKeys.filter(k=>k!==c.id):[...p.closerKeys,c.id]}))}
                      style={{display:'flex',alignItems:'center',gap:8,padding:'6px 8px',borderRadius:8,cursor:'pointer',background:sel?'rgba(168,85,247,.1)':'transparent',transition:'background .12s'}}>
                      <div style={{width:13,height:13,borderRadius:3,border:`1.5px solid ${sel?'#a855f7':'rgba(168,85,247,.2)'}`,background:sel?'#a855f7':'transparent',display:'flex',alignItems:'center',justifyContent:'center'}}>{sel&&<span style={{fontSize:8,color:'#fff',fontWeight:900}}>✓</span>}</div>
                      <span style={{width:7,height:7,borderRadius:'50%',background:c.color,flexShrink:0}}/>
                      <span style={{fontSize:11,color:sel?'#6366f1':'var(--foreground)'}}>{c.name}</span>
                    </label>
                  )
                })}
              </div>
              <div style={{display:'flex',gap:8}}>
                <button onClick={()=>{ const e=EMPTY_FILTER; setDraft(e); onChange(e); setOpen(false) }} style={{flex:1,height:32,borderRadius:9,border:'1px solid var(--border)',background:'transparent',color:'var(--muted-foreground)',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>× Limpar</button>
                <button onClick={()=>{ onChange(draft); setOpen(false) }} style={{flex:2,height:32,borderRadius:9,border:'none',background:'linear-gradient(135deg,#7c3aed,#a855f7)',color:'#fff',fontSize:11,fontWeight:800,cursor:'pointer'}}>Aplicar</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── TopDayHourPanel ─── "Meu dia e horário mais fortes" — olha TODO o
// histórico de vendas do consultor e destaca em qual dia da semana e qual
// horário ele mais vende, na média. Visual moderno: duas faixas de barras
// compactas, com o campeão em destaque (cor sólida + glow), o resto em
// tom apagado — sem competir visualmente com o resto do telão.
function TopDayHourPanel({ analysis, accent, isDark=true }: {
  analysis: { weekdayStats:{weekday:number;label:string;avgRevenue:number;occurrences:number}[]; hourStats:{hour:number;avgRevenue:number;occurrences:number}[]; topWeekday:{weekday:number;label:string;avgRevenue:number;occurrences:number}|null; topHour:{hour:number;avgRevenue:number;occurrences:number}|null; hasData:boolean } | null
  accent: string; isDark?: boolean
}) {
  if (!analysis || !analysis.hasData) return null
  const { weekdayStats, hourStats, topWeekday, topHour } = analysis
  const labelMuted = isDark ? '#a898c9' : '#6d28d9'
  // Reordena os dias pra exibição em ordem cronológica (Dom→Sáb), mas o
  // "campeão" pra destaque continua sendo o de maior média, não o 1º da
  // semana — a ordem de exibição é só estética.
  const weekdayChrono = [...weekdayStats].sort((a,b) => a.weekday - b.weekday)
  const maxWeekday = Math.max(...weekdayStats.map(w => w.avgRevenue), 1)
  const maxHour = Math.max(...hourStats.map(h => h.avgRevenue), 1)
  const shortLabels = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']

  return (
    <div style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(168,85,247,.15)',borderRadius:22,padding:'20px 22px',backdropFilter:'blur(8px)'}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10,marginBottom:18}}>
        <p style={{fontSize:11,fontWeight:900,color:isDark?'#c084fc':'#7c3aed',textTransform:'uppercase',letterSpacing:'.12em',margin:0,fontFamily:"'JetBrains Mono',monospace"}}>📊 Meu Melhor Momento · Mês Atual</p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          {topWeekday && (
            <span style={{fontSize:11,fontWeight:800,color:'#f97316',fontFamily:"'JetBrains Mono',monospace",display:'flex',alignItems:'center',gap:5}}>
              🔥 Top dia: {topWeekday.label} — {fmtBRL(topWeekday.avgRevenue)}/dia
            </span>
          )}
          {topHour && (
            <span style={{fontSize:11,fontWeight:800,color:accent,fontFamily:"'JetBrains Mono',monospace",display:'flex',alignItems:'center',gap:5}}>
              🚀 Top horário: {String(topHour.hour).padStart(2,'0')}h — {fmtBRL(topHour.avgRevenue)}/dia
            </span>
          )}
        </div>
      </div>

      {/* Faixa de dias da semana — 7 barras, Dom→Sáb */}
      <p style={{fontSize:9,fontWeight:800,color:labelMuted,textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 10px',fontFamily:"'JetBrains Mono',monospace"}}>Por dia da semana (média)</p>
      <div style={{display:'flex',gap:6,marginBottom:22}}>
        {weekdayChrono.map(w => {
          const isTop = topWeekday && w.weekday === topWeekday.weekday
          const h = Math.max((w.avgRevenue/maxWeekday)*70, w.avgRevenue>0?6:2)
          return (
            <div key={w.weekday} style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:6}}>
              <div style={{width:'100%',height:78,display:'flex',alignItems:'flex-end',justifyContent:'center'}}>
                <motion.div initial={{height:0}} animate={{height:h}} transition={{duration:.5,ease:'easeOut'}}
                  style={{width:'100%',borderRadius:'8px 8px 3px 3px',background:isTop?`linear-gradient(180deg,${GOLD},#f59e0b)`:(w.avgRevenue>0?`${accent}45`:'rgba(255,255,255,.05)'),boxShadow:isTop?`0 0 14px ${GOLD}66`:'none',position:'relative'}}>
                  {isTop && <span style={{position:'absolute',top:-18,left:'50%',transform:'translateX(-50%)',fontSize:12}}>🔥</span>}
                </motion.div>
              </div>
              <span style={{fontSize:9,fontWeight:isTop?900:600,color:isTop?GOLD:labelMuted,fontFamily:"'JetBrains Mono',monospace"}}>{shortLabels[w.weekday]}</span>
            </div>
          )
        })}
      </div>

      {/* Faixa de horários — 24 barrinhas finas, compacto */}
      <p style={{fontSize:9,fontWeight:800,color:labelMuted,textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 10px',fontFamily:"'JetBrains Mono',monospace"}}>Por horário do dia (média)</p>
      <div style={{display:'flex',gap:3}}>
        {hourStats.slice().sort((a,b)=>a.hour-b.hour).map(hh => {
          const isTop = topHour && hh.hour === topHour.hour
          const h = Math.max((hh.avgRevenue/maxHour)*46, hh.avgRevenue>0?4:1)
          return (
            <div key={hh.hour} title={`${String(hh.hour).padStart(2,'0')}h — ${fmtBRL(hh.avgRevenue)}/dia em média`}
              style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:3}}>
              <div style={{width:'100%',height:50,display:'flex',alignItems:'flex-end'}}>
                <motion.div initial={{height:0}} animate={{height:h}} transition={{duration:.4,delay:hh.hour*0.01,ease:'easeOut'}}
                  style={{width:'100%',borderRadius:'2px 2px 1px 1px',background:isTop?accent:(hh.avgRevenue>0?`${accent}35`:'rgba(255,255,255,.05)'),boxShadow:isTop?`0 0 8px ${accent}77`:'none'}}/>
              </div>
              {(hh.hour%3===0)&&<span style={{fontSize:7,color:isTop?accent:labelMuted,fontFamily:"'JetBrains Mono',monospace",fontWeight:isTop?800:500}}>{hh.hour}h</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── LiveWallInner ─────────────────────────────────────────────
interface Props { isAdmin: boolean; userCloserId: string | null; userHubspotId: string | null; userTeam: string | null }

function LiveWallInner({ isAdmin, userCloserId, userHubspotId, userTeam }: Props) {
  const { events, closers, goals, monthRevenue, latest, clearLatest, loading, refetch } = useLiveData()
  const [vf,    setVf]    = useState<VerticalId|null>(null)
  const [filter,setFilter]= useState<FilterState>(EMPTY_FILTER)
  const [audioOn,setAudio]= useState(false)
  const [celeb,        setCeleb]        = useState<TelaoEvent|null>(null)
  const [metaCeleb,     setMetaCeleb]     = useState<{ vertical:VerticalId|null; value:number }|null>(null)
  const [closerGoalCeleb, setCloserGoalCeleb] = useState<{ closer:Closer|null; name:string; value:number }|null>(null)
  const [closerMonthlyGoals, setCloserMonthlyGoals] = useState<{ closerId:string; name:string; goal:number }[]>([])
  const [monthSalesRaw, setMonthSalesRaw] = useState<{ value:number; closer_id:string|null; closer_hubspot_id:string|null; co_closer_id?:string|null; co_closer_hubspot_id?:string|null }[]>([])


  // Guarda quais combinações (dia + vertical/geral) já celebraram, pra não
  // repetir o efeito toda vez que a receita continua subindo depois de já
  // ter batido a meta uma vez.
  const celebratedGoalsRef = useRef(new Set<string>())
  const [rangeEvents,   setRangeEvents]   = useState<TelaoEvent[] | null>(null)
  const [rangeFetching, setRangeFetching] = useState(false)
  const [allUserEvs,    setAllUserEvs]    = useState<TelaoEvent[]>([])
  const [allFetched,    setAllFetched]    = useState(false)
  // Filtro de data: `period` é o que o usuário escolheu; `heroPeriod` é o mesmo, exceto "só hoje" (que é a tela ao vivo normal).
  const period     = useMemo(()=>periodInfo(filter, todayInSaoPaulo()),[filter.start, filter.end])  // eslint-disable-line react-hooks/exhaustive-deps
  const heroPeriod = period && !period.isTodayOnly ? period : null
  const [rangeKey,   setRangeKey]   = useState<string | null>(null)      // qual período as vendas de `rangeEvents` já cobrem
  const [rangeError, setRangeError] = useState(false)
  const [rangeTick,  setRangeTick]  = useState(0)
  const rangeLoading = !!heroPeriod && rangeKey !== heroPeriod.key

  // Receita por dia do mês (gráfico abaixo dos canais): o histórico do mês é buscado à parte (paginado);
  // o dia de hoje vem do `events` ao vivo. `chartTick` faz o botão de atualizar refazer o histórico também.
  const [chartTick, setChartTick] = useState(0)
  const monthSales = useMonthSales(isAdmin, chartTick)

  // [trocas] reatualiza sozinho: uma TROCA DE VENDA (atribuição) é um UPDATE numa venda que pode ser de outro dia, e o período filtrado / o mês por closer eram carregados UMA vez
  // (só corrigiam recarregando a página). A cada 60 s (e ao voltar para a aba) o telão relê o período e o mês.
  useEffect(() => {
    const atualiza = () => { if (document.visibilityState === 'visible') { setRangeTick(x => x + 1); setChartTick(x => x + 1) } }
    const id = setInterval(atualiza, 60_000)
    document.addEventListener('visibilitychange', atualiza)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', atualiza) }
  }, [])

  // "Ajustar à tela": o telão ocupa exatamente a área visível, sem rolagem (só admin, telas ≥ 961px). Escolha lembrada neste navegador.
  const [fit, setFit] = useState(true)
  useEffect(() => { try { if (localStorage.getItem('telao_fit') === '0') setFit(false) } catch {} }, [])
  const toggleFit = () => setFit(f => { const n = !f; try { localStorage.setItem('telao_fit', n ? '1' : '0') } catch {} return n })
  const fitRoot = useFitRoot(isAdmin && fit)

  // ── Maps de lookup ─── CORRIGIDO: byHubId para todos os componentes
  const byId    = useMemo(() => Object.fromEntries(closers.map(c => [c.id, c])), [closers])
  const byHubId = useMemo(() => Object.fromEntries(
    closers.filter(c => c.hubspot_id).map(c => [String(c.hubspot_id!), c])
  ), [closers])

  // ── Metas individuais dos closers (mensal, de /intel/goals) ──────────
  // closer_goals usa user_id (tabela profiles) — diferente do closer_id do
  // telão (tabela closers). A ponte entre os dois é o hubspot_id, que existe
  // nas duas tabelas. Busca só uma vez (e de novo se a lista de closers mudar).
  useEffect(() => {
    if (!isAdmin || closers.length === 0) return
    const supabase = createBrowserClient()
    Promise.all([
      supabase.from('closer_goals').select('user_id, goal_sales').eq('month', monthKey()),
      supabase.from('profiles').select('id, hubspot_id'),
    ]).then(([{ data: goalsData }, { data: profilesData }]) => {
      const hubspotByUserId = Object.fromEntries((profilesData ?? []).map((p: any) => [p.id, p.hubspot_id]))
      const result = (goalsData ?? []).map((g: any) => {
        const hub = hubspotByUserId[g.user_id]
        const closer = hub ? closers.find(c => c.hubspot_id && String(c.hubspot_id) === String(hub)) : null
        if (!closer) return null
        return { closerId: closer.id, name: closer.name, goal: Number(g.goal_sales) || 0 }
      }).filter(Boolean) as { closerId:string; name:string; goal:number }[]
      setCloserMonthlyGoals(result)
    })
  }, [isAdmin, closers])

  // Vendas do mês inteiro (não só hoje), pra saber o quanto cada closer já
  // acumulou frente à meta mensal individual dele.
  useEffect(() => {
    if (!isAdmin) return
    const supabase = createBrowserClient()
    let cancelled = false
    ;(async () => {                                                         // paginado (o Supabase corta em 1.000) e COM o co-closer; refaz a cada atualização (troca de venda é um UPDATE)
      const rows: any[] = []
      for (let from = 0; from < 100000; from += 1000) {
        const { data, error } = await supabase.from('telao_events').select('value, closer_id, closer_hubspot_id, co_closer_id, co_closer_hubspot_id')
          .eq('event_type', 'sale').gte('occurred_at', monthStart()).order('occurred_at', { ascending: false }).order('id').range(from, from + 999)
        if (error) return
        rows.push(...(data ?? []))
        if ((data ?? []).length < 1000) break
      }
      if (!cancelled) setMonthSalesRaw(rows as any)
    })()
    return () => { cancelled = true }
  }, [isAdmin, chartTick])

  const closerMonthRevenue = useMemo(() => {
    // closer_id é id da tabela closers; co_closer_id é id do PERFIL: resolve pelos dois e pelo hubspot_id (com trim). Principal E co-closer somam (uma vez por pessoa).
    const map: Record<string, number> = {}
    const byProfile = new Map<string, Closer>(); (closers ?? []).forEach((c: any) => { if (c.profile_id) byProfile.set(String(c.profile_id), c) })
    const byHub = new Map<string, Closer>(); Object.entries(byHubId).forEach(([k, c]) => byHub.set(String(k).trim(), c as Closer))
    const find = (id: any, hub: any): Closer | null => (id ? (byId[id] ?? byProfile.get(String(id))) : undefined) ?? (hub != null && String(hub).trim() ? byHub.get(String(hub).trim()) : undefined) ?? null
    monthSalesRaw.forEach((e: any) => {
      const seen = new Set<string>()
      for (const c of [find(e.closer_id, e.closer_hubspot_id), find(e.co_closer_id, e.co_closer_hubspot_id)]) {
        if (!c || seen.has(c.id)) continue
        seen.add(c.id); map[c.id] = (map[c.id] ?? 0) + (e.value ?? 0)
      }
    })
    return map
  }, [monthSalesRaw, byId, byHubId, closers])

  // ── Meta individual do usuário logado (mensal, de /intel/goals) ──────
  // Só pra consultor — usada pro "Feito no mês / meta" e pro termômetro
  // de ritmo pessoal dele. Busca pelo próprio user_id da sessão (não
  // precisa de hubspot_id/ponte com closers, é direto em closer_goals).
  const [myMonthGoal, setMyMonthGoal] = useState<number>(0)
  useEffect(() => {
    if (isAdmin) return
    const supabase = createBrowserClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return
      supabase.from('closer_goals').select('goal_sales').eq('user_id', user.id).eq('month', monthKey()).maybeSingle()
        .then(({ data }) => setMyMonthGoal(Number((data as any)?.goal_sales) || 0))
    })
  }, [isAdmin])

  const [isDark, setIsDark] = useState(true)
  // Os novos cálculos (termômetro, meta do dia, ritmo por hora) dependem de
  // "agora" (hora atual) — se o servidor renderizar num instante e o
  // navegador "hidratar" um instante depois, cruzando a virada de uma hora,
  // os números batem diferente e o React acusa erro de hydration. Só liga
  // esses cálculos depois que a página já grudou no cliente (mesmo padrão
  // já usado abaixo pra detectar tema claro/escuro).
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true); celebratedGoalsRef.current = loadCelebratedGoals() }, [])
  useEffect(()=>{
    const check = () => {
      const bg = getComputedStyle(document.documentElement).getPropertyValue('--background').trim()
      const isLight = bg.includes('f0') || bg.includes('ff') || bg.includes('240') || bg.includes('248')
      setIsDark(!isLight)
    }
    check()
    const obs = new MutationObserver(check)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class','style','data-theme'] })
    return () => obs.disconnect()
  }, [])

  const TH = isDark ? {
    bg: '#0a0015', card: 'rgba(255,255,255,.02)', border: 'rgba(168,85,247,.1)',
    text: '#fff', muted: '#9d8bc4', mutedText: '#b7a5dd',
  } : {
    bg: '#f7f3ff', card: 'rgba(255,255,255,0.9)', border: 'rgba(109,40,217,0.22)',
    text: '#1e0040', muted: '#5b21b6', mutedText: '#7c3aed',
  }
  const accent = vf?VERTICALS[vf].accent:'#a855f7'
  // Cada ranking só aparece onde faz sentido: Geral mostra OAO e R1; aba R1
  // só R1; abas Anest/Oft/Ortop só OAO (R1 não vende nelas).
  const showRankOAO = vf !== 'medreview'
  const showRankR1  = vf === null || vf === 'medreview'

  const visibleVerticals = isAdmin
    ? VERTICAL_LIST
    : userTeam === 'R1'
      ? VERTICAL_LIST.filter(v => v.id === 'medreview')
      : userTeam === 'OAO'
        ? VERTICAL_LIST.filter(v => v.id !== 'medreview')
        : VERTICAL_LIST

  // Sem filtro (ou só "Hoje"): os eventos ao vivo. Com período: as vendas do período (busca paginada) + as ao vivo que entraram depois
  // da busca e caem dentro dele. Enquanto o período carrega NUNCA mostra os números de hoje como se fossem dele.
  const sourceEvents = useMemo(()=>{
    if(!heroPeriod) return events
    if(rangeLoading || !rangeEvents) return rangeEvents ?? []
    const seen = new Set(rangeEvents.map(e=>e.id))
    const sMs = Date.parse(heroPeriod.startISO), eMs = Date.parse(heroPeriod.endISO)      // por instante, não por texto ("…59Z" × "…59.999Z" não compara letra a letra)
    const live = events.filter(e=>{ if(seen.has(e.id)) return false; const t = Date.parse(e.occurred_at); return t>=sMs && t<=eMs })
    return live.length ? [...live, ...rangeEvents] : rangeEvents
  },[heroPeriod, events, rangeEvents, rangeLoading])

  const baseEvents = useMemo(()=>{
    if(isAdmin) return sourceEvents
    return sourceEvents.filter(e => {
      if(userCloserId   && e.closer_id === userCloserId)                  return true
      if(userHubspotId  && (e as any).closer_hubspot_id === userHubspotId) return true
      return false
    })
  },[sourceEvents,isAdmin,userCloserId,userHubspotId])

  const viewEvents = useMemo(()=>{
    let evs=baseEvents
    if(vf) evs=evs.filter(e=>e.vertical===vf)
    if(!rangeEvents) {
      if(filter.start) evs=evs.filter(e=>e.occurred_at>=dayBoundsSaoPaulo(filter.start!).start)
      if(filter.end)   evs=evs.filter(e=>e.occurred_at<=dayBoundsSaoPaulo(filter.end!).end)
    }
    if(filter.closerKeys.length>0)
      evs=evs.filter(e=>e.is_self_checkout?filter.closerKeys.includes('self'):(filter.closerKeys.includes(e.closer_id??'')||filter.closerKeys.includes(`name-${e.closer_name??''}`)))
    return evs
  },[baseEvents,vf,filter,rangeEvents])

  // Os 4 cards de vertical mostram TODAS as verticais (clicar escolhe uma), então não aplicam `vf` — mas seguem o período e o closer.
  const cardEvents = useMemo(()=>filter.closerKeys.length>0 ? baseEvents.filter(e=>matchesCloserFilter(e, filter.closerKeys)) : baseEvents,[baseEvents, filter.closerKeys])
  const periodHours = useMemo(()=>heroPeriod ? Math.max(1,(Math.min(Date.now(), Date.parse(heroPeriod.endISO)) - Date.parse(heroPeriod.startISO))/3600000) : 24,[heroPeriod, viewEvents]) // eslint-disable-line react-hooks/exhaustive-deps
  // meta do dia: só quando o período é UM dia e existe meta cadastrada pra ele (admin); em períodos longos a barra de meta some
  const periodGoal = useMemo(()=>(isAdmin && heroPeriod?.singleDay) ? (goals.find(g=>g.period==='day'&&g.period_key===heroPeriod.start&&g.vertical===vf)?.target_value ?? 0) : 0,[isAdmin, heroPeriod, goals, vf])
  // mini-gráfico do placar: um ponto por dia do período (últimos 31 dias dele); com um dia só, não há tendência
  const periodTrend = useMemo(()=>{
    if(!heroPeriod || heroPeriod.days<2) return undefined
    const sums = new Map<string,number>()
    viewEvents.forEach(e=>{ if(e.event_type==='sale'){ const d=spDayOf(e.occurred_at); sums.set(d,(sums.get(d)??0)+(e.value??0)) } })
    const first = Math.max(0, heroPeriod.days-31)
    return Array.from({length: heroPeriod.days-first},(_,i)=>{ const d=addDaysToDateStr(heroPeriod.start, first+i); return { label:`${d.slice(8,10)}/${d.slice(5,7)}`, value: sums.get(d)??0 } })
  },[heroPeriod, viewEvents])

  // ── Stats com enriquecimento via hubspot_id ────────────────
  const stats = useMemo(() => {
    const raw = computeCloserStats(viewEvents, closers)
    return raw.map(s => {
      // Se já tem avatar, não precisa enriquecer
      if (s.closer?.avatar_url) return s
      // Tentar encontrar via hubspot_id do evento
      const ev  = viewEvents.find(e => e.closer_name === s.name && (e as any).closer_hubspot_id)
      const hub = ev ? String((ev as any).closer_hubspot_id) : null
      const hit = hub ? byHubId[hub] : null
      return hit ? { ...s, closer: hit } : s
    })
  }, [viewEvents, closers, byHubId])

  // ── Ranking do time — separado por time (OAO/R1) ────────────
  // Times têm tickets de produto muito diferentes (OAO vende Anest/Oft/
  // Ortop-Review, R1 só Med-Review R1) — misturar os dois no mesmo ranking
  // deixava o time OAO sempre à frente, o que é injusto. Não existe campo
  // "time" no closer/evento aqui — a separação é feita pela VERTICAL da
  // venda: só o R1 vende Med-Review R1, então isso já basta pra dividir.
  // Ambos os rankings continuam filtrando fora Self Checkout/Embaixador,
  // igual o ranking único fazia antes.
  function enrichAndFilterStats(evs: TelaoEvent[]) {
    const raw = computeCloserStats(evs, closers)
    const enriched = raw.map(s => {
      if (s.closer?.avatar_url) return s
      const ev  = evs.find(e => e.closer_name === s.name && (e as any).closer_hubspot_id)
      const hub = ev ? String((ev as any).closer_hubspot_id) : null
      const hit = hub ? byHubId[hub] : null
      return hit ? { ...s, closer: hit } : s
    })
    return enriched.filter(s =>
      !s.isSelf &&
      !(s as any).isAmbassador &&
      s.name !== '?' &&
      s.name !== 'Self Checkout' &&
      s.name.trim().toLowerCase() !== 'embaixador'
    )
  }

  const teamStatsOAO = useMemo(
    () => enrichAndFilterStats(viewEvents.filter(e => e.vertical !== 'medreview')),
    [viewEvents, closers, byHubId]
  )
  const teamStatsR1 = useMemo(
    () => enrichAndFilterStats(viewEvents.filter(e => e.vertical === 'medreview')),
    [viewEvents, closers, byHubId]
  )

  // ── Canais — Self Checkout, Embaixadores e Imparáveis, calculados
  // direto dos eventos brutos (independente do computeCloserStats), pra
  // não depender de como aquela função rotula internamente cada balde.
  // "Imparáveis" = soma de TODAS as vendas de closer de verdade, sem
  // separar por time — a força total do time comercial junto.
  const canais = useMemo(() => {
    const sales = viewEvents.filter(e => e.event_type === 'sale')
    const self = sales.filter(e => e.is_self_checkout)
    const ambassador = sales.filter(e => !e.is_self_checkout && (e.sold_by_ambassador || e.seller_type === 'ambassador'))
    const imparaveis = sales.filter(e => !e.is_self_checkout && !(e.sold_by_ambassador || e.seller_type === 'ambassador'))
    return {
      self:       { revenue: self.reduce((s,e)=>s+(e.value??0),0),       count: self.length },
      ambassador: { revenue: ambassador.reduce((s,e)=>s+(e.value??0),0), count: ambassador.length },
      imparaveis: { revenue: imparaveis.reduce((s,e)=>s+(e.value??0),0), count: imparaveis.length },
    }
  }, [viewEvents])

  // ── Destaques do ritmo por hora — a MESMA janela fixa do HourlyChart (8h–23h): melhor hora, o ritmo da hora corrente (quanto já entrou nela)
  // e o que ficou FORA da janela (antes das 8h / depois das 23h), pra o painel mostrar que esse dinheiro existe.
  const paceHighlights = useMemo(() => {
    const curHour = hourInSaoPaulo(new Date())
    const byHour = new Array<number>(24).fill(0)                                  // UMA passada pelas vendas
    let outCount = 0, outTotal = 0
    viewEvents.forEach(e => {
      if (e.event_type !== 'sale') return
      const h = spHourOf(e.occurred_at), v = e.value ?? 0
      byHour[h] += v
      if (h < PACE_FIRST || h > PACE_LAST) { outCount++; outTotal += v }
    })
    const totals = PACE_HOURS.map(h => ({ hour: h, total: byHour[h] }))
    const best = [...totals].sort((a, b) => b.total - a.total)[0]
    return {
      bestHour: best && best.total > 0 ? best : null,
      currentHourRevenue: byHour[curHour] ?? 0,
      outside: { count: outCount, total: outTotal },
    }
  }, [viewEvents])

  const todayRev = useMemo(()=>viewEvents.filter(e=>e.event_type==='sale').reduce((s,e)=>s+(e.value??0),0),[viewEvents])
  const monthRev = vf?(monthRevenue.byVertical[vf]??0):monthRevenue.overall

  // Para consultor: buscar todos eventos históricos
  useEffect(()=>{
    if(isAdmin || allFetched) return
    const supabase = createBrowserClient()
    setAllFetched(true)
    supabase.from('telao_events').select('*').order('occurred_at',{ascending:false}).limit(999999)
      .then(({data})=>{
        const myEvs = (data??[]).filter((e:any)=>{
          if(userCloserId  && e.closer_id === userCloserId) return true
          if(userHubspotId && e.closer_hubspot_id === userHubspotId) return true
          return false
        })
        setAllUserEvs(myEvs as TelaoEvent[])
      })
  },[isAdmin, allFetched, userCloserId, userHubspotId])

  const accRev   = useMemo(()=>allUserEvs.filter(e=>e.event_type==='sale'&&(!vf||e.vertical===vf)).reduce((s,e)=>s+(e.value??0),0),[allUserEvs,vf])
  const accCount = useMemo(()=>allUserEvs.filter(e=>e.event_type==='sale'&&(!vf||e.vertical===vf)).length,[allUserEvs,vf])

  // ── "Feito no mês" — só o mês vigente, diferente do accRev acima (que é
  // o total histórico, usado noutro contexto). Essa é a métrica que o
  // painel do consultor passa a mostrar no lugar do antigo "Acumulado".
  const monthRevUser = useMemo(() => {
    const start = monthStart()
    return allUserEvs.filter(e => e.event_type==='sale' && (!vf || e.vertical===vf) && e.occurred_at >= start)
      .reduce((s,e)=>s+(e.value??0),0)
  }, [allUserEvs, vf])
  const monthCountUser = useMemo(() => {
    const start = monthStart()
    return allUserEvs.filter(e => e.event_type==='sale' && (!vf || e.vertical===vf) && e.occurred_at >= start).length
  }, [allUserEvs, vf])

  const yesterdayBounds = dayBoundsSaoPaulo(addDaysToDateStr(todayInSaoPaulo(), -1))

  const yesterdayRev = useMemo(()=>allUserEvs.filter(e=>{
    if(e.event_type!=='sale') return false
    if(vf && e.vertical!==vf) return false
    return e.occurred_at>=yesterdayBounds.start && e.occurred_at<=yesterdayBounds.end
  }).reduce((s,e)=>s+(e.value??0),0),[allUserEvs,vf])

  const last7Days = useMemo(()=>{
    const days: {label:string;rev:number;date:Date}[] = []
    const today = todayInSaoPaulo()
    for(let i=6;i>=0;i--){
      const dateStr = addDaysToDateStr(today, -i)
      const { start, end } = dayBoundsSaoPaulo(dateStr)
      const rev=allUserEvs.filter(e=>{
        if(e.event_type!=='sale') return false
        if(vf && e.vertical!==vf) return false
        return e.occurred_at>=start && e.occurred_at<=end
      }).reduce((s,e)=>s+(e.value??0),0)
      const [dy,dm,dd] = dateStr.split('-').map(Number)
      const d = new Date(Date.UTC(dy,dm-1,dd))
      days.push({label:['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d.getUTCDay()],rev,date:d})
    }
    return days
  },[allUserEvs,vf])

  // ── Dados dos últimos dias pro admin (ontem + tendência do sparkline) ──
  // Consultor já tem isso via allUserEvs (histórico completo).
  const [recentSalesAdmin, setRecentSalesAdmin] = useState<{value:number;vertical:string;occurred_at:string}[]>([])
  useEffect(() => {
    if (!isAdmin) return
    const supabase = createBrowserClient()
    const startDate = addDaysToDateStr(todayInSaoPaulo(), -7)
    const { start } = dayBoundsSaoPaulo(startDate)
    const { end }   = dayBoundsSaoPaulo(todayInSaoPaulo())
    supabase.from('telao_events').select('value,vertical,occurred_at').eq('event_type','sale')
      .gte('occurred_at', start).lte('occurred_at', end)
      .then(({ data }) => setRecentSalesAdmin((data ?? []) as any))
  }, [isAdmin])

  const nowHourSP = hourInSaoPaulo(new Date())

  const yesterdayRevAdmin = useMemo(() =>
    recentSalesAdmin.filter(e => (!vf || e.vertical === vf) && e.occurred_at>=yesterdayBounds.start && e.occurred_at<=yesterdayBounds.end)
      .reduce((s, e) => s + (e.value || 0), 0)
  , [recentSalesAdmin, vf, yesterdayBounds])

  const yesterdaySameHourRevAdmin = useMemo(() =>
    recentSalesAdmin.filter(e => (!vf || e.vertical === vf) && e.occurred_at>=yesterdayBounds.start && e.occurred_at<=yesterdayBounds.end && hourInSaoPaulo(e.occurred_at) <= nowHourSP)
      .reduce((s, e) => s + (e.value || 0), 0)
  , [recentSalesAdmin, vf, yesterdayBounds, nowHourSP])

  // Tendência dos últimos dias, pro sparkline do Hero
  const trendAdmin = useMemo(() => {
    const today = todayInSaoPaulo()
    const days: {label:string;value:number}[] = []
    for (let i=6; i>=0; i--) {
      const dateStr = addDaysToDateStr(today, -i)
      const { start, end } = dayBoundsSaoPaulo(dateStr)
      const rev = recentSalesAdmin.filter(e => (!vf||e.vertical===vf) && e.occurred_at>=start && e.occurred_at<=end)
        .reduce((s,e)=>s+(e.value||0),0)
      const [dy,dm,dd] = dateStr.split('-').map(Number)
      const d = new Date(Date.UTC(dy,dm-1,dd))
      days.push({ label:['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][d.getUTCDay()], value:rev })
    }
    return days
  }, [recentSalesAdmin, vf])

  const trendUser = useMemo(() => last7Days.map(d => ({ label:d.label, value:d.rev })), [last7Days])

  // ── Ritmo histórico por hora ─────────────────────────────────
  // "Historicamente, que % da receita do dia já costuma estar realizada até
  // essa hora?" — em vez de dividir a meta igualmente entre horas fixas
  // (8h-18h), olha o padrão real dos últimos dias com venda. Cada dia entra
  // NORMALIZADO (% do total daquele dia, não R$ bruto), pra um dia atípico
  // (uma venda gigante de manhã, por exemplo) não distorcer a curva.
  // Ritmo histórico GERAL (sem filtrar por vertical) — usado como plano B
  // quando a vertical selecionada não tem histórico suficiente pra calcular
  // sozinha (ex: vertical que vende pouco, sem venda nos últimos 7 dias).
  // Sem isso, o termômetro simplesmente desaparecia nessas verticais.
  const historicalHourlyPaceGeral = useMemo(() => {
    if (!isAdmin) return null
    const today = todayInSaoPaulo()
    const byDay: Record<string, { value: number; hour: number }[]> = {}
    recentSalesAdmin.forEach(e => {
      const day = dateInSaoPaulo(e.occurred_at)
      if (day === today) return
      if (!byDay[day]) byDay[day] = []
      byDay[day].push({ value: e.value || 0, hour: hourInSaoPaulo(e.occurred_at) })
    })
    const curvasPorDia: number[][] = []
    Object.values(byDay).forEach(dia => {
      const total = dia.reduce((s, e) => s + e.value, 0)
      if (total <= 0) return
      const curva = Array.from({ length: 24 }, (_, h) =>
        dia.filter(e => e.hour <= h).reduce((s, e) => s + e.value, 0) / total
      )
      curvasPorDia.push(curva)
    })
    if (curvasPorDia.length === 0) return null
    return Array.from({ length: 24 }, (_, h) =>
      curvasPorDia.reduce((s, curva) => s + curva[h], 0) / curvasPorDia.length
    )
  }, [recentSalesAdmin, isAdmin])

  const historicalHourlyPace = useMemo(() => {
    if (!isAdmin) return null
    const today = todayInSaoPaulo()
    const byDay: Record<string, { value: number; hour: number }[]> = {}
    recentSalesAdmin.forEach(e => {
      if (vf && e.vertical !== vf) return
      const day = dateInSaoPaulo(e.occurred_at)
      if (day === today) return // hoje é o "presente", não entra no histórico
      if (!byDay[day]) byDay[day] = []
      byDay[day].push({ value: e.value || 0, hour: hourInSaoPaulo(e.occurred_at) })
    })
    const curvasPorDia: number[][] = []
    Object.values(byDay).forEach(dia => {
      const total = dia.reduce((s, e) => s + e.value, 0)
      if (total <= 0) return
      const curva = Array.from({ length: 24 }, (_, h) =>
        dia.filter(e => e.hour <= h).reduce((s, e) => s + e.value, 0) / total
      )
      curvasPorDia.push(curva)
    })
    if (curvasPorDia.length === 0) return historicalHourlyPaceGeral // plano B
    return Array.from({ length: 24 }, (_, h) =>
      curvasPorDia.reduce((s, curva) => s + curva[h], 0) / curvasPorDia.length
    )
  }, [recentSalesAdmin, vf, isAdmin, historicalHourlyPaceGeral])

  // Hora em que o dia "típico" costuma estar praticamente encerrado (última
  // hora em que a curva histórica ainda não saturou perto de 100%) — usada
  // pra saber quantas horas realmente restam pra reagir, em vez de sempre
  // assumir "até meia-noite".
  const endOfDayHour = useMemo(() => {
    if (!historicalHourlyPace) return 23
    for (let h = 23; h >= 0; h--) { if (historicalHourlyPace[h] < 0.98) return Math.min(h + 1, 23) }
    return 23
  }, [historicalHourlyPace])

  const horasRestantesHoje = Math.max(endOfDayHour - nowHourSP, 1)

  // Meta do dia/mês pro contexto atual (geral ou vertical selecionada) —
  // mesmo critério de busca que o GoalBar já usava, só que aqui pra
  // alimentar o termômetro e o novo placar consolidado.
  const metaDiaAtual = useMemo(() =>
    goals.find(g => g.period === 'day' && g.period_key === todayKey() && g.vertical === vf)?.target_value ?? 0
  , [goals, vf])
  const metaMesAtual = useMemo(() =>
    goals.find(g => g.period === 'month' && g.period_key === monthKey() && g.vertical === vf)?.target_value ?? 0
  , [goals, vf])

  // Receita esperada até AGORA, pelo ritmo histórico — base do termômetro.
  const expectedRevenueNow = useMemo(() => {
    if (!isAdmin || !historicalHourlyPace || metaDiaAtual <= 0) return null
    return metaDiaAtual * historicalHourlyPace[nowHourSP]
  }, [isAdmin, historicalHourlyPace, metaDiaAtual, nowHourSP])

  // ── Termômetro de ritmo PESSOAL (consultor) — mesma metodologia do
  // admin (curva histórica normalizada por dia, últimos 7 dias, hoje fora
  // do histórico), só que a fonte é allUserEvs (só as vendas dele) em vez
  // de recentSalesAdmin (vendas de todo mundo).
  const historicalHourlyPaceUser = useMemo(() => {
    if (isAdmin) return null
    const today = todayInSaoPaulo()
    const sevenDaysAgo = addDaysToDateStr(today, -7)
    const byDay: Record<string, { value: number; hour: number }[]> = {}
    allUserEvs.forEach(e => {
      if (e.event_type !== 'sale') return
      if (vf && e.vertical !== vf) return
      const day = dateInSaoPaulo(e.occurred_at)
      if (day === today || day < sevenDaysAgo) return
      if (!byDay[day]) byDay[day] = []
      byDay[day].push({ value: e.value || 0, hour: hourInSaoPaulo(e.occurred_at) })
    })
    const curvasPorDia: number[][] = []
    Object.values(byDay).forEach(dia => {
      const total = dia.reduce((s, e) => s + e.value, 0)
      if (total <= 0) return
      const curva = Array.from({ length: 24 }, (_, h) =>
        dia.filter(e => e.hour <= h).reduce((s, e) => s + e.value, 0) / total
      )
      curvasPorDia.push(curva)
    })
    if (curvasPorDia.length === 0) return null
    return Array.from({ length: 24 }, (_, h) =>
      curvasPorDia.reduce((s, curva) => s + curva[h], 0) / curvasPorDia.length
    )
  }, [allUserEvs, vf, isAdmin])

  const endOfDayHourUser = useMemo(() => {
    if (!historicalHourlyPaceUser) return 23
    for (let h = 23; h >= 0; h--) { if (historicalHourlyPaceUser[h] < 0.98) return Math.min(h + 1, 23) }
    return 23
  }, [historicalHourlyPaceUser])
  const horasRestantesHojeUser = Math.max(endOfDayHourUser - nowHourSP, 1)

  // Meta do dia pessoal = (meta mensal individual − já feito no mês) ÷ dias
  // restantes — mesma fórmula "que respira" que o useLiveData usa pra meta
  // da empresa, só que aplicada à meta individual do closer.
  const metaDiaUser = useMemo(() => {
    if (isAdmin || myMonthGoal <= 0) return 0
    const todaySP = todayInSaoPaulo()
    const [anoSP, mesSP] = todaySP.split('-').map(Number)
    const diasNoMes = new Date(anoSP, mesSP, 0).getDate()
    const diaAtual = Number(todaySP.slice(8, 10))
    const diasRestantes = Math.max(diasNoMes - diaAtual + 1, 1)
    return Math.max(myMonthGoal - monthRevUser, 0) / diasRestantes
  }, [isAdmin, myMonthGoal, monthRevUser])

  const expectedRevenueNowUser = useMemo(() => {
    if (isAdmin || !historicalHourlyPaceUser || metaDiaUser <= 0) return null
    return metaDiaUser * historicalHourlyPaceUser[nowHourSP]
  }, [isAdmin, historicalHourlyPaceUser, metaDiaUser, nowHourSP])

  // ── Top dia da semana e top horário — olha as vendas do MÊS VIGENTE do
  // usuário (não o histórico todo — isso inflava a média acima do que a
  // pessoa realmente fez no mês) e calcula a receita média por ocorrência
  // de cada dia da semana / cada hora do dia. Uma "ocorrência" é uma data
  // distinta em que aquele dia da semana (ou hora) teve pelo menos 1
  // venda — assim um único dia excepcional não distorce a média tanto
  // quanto olhar só a soma bruta.
  const dayHourAnalysis = useMemo(() => {
    if (isAdmin) return null
    const monthStartIso = monthStart()
    const sales = allUserEvs.filter(e => e.event_type === 'sale' && (!vf || e.vertical === vf) && e.occurred_at >= monthStartIso)
    const byWeekday: Record<number, { revenue: number; dates: Set<string> }> = {}
    const byHour: Record<number, { revenue: number; dates: Set<string> }> = {}
    sales.forEach(e => {
      const date = dateInSaoPaulo(e.occurred_at)
      const wd = weekdayInSaoPaulo(new Date(e.occurred_at))
      const h = hourInSaoPaulo(e.occurred_at)
      if (!byWeekday[wd]) byWeekday[wd] = { revenue: 0, dates: new Set() }
      byWeekday[wd].revenue += e.value ?? 0
      byWeekday[wd].dates.add(date)
      if (!byHour[h]) byHour[h] = { revenue: 0, dates: new Set() }
      byHour[h].revenue += e.value ?? 0
      byHour[h].dates.add(date)
    })
    const weekdayLabels = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']
    const weekdayStats = weekdayLabels.map((label, wd) => {
      const d = byWeekday[wd]
      return { weekday: wd, label, avgRevenue: d && d.dates.size>0 ? d.revenue/d.dates.size : 0, occurrences: d?.dates.size ?? 0 }
    }).sort((a,b) => b.avgRevenue - a.avgRevenue)
    const hourStats = Array.from({ length: 24 }, (_, h) => {
      const d = byHour[h]
      return { hour: h, avgRevenue: d && d.dates.size>0 ? d.revenue/d.dates.size : 0, occurrences: d?.dates.size ?? 0 }
    }).sort((a,b) => b.avgRevenue - a.avgRevenue)
    return {
      weekdayStats, hourStats,
      topWeekday: weekdayStats.find(w => w.occurrences > 0) ?? null,
      topHour: hourStats.find(h => h.occurrences > 0) ?? null,
      hasData: sales.length > 0,
    }
  }, [allUserEvs, vf, isAdmin])

  // Consultor já tem allUserEvs (todo o histórico) — calcula "mesma hora ontem" a partir dele
  const yesterdaySameHourRevUser = useMemo(() => allUserEvs.filter(e => {
    if (e.event_type!=='sale') return false
    if (vf && e.vertical!==vf) return false
    if (!(e.occurred_at>=yesterdayBounds.start && e.occurred_at<=yesterdayBounds.end)) return false
    return hourInSaoPaulo(e.occurred_at) <= nowHourSP
  }).reduce((s,e)=>s+(e.value??0),0), [allUserEvs, vf, nowHourSP])

  // Pulso na célula do heatmap quando uma venda nova chega
  const [pulseHour, setPulseHour] = useState<number|null>(null)
  useEffect(() => {
    if (!latest || latest.event_type!=='sale') return
    const h = hourInSaoPaulo(latest.occurred_at)
    setPulseHour(h)
    const t = setTimeout(() => setPulseHour(null), 700)
    return () => clearTimeout(t)
  }, [latest])


  const moneyLeftTotal = useMemo(() =>
    viewEvents.reduce((s,e) => s + eventMoneyLeftOnTable(e), 0)
  , [viewEvents])

  const streak = viewEvents.filter(e=>Date.now()-new Date(e.occurred_at).getTime()<90000).length

  // Busca PAGINADA (1000 por página): o Supabase corta em 1000 linhas e ignora o limit(999999) — um período grande vinha truncado.
  useEffect(()=>{
    if(!heroPeriod){ setRangeEvents(null); setRangeKey(null); setRangeError(false); setRangeFetching(false); return }
    let cancelled = false
    const supabase = createBrowserClient()
    setRangeFetching(true); setRangeError(false)
    ;(async()=>{
      try {
        const rows: TelaoEvent[] = []
        for(let page=0; page<200; page++){
          const from = page*1000
          const { data, error } = await supabase.from('telao_events').select('*')
            .gte('occurred_at', heroPeriod.startISO).lte('occurred_at', heroPeriod.endISO)
            .order('occurred_at', { ascending: false }).order('id', { ascending: false }).range(from, from+999)
          if(error) throw error
          const got = (data??[]) as TelaoEvent[]
          rows.push(...got)
          if(got.length < 1000) break
        }
        if(cancelled) return
        const seen = new Set<string>()
        setRangeEvents(rows.filter(e=>!seen.has(e.id) && (seen.add(e.id), true))); setRangeKey(heroPeriod.key)
      } catch {
        if(!cancelled){ setRangeError(true); setRangeEvents([]); setRangeKey(heroPeriod.key) }
      } finally { if(!cancelled) setRangeFetching(false) }
    })()
    return ()=>{ cancelled = true }
  },[heroPeriod?.key, rangeTick])  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(()=>{
    if(!latest) return
    if(vf&&latest.vertical!==vf){ clearLatest(); return }
    // Usuário comum só celebra a PRÓPRIA venda — antes, qualquer venda do
    // sistema inteiro disparava a animação no telão pessoal dele também
    // (só filtrava por vertical, nunca por dono da venda). Admin continua
    // vendo qualquer venda comemorar, sem mudança nenhuma.
    if(!isAdmin){
      const isMine = (userCloserId && latest.closer_id === userCloserId)
        || (userHubspotId && (latest as any).closer_hubspot_id === userHubspotId)
      if(!isMine){ clearLatest(); return }
    }
    setCeleb(latest); clearLatest()
  },[latest, isAdmin, userCloserId, userHubspotId])

  // Receita de hoje por escopo (geral + cada vertical), calculada direto dos
  // eventos "ao vivo" de hoje (não afetada pela aba selecionada nem por um
  // filtro de data ativo) — é isso que permite detectar QUALQUER vertical
  // batendo a meta, mesmo enquanto o painel "Geral" está sendo exibido.
  const todayRevByScope = useMemo(() => {
    const map: Record<string, number> = { geral: 0 }
    events.filter(e => e.event_type === 'sale').forEach(e => {
      map.geral += (e.value ?? 0)
      map[e.vertical] = (map[e.vertical] ?? 0) + (e.value ?? 0)
    })
    return map
  }, [events])

  // Meta do dia batida — varre TODAS as verticais + a meta geral ao mesmo
  // tempo, não só a aba que está selecionada no momento. Só dispara uma vez
  // por combinação (dia + escopo), mesmo que a receita continue subindo
  // depois de já ter cruzado a meta.
  useEffect(() => {
    if (!isAdmin || !mounted) return
    const dayGoals = goals.filter(g => g.period === 'day' && g.period_key === todayKey())
    for (const g of dayGoals) {
      if (!g.target_value || g.target_value <= 0) continue
      const scopeKey = g.vertical ?? 'geral'
      const rev = todayRevByScope[scopeKey] ?? 0
      const key = `${todayKey()}-${scopeKey}`
      if (rev >= g.target_value && !celebratedGoalsRef.current.has(key)) {
        persistCelebratedGoal(key, celebratedGoalsRef.current)
        setMetaCeleb({ vertical: g.vertical, value: rev })
        break // uma celebração de cada vez, mesmo que várias cruzem juntas
      }
    }
  }, [todayRevByScope, goals, isAdmin, mounted])

  // Meta do MÊS batida por closer individual — varre todos os closers com
  // meta cadastrada em /intel/goals, independente de quem está sendo
  // exibido no momento. Só dispara uma vez por closer por mês.
  useEffect(() => {
    if (!isAdmin || !mounted || closerMonthlyGoals.length === 0) return
    for (const g of closerMonthlyGoals) {
      if (g.goal <= 0) continue
      const rev = closerMonthRevenue[g.closerId] ?? 0
      const key = `${monthKey()}-closer-${g.closerId}`
      if (rev >= g.goal && !celebratedGoalsRef.current.has(key)) {
        persistCelebratedGoal(key, celebratedGoalsRef.current)
        setCloserGoalCeleb({ closer: byId[g.closerId] ?? null, name: g.name, value: rev })
        break
      }
    }
  }, [closerMonthRevenue, closerMonthlyGoals, isAdmin, mounted, byId])

  return (
    <div
      ref={fitRoot.ref}
      className={fitRoot.active ? 'tw-fit' : undefined}
      style={{
        background:TH.bg, minHeight:fitRoot.active?0:'100vh', height:fitRoot.active?fitRoot.height:undefined, color:TH.text,
        fontFamily:"'Space Grotesk',sans-serif", position:'relative', overflowX:'hidden',
        '--tw-card'      : TH.card,
        '--tw-border'    : TH.border,
        '--tw-text'      : TH.text,
        '--tw-muted'     : TH.muted,
        '--tw-muted-text': TH.mutedText,
        '--tw-shadow'    : isDark ? 'none' : '0 2px 12px rgba(109,40,217,.08)',
      } as React.CSSProperties}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700;900&family=JetBrains+Mono:wght@400;700&display=swap');
        *{box-sizing:border-box;}
        ::-webkit-scrollbar{width:4px;height:4px;}
        ::-webkit-scrollbar-track{background:rgba(88,28,135,.1);}
        ::-webkit-scrollbar-thumb{background:rgba(168,85,247,.4);border-radius:999px;}
        @keyframes ticker{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        @keyframes cellPulse{0%{box-shadow:0 0 0 0 ${accent}88}70%{box-shadow:0 0 0 10px ${accent}00}100%{box-shadow:0 0 0 0 ${accent}00}}
        @media(max-width:960px){.tw-main{grid-template-columns:1fr!important;}.tw-vert{grid-template-columns:repeat(2,1fr)!important;}.sd-hero-row{flex-direction:column!important;}.sd-hero-trend{width:100%!important;padding-top:8px!important;}.tw-side{position:static!important;height:auto!important;overflow:visible!important;}.tw-side .tw-feed{flex:none!important;height:360px!important;}}
        @media(max-width:640px){.tw-canais-row{grid-template-columns:1fr!important;}}
        .tw-fit{display:flex!important;flex-direction:column!important;overflow:hidden!important;}
        .tw-fit>*{flex-shrink:0;}
        .tw-fit>.tw-main{flex:1 1 0!important;min-height:0!important;overflow:hidden!important;grid-template-rows:minmax(0,1fr)!important;}
        .tw-fit .tw-side{position:static!important;height:auto!important;min-height:0!important;}
        @media(max-height:820px) and (min-width:961px){.tw-side{gap:8px!important;}.tw-side .tw-panel{padding:10px 12px!important;}.tw-side .tw-feed{min-height:110px!important;}}
      `}</style>

      <div style={{position:'fixed',inset:0,background:isDark?'radial-gradient(ellipse at 20% 50%,rgba(88,28,135,.12),transparent 50%)':'radial-gradient(ellipse at 10% 30%,rgba(139,92,246,.15),transparent 50%)',pointerEvents:'none',zIndex:0}}/>
      <div style={{position:'fixed',inset:0,backgroundImage:isDark?'radial-gradient(rgba(168,85,247,.04) 1px,transparent 1px)':'radial-gradient(rgba(109,40,217,.12) 1px,transparent 1px)',backgroundSize:'32px 32px',pointerEvents:'none',zIndex:0}}/>

      {/* Header */}
      <div style={{position:'sticky',top:0,zIndex:40,background:isDark?'rgba(10,0,21,.9)':'rgba(237,233,254,.97)',backdropFilter:'blur(24px)',borderBottom:`1px solid ${TH.border}`,boxShadow:isDark?'none':'0 2px 20px rgba(109,40,217,.1)',padding:'10px 20px'}}>
        <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',rowGap:8}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <div style={{width:7,height:7,borderRadius:'50%',background:'#22c55e',boxShadow:'0 0 8px #22c55e',animation:'pulse 2s ease-in-out infinite'}}/>
            <span style={{fontSize:10,fontWeight:900,color:'rgba(168,85,247,.7)',letterSpacing:'.16em',fontFamily:"'JetBrains Mono',monospace"}}>LIVE WALL</span>
            {vf&&<span style={{fontSize:10,fontWeight:900,color:accent,letterSpacing:'.1em',fontFamily:"'JetBrains Mono',monospace",transition:'color .3s'}}>· {VERTICALS[vf].short}</span>}
            {!isAdmin&&<span style={{fontSize:9,color:'#a898c9',fontFamily:"'JetBrains Mono',monospace"}}>· Suas vendas</span>}
          </div>

          <div style={{display:'flex',gap:5,flex:1,flexWrap:'wrap'}}>
            {(['geral',...visibleVerticals.map(v=>v.id)] as const).map((id)=>{
              const v=id==='geral'?null:VERTICALS[id as VerticalId]
              const active=id==='geral'?!vf:vf===id
              return (
                <motion.button key={id} whileTap={{scale:.96}} onClick={()=>setVf(v?v.id:null)}
                  style={{height:28,padding:'0 14px',borderRadius:8,border:`1px solid ${active?(v?.accent??'rgba(168,85,247,.5)')+'88':'rgba(255,255,255,.07)'}`,background:active?(v?.accent??'rgba(168,85,247,.5)')+'18':'transparent',color:active?(v?.accent??'#c4b5fd'):'#9d8bc4',fontSize:10,fontWeight:800,cursor:'pointer',fontFamily:"'JetBrains Mono',monospace",transition:'all .15s'}}>
                  {v?v.short:'★ GERAL'}
                </motion.button>
              )
            })}
            {streak>=3&&<motion.span initial={{scale:0}} animate={{scale:1}} style={{height:28,padding:'0 14px',borderRadius:999,background:'linear-gradient(135deg,#f97316,#f59e0b)',fontSize:10,fontWeight:900,color:'#000',display:'inline-flex',alignItems:'center'}}>🔥 STREAK ×{streak}</motion.span>}
          </div>

          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <FilterBar filter={filter} onChange={setFilter} closers={closers} events={sourceEvents} isAdmin={isAdmin} activeVertical={vf} isDark={isDark}/>
            <motion.button whileTap={{scale:.95}} onClick={()=>{ if(!audioOn){initAudio();setAudio(true)}else setAudio(false) }}
              style={{width:34,height:34,borderRadius:10,border:'1px solid rgba(168,85,247,.15)',background:audioOn?'rgba(168,85,247,.12)':'rgba(255,255,255,.02)',color:audioOn?'#c4b5fd':'#9d8bc4',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
              {audioOn?<Volume2 size={13}/>:<VolumeX size={13}/>}
            </motion.button>
            <motion.button whileTap={{scale:.95}} onClick={()=>{ refetch(); setChartTick(t=>t+1); setRangeTick(t=>t+1) }} style={{width:34,height:34,borderRadius:10,border:'1px solid rgba(168,85,247,.15)',background:'rgba(255,255,255,.02)',color:'#9d8bc4',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <RefreshCw size={13} style={{animation:(loading||rangeFetching)?'spin 1s linear infinite':'none'}}/>
            </motion.button>
            {isAdmin&&(
              <Link href="/intel/goals" style={{display:'flex',alignItems:'center',gap:5,height:34,padding:'0 12px',borderRadius:10,border:'1px solid rgba(168,85,247,.15)',background:'rgba(255,255,255,.02)',color:'#9d8bc4',fontSize:11,fontWeight:700,textDecoration:'none'}}>
                <Settings size={12}/> Meta
              </Link>
            )}
            {isAdmin&&(
              <motion.button whileTap={{scale:.95}} onClick={toggleFit} aria-pressed={fit} title={fit?'Ajustar à tela: ligado (clique para desligar)':'Ajustar à tela: desligado (clique para ligar)'}
                style={{width:34,height:34,borderRadius:10,border:`1px solid ${fit?'rgba(168,85,247,.5)':'rgba(168,85,247,.15)'}`,background:fit?'rgba(168,85,247,.14)':'rgba(255,255,255,.02)',color:fit?'#c4b5fd':'#9d8bc4',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
                {fit?<Shrink size={13}/>:<Expand size={13}/>}
              </motion.button>
            )}
            <motion.button whileTap={{scale:.95}} onClick={()=>document.documentElement.requestFullscreen?.()} style={{width:34,height:34,borderRadius:10,border:'1px solid rgba(168,85,247,.15)',background:'rgba(255,255,255,.02)',color:'#9d8bc4',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <Maximize2 size={13}/>
            </motion.button>
            <Clock isDark={isDark}/>
          </div>
        </div>
      </div>

      <div style={{position:'relative',zIndex:1}}><Ticker events={viewEvents}/></div>
      {rangeError && <div data-range-error style={{position:'relative',zIndex:1,margin:'10px 20px 0',display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',padding:'8px 12px',borderRadius:12,background:'rgba(245,158,11,.1)',border:'1px solid rgba(245,158,11,.4)',fontSize:11,color:'#fcd34d',fontFamily:"'JetBrains Mono',monospace"}}>
        ⚠ Não consegui carregar o período — a tela está vazia, não com números de hoje.
        <button type="button" onClick={()=>setRangeTick(t=>t+1)} style={{marginLeft:'auto',border:'1px solid rgba(245,158,11,.5)',background:'transparent',color:'inherit',borderRadius:8,padding:'3px 10px',fontSize:10.5,fontWeight:800,fontFamily:'inherit',cursor:'pointer'}}>Tentar de novo</button>
      </div>}

      {/* Grid principal */}
      <div className="tw-main" data-range-loading={rangeLoading?'1':'0'} style={{opacity:rangeLoading?.55:1,transition:'opacity .2s',display:'grid',gridTemplateColumns:isAdmin?'minmax(0,1fr) clamp(320px,22vw,420px)':'1fr',gap:16,padding:'16px 20px',position:'relative',zIndex:1}}>

        {/* Esquerda */}
        <FitColumn enabled={fitRoot.active} gap={12} chart={h => isAdmin ? <DailyRevenueChart sales={monthSales} todayEvents={events} vf={vf} closerKeys={filter.closerKeys} accent={accent} mounted={mounted} range={period ? { start: period.start, end: period.end } : null} rangeRows={heroPeriod ? rangeEvents : null} rangeLoading={rangeLoading} height={h}/> : null}>
          <ScoreboardHero events={viewEvents} accent={accent} vf={vf} isDark={isDark}
            yesterdayRev={isAdmin?yesterdayRevAdmin:yesterdayRev}
            yesterdaySameHourRev={isAdmin?yesterdaySameHourRevAdmin:yesterdaySameHourRevUser}
            trend={heroPeriod ? periodTrend : (isAdmin?trendAdmin:trendUser)}
            showGoals={mounted && (isAdmin || myMonthGoal>0)}
            metaDiaAtual={heroPeriod ? periodGoal : (isAdmin?metaDiaAtual:metaDiaUser)}
            metaMesAtual={isAdmin?metaMesAtual:myMonthGoal}
            mesAcumulado={isAdmin?monthRev:monthRevUser}
            expectedRevenueNow={heroPeriod ? null : (isAdmin?expectedRevenueNow:expectedRevenueNowUser)}
            horasRestantesHoje={isAdmin?horasRestantesHoje:horasRestantesHojeUser}
            periodLabel={heroPeriod?.label ?? null} periodHours={periodHours}/>

          {/* Painel acumulado — apenas consultor */}
          {!isAdmin && (
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              <div style={{display:'grid',gridTemplateColumns:`repeat(${heroPeriod?2:3},1fr)`,gap:10}}>
                <div style={{background:'rgba(255,255,255,.03)',border:'1px solid rgba(168,85,247,.2)',borderRadius:16,padding:'14px 18px',backdropFilter:'blur(8px)'}}>
                  <p style={{margin:'0 0 4px',fontSize:8,fontWeight:900,color:'rgba(168,85,247,.5)',fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.12em'}}>💰 {heroPeriod ? heroPeriod.label : 'Hoje'}{vf?` · ${VERTICALS[vf].short}`:''}</p>
                  <p style={{margin:0,fontSize:22,fontWeight:900,color:'#c4b5fd',letterSpacing:'-0.03em',fontVariantNumeric:'tabular-nums'}}>{fmtBRL(todayRev)}</p>
                  <p style={{margin:'3px 0 0',fontSize:8,color:'#a898c9',fontFamily:"'JetBrains Mono',monospace"}}>{viewEvents.filter(e=>e.event_type==='sale').length}v {heroPeriod ? 'no período' : 'hoje'}</p>
                </div>
                {!heroPeriod && (
                <div style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(168,85,247,.15)',borderRadius:16,padding:'14px 18px',backdropFilter:'blur(8px)'}}>
                  <p style={{margin:'0 0 4px',fontSize:8,fontWeight:900,color:'rgba(168,85,247,.4)',fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.12em'}}>📅 Ontem</p>
                  <p style={{margin:0,fontSize:22,fontWeight:900,color:'rgba(196,181,253,.7)',letterSpacing:'-0.03em',fontVariantNumeric:'tabular-nums'}}>{fmtBRL(yesterdayRev)}</p>
                </div>
                )}
                <div style={{background:'rgba(168,85,247,.06)',border:'1px solid rgba(168,85,247,.25)',borderRadius:16,padding:'14px 18px',backdropFilter:'blur(8px)'}}>
                  <p style={{margin:'0 0 4px',fontSize:8,fontWeight:900,color:'rgba(168,85,247,.5)',fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.12em'}}>📊 Feito no mês</p>
                  <p style={{margin:0,fontSize:22,fontWeight:900,color:'#e9d5ff',letterSpacing:'-0.03em',fontVariantNumeric:'tabular-nums'}}>{fmtBRL(monthRevUser)}</p>
                  <p style={{margin:'3px 0 0',fontSize:8,color:'#7c3aed',fontFamily:"'JetBrains Mono',monospace"}}>{monthCountUser}v no mês</p>
                </div>
              </div>
              {myMonthGoal>0 && (
                <div style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(168,85,247,.12)',borderRadius:16,padding:'14px 16px',backdropFilter:'blur(8px)'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:8}}>
                    <p style={{margin:0,fontSize:8,fontWeight:900,color:'rgba(168,85,247,.5)',fontFamily:"'JetBrains Mono',monospace",textTransform:'uppercase',letterSpacing:'.12em'}}>🎯 Meta do mês</p>
                    <p style={{margin:0,fontSize:12,fontWeight:800,fontFamily:"'JetBrains Mono',monospace"}}>
                      <span style={{color:accent}}>{fmtBRL(monthRevUser)}</span>
                      <span style={{color:isDark?'#a898c9':'#6d28d9',fontWeight:600}}> / {fmtBRL(myMonthGoal)}</span>
                    </p>
                  </div>
                  <div style={{height:12,background:isDark?'rgba(168,85,247,.12)':'rgba(139,92,246,.18)',borderRadius:999,overflow:'hidden',marginBottom:6}}>
                    <motion.div initial={{width:0}} animate={{width:`${Math.min((monthRevUser/myMonthGoal)*100,100)}%`}} transition={{duration:.9,ease:'easeOut'}}
                      style={{height:'100%',borderRadius:999,background:monthRevUser>=myMonthGoal?'linear-gradient(90deg,#22c55e,#16a34a)':`linear-gradient(90deg,${accent}77,${accent})`,boxShadow:`0 0 10px ${monthRevUser>=myMonthGoal?'#22c55e66':accent+'55'}`}}/>
                  </div>
                  <p style={{margin:0,fontSize:11,fontWeight:700,color:monthRevUser>=myMonthGoal?'#16a34a':(isDark?'#a898c9':'#6d28d9'),fontFamily:"'JetBrains Mono',monospace"}}>
                    {monthRevUser>=myMonthGoal ? '✅ META BATIDA!' : (<>Estamos em <span style={{color:accent,fontWeight:900}}>{Math.round((monthRevUser/myMonthGoal)*100)}%</span> · Faltam <span style={{color:accent,fontWeight:900}}>{fmtBRL(Math.max(myMonthGoal-monthRevUser,0))}</span></>)}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="tw-vert"><VerticalCards events={cardEvents} selected={vf} onSelect={v=>setVf(v)} isDark={isDark} verticals={visibleVerticals}/></div>

          <MoneyLeftOnTable value={moneyLeftTotal} totalRevenue={todayRev} isDark={isDark}/>

          {!isAdmin && <TopDayHourPanel analysis={dayHourAnalysis} accent={accent} isDark={isDark}/>}

          {isAdmin && (
            <div data-ritmo style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(168,85,247,.15)',borderRadius:18,padding:'12px 16px 10px',backdropFilter:'blur(8px)'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:10,marginBottom:8}}>
                <p style={{fontSize:11,fontWeight:900,color:isDark?'#c084fc':'#7c3aed',textTransform:'uppercase',letterSpacing:'.12em',margin:0,fontFamily:"'JetBrains Mono',monospace"}}>⚡ Ritmo de Vendas{heroPeriod ? ` · por hora do dia · ${heroPeriod.label}` : ''}</p>
                <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
                  {mounted && paceHighlights.bestHour && (
                    <span style={{fontSize:11,fontWeight:800,color:'#f97316',fontFamily:"'JetBrains Mono',monospace",display:'flex',alignItems:'center',gap:5}}>
                      🔥 Melhor hora: {String(paceHighlights.bestHour.hour).padStart(2,'0')}h — {fmtBRL(paceHighlights.bestHour.total)}
                    </span>
                  )}
                  {mounted && !heroPeriod && (
                    <span style={{fontSize:11,fontWeight:800,color:accent,fontFamily:"'JetBrains Mono',monospace",display:'flex',alignItems:'center',gap:5}}>
                      🚀 Ritmo atual: {fmtBRL(paceHighlights.currentHourRevenue)}/h
                    </span>
                  )}
                  {mounted && paceHighlights.outside.count>0 && (
                    <span data-pace-outside title="Vendas feitas antes das 8h ou depois das 23h: entram no total do dia, mas não nos quadrados" style={{fontSize:10,fontWeight:700,color:isDark?'#9d8bc4':'#7c3aed',fontFamily:"'JetBrains Mono',monospace",display:'flex',alignItems:'center',gap:5}}>
                      🌙 fora de {PACE_FIRST}h–{PACE_LAST}h: {paceHighlights.outside.count} {paceHighlights.outside.count===1?'venda':'vendas'} · {fmtBRL(paceHighlights.outside.total)}
                    </span>
                  )}
                </div>
              </div>
              <HourlyChart events={viewEvents} closers={closers} byHubId={byHubId} accent={accent} pulseHour={pulseHour} bestHour={paceHighlights.bestHour?.hour ?? null} isDark={isDark} allDay={!!heroPeriod}/>
            </div>
          )}

          {/* Canais (Imparáveis / Self Checkout / Embaixadores) — 3 cards numa
              linha, logo abaixo do Ritmo de Vendas, no mesmo estilo do resto
              do painel. Só admin, como antes. */}
          {isAdmin && <CanaisRow self={canais.self} ambassador={canais.ambassador} imparaveis={canais.imparaveis} accent={accent} isDark={isDark}/>}
        </FitColumn>

        {/* Direita — Feed + Ranking do Time. A altura é TRAVADA na
            tela (100vh - cabeçalho), então nada vaza pra fora: o Feed é
            quem estica/encolhe (flex 1 1 0) e os rankings ficam compactos
            (3 primeiros + bordinha do 4º, com scroll).
            Cada ranking só aparece onde faz sentido (ver showRankOAO /
            showRankR1). Em tela muito baixa, a própria coluna ganha
            scroll em vez de cortar o conteúdo. */}
        {isAdmin && <div className="tw-side" style={{display:'flex',flexDirection:'column',gap:12,position:'sticky',top:76,height:'calc(100vh - 92px)',minHeight:0,overflowY:'auto',overflowX:'hidden'}}>
          <div className="tw-feed tw-panel" style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(168,85,247,.1)',borderRadius:20,padding:'14px 16px',flex:'1 1 0',display:'flex',flexDirection:'column',overflow:'hidden',backdropFilter:'blur(8px)',minHeight:140}}>
            <p style={{fontSize:9,fontWeight:800,color:'#9d8bc4',textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 10px',fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}><span data-feed-count={viewEvents.length}>{heroPeriod ? `📋 Vendas do período · ${heroPeriod.label}` : '⚡ Feed ao vivo'} — {viewEvents.length} eventos</span></p>
            <EventFeed events={viewEvents} byId={byId} byHubId={byHubId}/>
          </div>

          {/* OAO e R1 nunca competem entre si (tickets muito diferentes). */}
          {showRankOAO && <div className="tw-panel" style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(59,130,246,.18)',borderRadius:20,padding:'14px 16px',flex:'0 1 auto',minHeight:104,display:'flex',flexDirection:'column',overflow:'hidden',backdropFilter:'blur(8px)'}}>
            <p style={{fontSize:10,fontWeight:900,color:'#60a5fa',textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 10px',fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}>🏆 Ranking do Time OAO{vf?` ${VERTICALS[vf].short}`:''}</p>
            <div data-rank-team="OAO" style={{display:'contents'}}><Ranking stats={teamStatsOAO} accent={accent} peek/></div>
          </div>}
          {showRankR1 && <div className="tw-panel" style={{background:'rgba(255,255,255,.02)',border:'1px solid rgba(139,92,246,.18)',borderRadius:20,padding:'14px 16px',flex:'0 1 auto',minHeight:104,display:'flex',flexDirection:'column',overflow:'hidden',backdropFilter:'blur(8px)'}}>
            <p style={{fontSize:10,fontWeight:900,color:'#a78bfa',textTransform:'uppercase',letterSpacing:'.1em',margin:'0 0 10px',fontFamily:"'JetBrains Mono',monospace",flexShrink:0}}>🏆 Ranking do Time R1{vf?` ${VERTICALS[vf].short}`:''}</p>
            <div data-rank-team="R1" style={{display:'contents'}}><Ranking stats={teamStatsR1} accent={accent} peek/></div>
          </div>}
        </div>}
      </div>

      <AnimatePresence mode="wait">
        {celeb&&<Celebration key={celeb.id} ev={celeb} byId={byId} byHubId={byHubId} onDone={()=>setCeleb(null)}/>}
      </AnimatePresence>
      <AnimatePresence>
        {metaCeleb&&<GoalCelebration key={`${metaCeleb.vertical}-${metaCeleb.value}`} vertical={metaCeleb.vertical} value={metaCeleb.value} onDone={()=>setMetaCeleb(null)}/>}
      </AnimatePresence>
      <AnimatePresence>
        {closerGoalCeleb&&<CloserGoalCelebration key={`${closerGoalCeleb.name}-${closerGoalCeleb.value}`} closer={closerGoalCeleb.closer} name={closerGoalCeleb.name} value={closerGoalCeleb.value} onDone={()=>setCloserGoalCeleb(null)}/>}
      </AnimatePresence>
    </div>
  )
}

export function LiveWall({ isAdmin, userCloserId, userHubspotId, userTeam }: Props) {
  return <LiveDataProvider><LiveWallInner isAdmin={isAdmin} userCloserId={userCloserId} userHubspotId={userHubspotId} userTeam={userTeam}/></LiveDataProvider>
}
