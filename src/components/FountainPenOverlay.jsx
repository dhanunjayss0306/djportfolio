import { useEffect, useRef, useState } from 'react'
import './FountainPenOverlay.css'

const SVG_NS = 'http://www.w3.org/2000/svg'

// Calibrated Stage 2 anchor points (matching public/props/points.json)
const POINTS = {
  pen: { width: 395, height: 393, nib: { x: 6.0, y: 386.0 } },
  bottle: { width: 313, height: 373, mouth: { cx: 151.7, cy: 85.5, rx: 47.5, ry: 12.5 } },
}

const INK_PALETTE_LIGHT = ['#1b2560', '#2343c4', '#ff5a36', '#1f6f54']
const INK_PALETTE_DARK = ['#e8e2d5', '#6892ff', '#ff6e4e', '#4fd1a5']
const NIB_ANGLE = -Math.PI / 4
const NIB_UX = Math.cos(NIB_ANGLE)
const NIB_UY = Math.sin(NIB_ANGLE)

function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3) }
function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 }

function smoothPathD(pts) {
  if (!pts || pts.length < 2) return ''
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5
    const my = (pts[i].y + pts[i + 1].y) * 0.5
    d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`
  }
  const last = pts[pts.length - 1]
  return d + ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`
}

function wobblyCirclePath(cx, cy, rx, ry, seed = 1) {
  const segs = 44
  const turns = 1.12
  const pts = []
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const ang = -Math.PI * 0.65 + t * Math.PI * 2 * turns
    const wob = 1 + 0.04 * Math.sin(ang * 3 + seed) + 0.025 * Math.cos(ang * 5 - seed * 1.3)
    pts.push({ x: cx + Math.cos(ang) * rx * wob, y: cy + Math.sin(ang) * ry * wob })
  }
  return smoothPathD(pts)
}

function buildThreadPath(p1, p2, seed = 0, wantLoop = true) {
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const dist = Math.hypot(dx, dy)
  if (dist < 40) return smoothPathD([p1, p2])
  const sway = Math.min(60, Math.max(16, dist * 0.12)) * (seed % 2 === 0 ? 1 : -1)
  const pts = [p1, { x: p1.x + dx * 0.28 + sway * 0.7, y: p1.y + dy * 0.28 }]
  if (wantLoop && dist > 260) {
    const mx = p1.x + dx * 0.5 + sway * 0.15
    const my = p1.y + dy * 0.5
    const lr = Math.min(22, Math.max(14, dist * 0.03))
    const dir = seed % 2 === 0 ? 1 : -1
    pts.push(
      { x: mx + dir * lr * 1.1, y: my - lr * 0.35 },
      { x: mx + dir * lr * 0.3, y: my - lr * 1.05 },
      { x: mx - dir * lr * 0.9, y: my - lr * 0.25 },
      { x: mx - dir * lr * 0.25, y: my + lr * 0.95 },
      { x: mx + dir * lr * 0.95, y: my + lr * 0.55 },
    )
  }
  pts.push({ x: p1.x + dx * 0.78 - sway * 0.45, y: p1.y + dy * 0.78 }, p2)
  return smoothPathD(pts)
}

function docRect(el) {
  const r = el.getBoundingClientRect()
  return {
    left: r.left + window.scrollX,
    right: r.right + window.scrollX,
    top: r.top + window.scrollY,
    bottom: r.bottom + window.scrollY,
    width: r.width,
    height: r.height,
    cx: r.left + window.scrollX + r.width * 0.5,
    cy: r.top + window.scrollY + r.height * 0.5,
  }
}

function textLinesRect(el) {
  const range = document.createRange()
  range.selectNodeContents(el)
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 4 && r.height > 4)
  if (!rects.length) return docRect(el)
  const last = rects[rects.length - 1]
  const lastLine = rects.filter((r) => Math.abs(r.bottom - last.bottom) < last.height * 0.45)
  const left = Math.min(...lastLine.map((r) => r.left)) + window.scrollX
  const right = Math.max(...lastLine.map((r) => r.right)) + window.scrollX
  const top = Math.min(...lastLine.map((r) => r.top)) + window.scrollY
  const bottom = Math.max(...lastLine.map((r) => r.bottom)) + window.scrollY
  return { left, right, top, bottom, width: right - left, height: bottom - top, cx: (left + right) * 0.5, cy: (top + bottom) * 0.5 }
}

// Split an element's text nodes into .fp-char spans while preserving <em>, <span>, and <br> intact!
function splitElementIntoChars(el) {
  if (!el) return []
  if (el.dataset.fpSplit === '1') {
    return Array.from(el.querySelectorAll('.fp-char'))
  }
  const origText = el.textContent.replace(/\s+/g, ' ').trim()
  if (origText) el.setAttribute('aria-label', origText)

  const chars = []
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.nodeValue
      if (!txt) return
      const frag = document.createDocumentFragment()
      const parts = txt.split(/(\s+)/)
      parts.forEach((part) => {
        if (!part) return
        if (/^\s+$/.test(part)) {
          const sp = document.createElement('span')
          sp.className = 'fp-space'
          sp.setAttribute('aria-hidden', 'true')
          sp.textContent = ' '
          frag.appendChild(sp)
        } else {
          const word = document.createElement('span')
          word.className = 'fp-word'
          word.setAttribute('aria-hidden', 'true')
          for (const ch of part) {
            const c = document.createElement('span')
            c.className = 'fp-char'
            c.textContent = ch
            word.appendChild(c)
            chars.push(c)
          }
          frag.appendChild(word)
        }
      })
      node.parentNode.replaceChild(frag, node)
    } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName !== 'BR') {
      Array.from(node.childNodes).forEach(walk)
    }
  }
  Array.from(el.childNodes).forEach(walk)
  el.dataset.fpSplit = '1'
  return chars
}

function measureLines(el) {
  const chars = splitElementIntoChars(el)
  const lines = []
  chars.forEach((span) => {
    const r = span.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return
    const cy = r.top + window.scrollY + r.height * 0.5
    let line = lines.find((l) => Math.abs(l.cy - cy) < Math.max(8, r.height * 0.55))
    if (!line) {
      line = { chars: [], left: Infinity, right: -Infinity, cy, height: r.height }
      lines.push(line)
    }
    const left = r.left + window.scrollX
    line.chars.push({ span, cx: left + r.width * 0.5 })
    line.left = Math.min(line.left, left)
    line.right = Math.max(line.right, left + r.width)
    line.height = Math.max(line.height, r.height)
  })
  lines.sort((a, b) => a.cy - b.cy)
  lines.forEach((l) => l.chars.sort((a, b) => a.cx - b.cx))
  return lines
}

function sampleWriteLoop(line, d) {
  const r = Math.min(13, Math.max(3, line.height * 0.14))
  const theta = d / (1.15 * Math.max(2, r))
  return {
    x: line.left + d - 0.45 * r * Math.sin(theta),
    y: line.cy + r * Math.cos(theta) - 0.25 * r,
  }
}

function applyWriteProgress(segs, totalLen, prog) {
  let rem = prog * totalLen
  let activePt = null
  segs.forEach((s) => {
    const lp = prog <= 0 || rem <= 0 ? 0 : rem >= s.len ? 1 : rem / s.len
    const penX = s.line.left + lp * s.len
    s.line.chars.forEach((ch) => {
      const show = prog >= 0.992 || (lp > 0.005 && (lp >= 1 || penX >= ch.cx - 3))
      ch.span.classList.toggle('is-written', show)
    })
    if (lp > 0 && lp < 1) {
      activePt = sampleWriteLoop(s.line, lp * s.len)
    }
    rem -= s.len
  })
  return activePt
}

function drawNibSeg(ctx, ax, ay, bx, by, nibLen, color) {
  const half = nibLen * 0.5
  const nx = NIB_UX * half
  const ny = NIB_UY * half
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(ax + nx, ay + ny)
  ctx.lineTo(bx + nx, by + ny)
  ctx.lineTo(bx - nx, by - ny)
  ctx.lineTo(ax - nx, ay - ny)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 1.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.lineTo(bx, by)
  ctx.stroke()
}

export default function FountainPenOverlay({ active = true, mode = 'light', pageKey = 'home' }) {
  const inkLayerRef = useRef(null)
  const doodleCanvasRef = useRef(null)
  const penWrapRef = useRef(null)
  const penImgRef = useRef(null)
  const inkDropRef = useRef(null)
  const bottleBtnRef = useRef(null)
  const rippleRef = useRef(null)
  const sealRef = useRef(null)

  const [inkIdx, setInkIdx] = useState(() => {
    try {
      const saved = Number(window.localStorage.getItem('dj-fp-ink-idx'))
      return Number.isFinite(saved) && saved >= 0 && saved < 4 ? saved : 0
    } catch {
      return 0
    }
  })
  const [hasDoodle, setHasDoodle] = useState(false)

  const palette = mode === 'dark' ? INK_PALETTE_DARK : INK_PALETTE_LIGHT
  const inkColor = palette[inkIdx % palette.length]

  const st = useRef({
    inkColor,
    pieces: [],
    savedColors: new Map(),
    totalEnd: 1,
    scrollTarget: 0,
    scrollCur: 0,
    pen: { x: 1400, y: 260, tx: 1400, ty: 260, lift: 1, tLift: 1, tilt: 0 },
    introActive: false,
    introDone: false,
    introStart: 0,
    heroEyebrowSegs: [],
    heroEyebrowLen: 0,
    heroH1Segs: [],
    heroH1Len: 0,
    navSegs: [],
    navLen: 0,
    headerEl: null,
    heroSwoosh: null,
    heroRevealEls: [],
    dipAnim: null,
    heroHover: false,
    heroPointer: { x: 0, y: 0, down: false },
    doodles: [],
    curDoodle: null,
    activeScrollPen: null,
  })

  useEffect(() => {
    st.current.inkColor = inkColor
    document.documentElement.style.setProperty('--fp-ink', inkColor)
    // Refresh already-drawn SVG ink strokes when switching light/dark theme so ink stays legible
    st.current.pieces.forEach((p) => {
      if ((p.type === 'ink' || p.type === 'thread') && p.el && p.color) {
        p.color = inkColor
        p.el.setAttribute('stroke', inkColor)
      }
    })
    if (st.current.heroSwoosh?.el) {
      st.current.heroSwoosh.color = inkColor
      st.current.heroSwoosh.el.setAttribute('stroke', inkColor)
    }
  }, [inkColor])

  const clearDoodle = () => {
    st.current.doodles = []
    st.current.curDoodle = null
    setHasDoodle(false)
    const cv = doodleCanvasRef.current
    if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height)
  }

  const triggerDip = () => {
    const btn = bottleBtnRef.current
    if (!btn) return
    const nextIdx = (inkIdx + 1) % 4
    const nextCol = palette[nextIdx]
    const wrap = btn.querySelector('.fp-bottle-img-wrap').getBoundingClientRect()
    const mouthX = wrap.left + (POINTS.bottle.mouth.cx / POINTS.bottle.width) * wrap.width
    const mouthY = wrap.top + (POINTS.bottle.mouth.cy / POINTS.bottle.height) * wrap.height

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setInkIdx(nextIdx)
      try { window.localStorage.setItem('dj-fp-ink-idx', String(nextIdx)) } catch {}
      return
    }
    if (st.current.dipAnim) return
    if (st.current.introActive) revealHeroInstantly()
    st.current.dipAnim = {
      start: performance.now(),
      fromX: st.current.pen.x,
      fromY: st.current.pen.y,
      mouthX,
      mouthY,
      nextIdx,
      nextCol,
      switched: false,
      dropped: false,
    }
  }

  function revealHeroChrome(stagger) {
    st.current.heroRevealEls.forEach((el, i) => {
      if (!el) return
      if (!stagger) el.classList.add('is-revealed')
      else window.setTimeout(() => el.classList.add('is-revealed'), i * 110)
    })
  }

  function revealHeroInstantly() {
    const s = st.current
    s.introActive = false
    s.introDone = true
    if (s.headerEl) {
      s.headerEl.classList.remove('fp-header-writing')
      s.headerEl.classList.add('fp-header-done')
      s.headerEl.style.clipPath = ''
    }
    applyWriteProgress(s.navSegs, s.navLen, 1)
    applyWriteProgress(s.heroEyebrowSegs, s.heroEyebrowLen, 1)
    applyWriteProgress(s.heroH1Segs, s.heroH1Len, 1)
    if (s.heroSwoosh) {
      s.heroSwoosh.el.style.strokeDashoffset = '0'
      s.heroSwoosh.el.setAttribute('stroke', s.heroSwoosh.color || s.inkColor)
    }
    revealHeroChrome(false)
  }

  useEffect(() => {
    if (!active) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const svg = inkLayerRef.current
    const cv = doodleCanvasRef.current
    const penWrap = penWrapRef.current
    const penImg = penImgRef.current
    if (!svg || !cv || !penWrap || !penImg) return

    if (!document.getElementById('fp-caveat-font')) {
      const link = document.createElement('link')
      link.id = 'fp-caveat-font'
      link.rel = 'stylesheet'
      link.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Inter:wght@400;500;600;700;800&display=swap'
      document.head.appendChild(link)
    }

    const s = st.current

    const heroSelectors = [
      '.hero__role',
      '.hero__intro',
      '.hero__actions',
      '.hero__top-photo',
      '.hero__portrait',
      '.hero__aside',
      '.skills-strip--hero',
      '.scroll-cue',
      '.huyml-rail',
      '.pet-widget',
      '.certificates-hero__content p',
      '.journey-hero__content p',
      '.work-page__content p',
    ]
    s.heroRevealEls = heroSelectors.map((sel) => document.querySelector(sel)).filter(Boolean)
    s.headerEl = document.querySelector('.site-header')
    if (!s.introDone && !reduced) {
      s.heroRevealEls.forEach((el) => el.classList.add('fp-reveal'))
      if (s.headerEl) {
        s.headerEl.classList.add('fp-header-writing')
        s.headerEl.style.clipPath = 'inset(0 100% 0 0)'
      }
    }

    function makePath(d, width = 2.6, col = s.inkColor) {
      const p = document.createElementNS(SVG_NS, 'path')
      p.setAttribute('d', d)
      p.setAttribute('fill', 'none')
      p.setAttribute('stroke', col)
      p.setAttribute('stroke-width', String(width))
      p.setAttribute('stroke-linecap', 'round')
      p.setAttribute('stroke-linejoin', 'round')
      svg.appendChild(p)
      const len = p.getTotalLength()
      p.style.strokeDasharray = `${len} ${len}`
      p.style.strokeDashoffset = `${len}`
      return { el: p, len }
    }

    function sizeDoodle() {
      const hero = document.getElementById('top')
      if (!hero) return
      const r = hero.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.style.top = `${r.top + window.scrollY}px`
      cv.style.left = `${r.left + window.scrollX}px`
      cv.style.width = `${r.width}px`
      cv.style.height = `${r.height}px`
      cv.width = Math.max(1, Math.round(r.width * dpr))
      cv.height = Math.max(1, Math.round(r.height * dpr))
      const ctx = cv.getContext('2d')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, r.width, r.height)
      s.doodles.forEach((stItem) => {
        for (let i = 1; i < stItem.pts.length; i++) {
          const a = stItem.pts[i - 1], b = stItem.pts[i]
          drawNibSeg(ctx, a.x, a.y, b.x, b.y, 8, stItem.color)
        }
      })
    }

    function toSegs(el) {
      const lines = measureLines(el)
      let len = 0
      const segs = lines.map((l) => {
        const lLen = Math.max(10, l.right - l.left)
        len += lLen
        return { line: l, len: lLen }
      })
      return { lines, segs, len }
    }

    function buildScene() {
      // Temporarily un-shift any fp-reveal elements so measurements are 100% pixel-exact!
      const prevReveals = Array.from(document.querySelectorAll('.fp-reveal'))
      const wasRevealed = prevReveals.map((el) => el.classList.contains('is-revealed'))
      prevReveals.forEach((el) => { el.classList.remove('fp-reveal'); el.classList.remove('is-revealed') })

      const pendingReveals = []
      function markReveal(el) {
        if (!el) return null
        pendingReveals.push(el)
        return el
      }

      s.pieces.forEach((p) => { if (p.id && p.color) s.savedColors.set(p.id, p.color) })
      svg.innerHTML = ''
      svg.style.height = '0px'
      if (sealRef.current) sealRef.current.style.top = '0px'
      const docW = document.documentElement.clientWidth
      const footerEl = document.querySelector('footer.footer')
      const rawDocH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)
      const docH = footerEl ? Math.max(rawDocH, docRect(footerEl).bottom) : rawDocH
      svg.setAttribute('viewBox', `0 0 ${docW} ${docH}`)
      svg.style.width = `${docW}px`
      svg.style.height = `${docH}px`

      // Split & measure hero eyebrow + H1 (on home) OR sub-page hero H1
      const eyebrowEl = document.querySelector('.hero__heading .eyebrow, .certificates-hero .section-label, .journey-hero .section-label, .work-page__hero .section-label')
      const heroH1 = document.querySelector('.hero__heading h1, .certificates-hero__content h1, .journey-hero__content h1, .work-page__content h1')
      const eb = toSegs(eyebrowEl)
      const hh = toSegs(heroH1)
      s.heroEyebrowSegs = eb.segs
      s.heroEyebrowLen = eb.len
      s.heroH1Segs = hh.segs
      s.heroH1Len = hh.len

      // Split top bar text links so the pen writes the header bar across the top!
      const hdr = document.querySelector('.site-header')
      s.headerEl = hdr
      if (hdr) {
        const navTargets = Array.from(hdr.querySelectorAll('.nav__link-button, .social-links a, .admin-icon'))
        const allLines = []
        let nLen = 0
        navTargets.forEach((el) => {
          const m = toSegs(el)
          m.segs.forEach((sg) => { allLines.push(sg); nLen += sg.len })
        })
        s.navSegs = allLines
        s.navLen = nLen
      }

      const lastLine = hh.lines[hh.lines.length - 1]
      const hr = lastLine
        ? { left: lastLine.left, right: lastLine.right, bottom: lastLine.cy + lastLine.height * 0.48 }
        : (heroH1 ? textLinesRect(heroH1) : { left: 200, right: 620, bottom: 380 })
      const swStart = { x: hr.left + 2, y: hr.bottom + 2 }
      const swEnd = { x: Math.min(docW - 40, hr.right + 4), y: hr.bottom + 1 }
      const swD = smoothPathD([
        swStart,
        { x: swStart.x + (swEnd.x - swStart.x) * 0.36, y: hr.bottom + 8 },
        { x: swStart.x + (swEnd.x - swStart.x) * 0.72, y: hr.bottom - 1 },
        swEnd,
        { x: swEnd.x + 12, y: hr.bottom + 8 },
      ])
      const swCol = s.savedColors.get('hero-swoosh') || s.inkColor
      const swObj = makePath(swD, 3.2, swCol)
      s.heroSwoosh = {
        el: swObj.el,
        len: swObj.len,
        color: swCol,
        startPt: { x: swStart.x, y: swStart.y },
        endPt: { x: swEnd.x + 12, y: hr.bottom + 8 },
      }
      if (s.introDone || reduced) {
        revealHeroInstantly()
      }

      const pieces = []
      let cursor = { ...s.heroSwoosh.endPt }

      function addMove(to, id) {
        const len = Math.hypot(to.x - cursor.x, to.y - cursor.y)
        pieces.push({ id, type: 'move', from: { ...cursor }, to: { ...to }, startY: cursor.y, len, budget: Math.min(12, len * 0.06) })
        cursor = { ...to }
      }
      function addInk(d, id, opts = {}) {
        const col = s.savedColors.get(id) || null
        const obj = makePath(d, opts.width || 2.6, col || s.inkColor)
        const p0 = obj.el.getPointAtLength(0)
        const p1 = obj.el.getPointAtLength(obj.len)
        const dy = Math.max(0, p1.y - p0.y)
        const dxAbs = Math.abs(p1.x - p0.x)
        const mostlyDown = dy > dxAbs * 0.8 && opts.isThread
        const budget = mostlyDown ? (dy * 0.52 + 8) : (obj.len * 0.06 + dy * 0.45)
        pieces.push({
          id,
          type: opts.isThread ? 'thread' : 'ink',
          el: obj.el,
          len: obj.len,
          color: col,
          startY: p0.y,
          endPt: { x: p1.x, y: p1.y },
          budget: Math.max(8, budget),
          onProgress: opts.onProgress || null,
        })
        cursor = { x: p1.x, y: p1.y }
      }
      function addWrite(el, id, opts = {}) {
        if (!el) return
        const measured = toSegs(el)
        if (!measured.lines.length) return
        const first = measured.lines[0]
        const last = measured.lines[measured.lines.length - 1]
        const startPt = { x: first.left, y: first.cy }
        const endPt = { x: last.right, y: last.cy }
        const factor = opts.fast ? 0.045 : 0.13
        const budget = Math.max(opts.minBudget || 20, Math.min(opts.maxBudget || 190, measured.len * factor))
        pieces.push({
          id,
          type: 'write',
          el,
          lines: measured.lines,
          segs: measured.segs,
          len: measured.len,
          startY: startPt.y,
          endPt,
          budget,
          onProgress: opts.onProgress || null,
        })
        cursor = { ...endPt }
      }

      // 1. Skills strip right under Hero: write label + tick each card!
      const skillsStrip = document.querySelector('.skills-strip--hero')
      if (skillsStrip) {
        const sLabel = skillsStrip.querySelector('.section-label')
        if (sLabel) {
          const sl = measureLines(sLabel)
          if (sl[0]) addMove({ x: sl[0].left, y: sl[0].cy }, 'm-skills-lbl')
          addWrite(sLabel, 'w-skills-lbl', { fast: true, minBudget: 20 })
        }
        skillsStrip.querySelectorAll('.glass-card').forEach((card, i) => {
          const h3 = card.querySelector('h3')
          const pEl = card.querySelector('p')
          const r = docRect(card)
          const tx = r.right - 34
          const ty = r.top + 8
          addMove({ x: tx, y: ty + 10 }, `m-skill-tick-${i}`)
          addInk(`M ${tx.toFixed(1)} ${(ty + 10).toFixed(1)} L ${(tx + 8).toFixed(1)} ${(ty + 19).toFixed(1)} L ${(tx + 24).toFixed(1)} ${(ty + 1).toFixed(1)}`, `tick-skill-${i}`, { width: 2.8 })
          if (h3) {
            const hl = measureLines(h3)
            if (hl[0]) addMove({ x: hl[0].left, y: hl[0].cy }, `m-skill-h-${i}`)
            addWrite(h3, `w-skill-h-${i}`, { fast: true, minBudget: 18 })
          }
          if (pEl) {
            const pl = measureLines(pEl)
            if (pl[0]) addMove({ x: pl[0].left, y: pl[0].cy }, `m-skill-p-${i}`)
            addWrite(pEl, `w-skill-p-${i}`, { fast: true, minBudget: 18 })
          }
        })
      }

      // 1b. Skills heading above the scrolling marquee
      const skillsMarquee = document.getElementById('skills')
      if (skillsMarquee) {
        const smLabel = skillsMarquee.querySelector('.section-label')
        const smH2 = skillsMarquee.querySelector('h2')
        if (smLabel) {
          const sml = measureLines(smLabel)
          if (sml[0]) addMove({ x: sml[0].left, y: sml[0].cy }, 'm-sm-lbl')
          addWrite(smLabel, 'w-sm-lbl', { fast: true, minBudget: 18 })
        }
        if (smH2) {
          const smh = measureLines(smH2)
          if (smh[0]) addMove({ x: smh[0].left, y: smh[0].cy }, 'm-sm-h2')
          addWrite(smH2, 'w-sm-h2', { minBudget: 34 })
          const smr = textLinesRect(smH2)
          addMove({ x: smr.left - 4, y: smr.bottom + 5 }, 'm-sm-u')
          addInk(smoothPathD([
            { x: smr.left - 4, y: smr.bottom + 5 },
            { x: smr.left + smr.width * 0.5, y: smr.bottom + 9 },
            { x: smr.right + 6, y: smr.bottom + 3 },
          ]), 'u-sm', { width: 2.8 })
        }
      }

      // 2. Work section: stacked cards ticked on mobile, looping right-side track on desktop sticky 3D carousel!
      const workSec = document.getElementById('work')
      if (workSec) {
        if (workSec.classList.contains('fp-mobile-work')) {
          const wh2 = workSec.querySelector('h2')
          if (wh2) {
            const wl = measureLines(wh2)
            if (wl[0]) addInk(buildThreadPath(cursor, { x: wl[0].left - 4, y: wl[0].cy }, 1, true), 't-mwork-h', { isThread: true, width: 2.1 })
            addWrite(wh2, 'w-mwork-h', { minBudget: 26 })
          }
          workSec.querySelectorAll('.fp-m-work-card').forEach((card, i) => {
            const r = docRect(card)
            const tx = r.right - 28
            const ty = r.top + 10
            addMove({ x: tx, y: ty + 9 }, `m-mwork-${i}`)
            addInk(`M ${tx.toFixed(1)} ${(ty + 9).toFixed(1)} L ${(tx + 7).toFixed(1)} ${(ty + 17).toFixed(1)} L ${(tx + 20).toFixed(1)} ${(ty + 2).toFixed(1)}`, `tick-mwork-${i}`, { width: 2.6 })
          })
        } else {
          const wr = docRect(workSec)
          const listEl = workSec.querySelector('.work-carousel__list')
          const listRight = listEl ? (listEl.getBoundingClientRect().right + window.scrollX) : (docW - 56)
          const marginX = Math.min(docW - 34, Math.max(docW * 0.74, listRight - 24))
          addInk(buildThreadPath(cursor, { x: marginX, y: wr.top + 80 }, 1, true), 't-to-work', { isThread: true, width: 2.3 })
          const segCount = Math.max(4, Math.round(wr.height / 720))
          for (let k = 1; k <= segCount; k++) {
            const yNext = wr.top + 80 + ((wr.height - 160) * k) / segCount
            const xNext = marginX + (k % 2 === 0 ? -18 : 12)
            addInk(buildThreadPath(cursor, { x: xNext, y: yNext }, k + 1, k % 2 === 1), `t-work-rail-${k}`, { isThread: true, width: 2.1 })
          }
        }
      }

          // Sub-page support: Certificates list, Journey timeline, My Work list
      document.querySelectorAll('.certificate-list .certificate-card, .journey-timeline .journey-step, .work-page__list .work-item').forEach((card, i) => {
        const num = card.querySelector('.work-item__number, .journey-step__year')
        const h = card.querySelector('h2')
        const p = card.querySelector('p:not(.section-label):not(.project__type)')
        if (num) {
          const nr = docRect(num)
          const rx = Math.max(24, Math.min(54, nr.width * 0.58))
          const ry = Math.max(24, Math.min(48, nr.height * 0.58))
          addInk(buildThreadPath(cursor, { x: nr.cx + Math.cos(-Math.PI * 0.65) * rx, y: nr.cy + Math.sin(-Math.PI * 0.65) * ry }, 40 + i, false), `t-sub-n-${i}`, { isThread: true, width: 2.1 })
          addInk(wobblyCirclePath(nr.cx, nr.cy, rx, ry, i + 2.1), `c-sub-n-${i}`, { width: 2.6 })
        } else {
          const r = docRect(card)
          const tx = r.right - 34, ty = r.top - 8
          addMove({ x: tx, y: ty + 10 }, `m-sub-t-${i}`)
          addInk(`M ${tx.toFixed(1)} ${(ty + 10).toFixed(1)} L ${(tx + 8).toFixed(1)} ${(ty + 19).toFixed(1)} L ${(tx + 24).toFixed(1)} ${(ty + 1).toFixed(1)}`, `tick-sub-${i}`, { width: 2.9 })
        }
        if (h) {
          const hl = measureLines(h)
          if (hl[0]) addMove({ x: hl[0].left, y: hl[0].cy }, `m-sub-h-${i}`)
          addWrite(h, `w-sub-h-${i}`, { minBudget: 24 })
        }
        if (p) {
          const pl = measureLines(p)
          if (pl[0]) addMove({ x: pl[0].left, y: pl[0].cy }, `m-sub-p-${i}`)
          addWrite(p, `w-sub-p-${i}`, { fast: true, minBudget: 18, maxBudget: 80 })
        }
      })

      // 3. Key Milestones & Wins (5 cards): label → heading → underline → circle number → reveal card + write title!
      const msSec = document.getElementById('milestones')
      if (msSec) {
        const mLabel = msSec.querySelector('.section-label')
        if (mLabel) {
          const mll = measureLines(mLabel)
          if (mll[0]) addInk(buildThreadPath(cursor, { x: mll[0].left - 6, y: mll[0].cy }, 10, true), 't-ms-lbl', { isThread: true, width: 2.3 })
          addWrite(mLabel, 'w-ms-lbl', { fast: true, minBudget: 20 })
        }
        const mh2 = msSec.querySelector('h2')
        if (mh2) {
          const ml = measureLines(mh2)
          if (ml[0]) addMove({ x: ml[0].left, y: ml[0].cy }, 'm-ms-h2')
          addWrite(mh2, 'w-ms', { minBudget: 44 })
          const mr = textLinesRect(mh2)
          addMove({ x: mr.left - 4, y: mr.bottom + 5 }, 'm-ms-u')
          addInk(smoothPathD([
            { x: mr.left - 4, y: mr.bottom + 5 },
            { x: mr.left + mr.width * 0.5, y: mr.bottom + 9 },
            { x: mr.right + 6, y: mr.bottom + 3 },
          ]), 'u-ms', { width: 2.8 })
        }
        msSec.querySelectorAll('.km-card').forEach((card, i) => {
          markReveal(card)
          const numEl = card.querySelector('.km-card__num')
          if (numEl) {
            const nr = docRect(numEl)
            const rx = Math.max(22, nr.width * 0.72)
            const ry = Math.max(22, nr.height * 0.78)
            addMove({ x: nr.cx + Math.cos(-Math.PI * 0.65) * rx, y: nr.cy + Math.sin(-Math.PI * 0.65) * ry }, `m-ms-n-${i}`)
            addInk(wobblyCirclePath(nr.cx, nr.cy, rx, ry, i + 1.5), `c-ms-n-${i}`, {
              width: 2.6,
              onProgress: (p) => card.classList.toggle('is-revealed', p > 0.08),
            })
          } else {
            const r = docRect(card)
            const tx = r.right - 34, ty = r.top - 8
            addMove({ x: tx, y: ty + 10 }, `m-ms-c-${i}`)
            addInk(`M ${tx.toFixed(1)} ${(ty + 10).toFixed(1)} L ${(tx + 8).toFixed(1)} ${(ty + 19).toFixed(1)} L ${(tx + 24).toFixed(1)} ${(ty + 1).toFixed(1)}`, `tick-ms-${i}`, {
              width: 2.9,
              onProgress: (p) => card.classList.toggle('is-revealed', p > 0.08),
            })
          }
          const h3 = card.querySelector('.km-card__title')
          if (h3) {
            const hl = measureLines(h3)
            if (hl[0]) addMove({ x: hl[0].left, y: hl[0].cy }, `m-ms-h3-${i}`)
            addWrite(h3, `w-ms-h3-${i}`, { fast: true, minBudget: 20 })
          }
        })
      }

      // 4. My Journey: label → heading → underline → intro written → each step: circle number → write title → write copy (photo/link fade in)!
      const journeySec = document.getElementById('home-journey')
      if (journeySec) {
        const jLabel = journeySec.querySelector('.section-label')
        if (jLabel) {
          const jll = measureLines(jLabel)
          if (jll[0]) addInk(buildThreadPath(cursor, { x: jll[0].left - 6, y: jll[0].cy }, 18, true), 't-j-lbl', { isThread: true, width: 2.3 })
          addWrite(jLabel, 'w-j-lbl', { fast: true, minBudget: 20 })
        }
        const jh2 = journeySec.querySelector('h2')
        if (jh2) {
          const jl = measureLines(jh2)
          if (jl[0]) addMove({ x: jl[0].left, y: jl[0].cy }, 'm-j-h2')
          addWrite(jh2, 'w-journey', { minBudget: 40 })
          const jr = textLinesRect(jh2)
          addMove({ x: jr.left - 4, y: jr.bottom + 5 }, 'm-journey-u')
          addInk(smoothPathD([
            { x: jr.left - 4, y: jr.bottom + 5 },
            { x: jr.left + jr.width * 0.5, y: jr.bottom + 9 },
            { x: jr.right + 6, y: jr.bottom + 3 },
          ]), 'u-journey', { width: 2.8 })
        }
        const jIntro = journeySec.querySelector('.home-journey__intro')
        if (jIntro) {
          const il = measureLines(jIntro)
          if (il[0]) addMove({ x: il[0].left, y: il[0].cy }, 'm-j-intro')
          addWrite(jIntro, 'w-j-intro', { fast: true, minBudget: 28, maxBudget: 95 })
        }
        journeySec.querySelectorAll('.home-journey__step').forEach((step, i) => {
          const numEl = step.querySelector('.home-journey__number')
          const titleEl = step.querySelector('h3')
          const pEl = step.querySelector('p')
          const linkEl = markReveal(step.querySelector('a'))
          const imgEl = markReveal(step.querySelector('img'))
          if (numEl) {
            const nr = docRect(numEl)
            const rx = Math.max(24, nr.width * 0.62)
            const ry = Math.max(24, nr.height * 0.68)
            const start = { x: nr.cx + Math.cos(-Math.PI * 0.65) * rx, y: nr.cy + Math.sin(-Math.PI * 0.65) * ry }
            addInk(buildThreadPath(cursor, start, 21 + i, false), `t-jnum-${i}`, { isThread: true, width: 2.2 })
            addInk(wobblyCirclePath(nr.cx, nr.cy, rx, ry, i + 1.3), `c-jnum-${i}`, { width: 2.7 })
          }
          if (titleEl) {
            const tl = measureLines(titleEl)
            if (tl[0]) addMove({ x: tl[0].left, y: tl[0].cy }, `m-jtitle-${i}`)
            addWrite(titleEl, `w-jtitle-${i}`, {
              minBudget: 28,
              onProgress: (p) => {
                if (imgEl) imgEl.classList.toggle('is-revealed', p >= 0.35)
                if (linkEl) linkEl.classList.toggle('is-revealed', p >= 0.6)
              },
            })
          }
          if (pEl) {
            const pl = measureLines(pEl)
            if (pl[0]) addMove({ x: pl[0].left, y: pl[0].cy }, `m-jp-${i}`)
            addWrite(pEl, `w-jp-${i}`, { fast: true, minBudget: 22, maxBudget: 95 })
          }
        })
      }

      // 5. Contact section: label → heading → write every form label & reveal every field + Send button sequentially!
      const contactSec = document.querySelector('section.contact-section')
      if (contactSec) {
        const cLbl = contactSec.querySelector('.section-label')
        if (cLbl) {
          const cll = measureLines(cLbl)
          if (cll[0]) addInk(buildThreadPath(cursor, { x: cll[0].left - 6, y: cll[0].cy }, 26, true), 't-contact-lbl', { isThread: true, width: 2.3 })
          addWrite(cLbl, 'w-contact-lbl', { fast: true, minBudget: 20 })
        }
        const ch = contactSec.querySelector('h2')
        if (ch) {
          const cl = measureLines(ch)
          if (cl[0]) addMove({ x: cl[0].left, y: cl[0].cy }, 'm-contact-h2')
          addWrite(ch, 'w-contact-sec', { minBudget: 40 })
        }
        const form = contactSec.querySelector('form.contact-form')
        if (form) {
          form.querySelectorAll('label').forEach((lbl, i) => {
            const span = lbl.querySelector('span')
            const input = markReveal(lbl.querySelector('input, select, textarea'))
            if (span) {
              const sl = measureLines(span)
              if (sl[0]) addMove({ x: sl[0].left, y: sl[0].cy }, `m-cf-l-${i}`)
              addWrite(span, `w-cf-l-${i}`, {
                fast: true,
                minBudget: 18,
                onProgress: (p) => { if (input) input.classList.toggle('is-revealed', p >= 0.45) },
              })
            } else if (input) {
              input.classList.add('is-revealed')
            }
          })
          const submitBtn = markReveal(form.querySelector('button[type="submit"], .admin-submit'))
          if (submitBtn) {
            const br = docRect(submitBtn)
            addMove({ x: br.left, y: br.cy }, 'm-cf-btn')
            addInk(smoothPathD([
              { x: br.left - 4, y: br.bottom + 5 },
              { x: br.left + br.width * 0.5, y: br.bottom + 8 },
              { x: br.right + 4, y: br.bottom + 4 },
            ]), 'u-cf-btn', {
              width: 2.5,
              onProgress: (p) => submitBtn.classList.toggle('is-revealed', p > 0.08),
            })
          }
        }
      }

      // 6. Footer: heading written → underline → arrow → email written & circled → heart → wax seal stamp!
      const footerH2 = document.querySelector('.footer h2')
      const footerEmail = document.querySelector('.footer__email')
      if (footerEmail) {
        if (footerH2) {
          const fl = measureLines(footerH2)
          if (fl[0]) addInk(buildThreadPath(cursor, { x: fl[0].left - 6, y: fl[0].cy }, 31, true), 't-footer', { isThread: true, width: 2.4 })
          addWrite(footerH2, 'w-footer', { minBudget: 44 })
          const fr = textLinesRect(footerH2)
          addMove({ x: fr.left - 2, y: fr.bottom + 6 }, 'm-footer-u')
          addInk(smoothPathD([
            { x: fr.left - 2, y: fr.bottom + 6 },
            { x: fr.left + fr.width * 0.5, y: fr.bottom + 11 },
            { x: fr.right + 6, y: fr.bottom + 4 },
          ]), 'u-footer', { width: 2.8 })
        }
        const er = textLinesRect(footerEmail)
        const arrowEnd = { x: er.cx, y: er.top - 12 }
        const aD = `M ${cursor.x.toFixed(1)} ${cursor.y.toFixed(1)} C ${(cursor.x + 26).toFixed(1)} ${(cursor.y + 24).toFixed(1)}, ${(arrowEnd.x + 26).toFixed(1)} ${(arrowEnd.y - 26).toFixed(1)}, ${arrowEnd.x.toFixed(1)} ${arrowEnd.y.toFixed(1)}`
        addInk(aD, 'a-footer', { width: 2.5 })
        addMove({ x: arrowEnd.x - 8, y: arrowEnd.y - 9 }, 'm-a-head')
        addInk(`M ${(arrowEnd.x - 8).toFixed(1)} ${(arrowEnd.y - 9).toFixed(1)} L ${arrowEnd.x.toFixed(1)} ${arrowEnd.y.toFixed(1)} L ${(arrowEnd.x + 10).toFixed(1)} ${(arrowEnd.y - 8).toFixed(1)}`, 'a-footer-head', { width: 2.5 })

        const elLines = measureLines(footerEmail)
        if (elLines[0]) addMove({ x: elLines[0].left, y: elLines[0].cy }, 'm-email-w')
        addWrite(footerEmail, 'w-email', { fast: true, minBudget: 24 })

        const crx = er.width * 0.5 + 20
        const cry = er.height * 0.5 + 14
        addMove({ x: er.cx + Math.cos(-Math.PI * 0.65) * crx, y: er.cy + Math.sin(-Math.PI * 0.65) * cry }, 'm-email-circ')
        addInk(wobblyCirclePath(er.cx, er.cy, crx, cry, 4.1), 'c-email', { width: 2.7 })

        const hx = Math.min(docW - 110, er.right + 46)
        const hy = er.cy
        addMove({ x: hx, y: hy + 11 }, 'm-heart')
        addInk(`M ${hx.toFixed(1)} ${(hy + 11).toFixed(1)} C ${(hx - 17).toFixed(1)} ${(hy - 1).toFixed(1)}, ${(hx - 15).toFixed(1)} ${(hy - 15).toFixed(1)}, ${hx.toFixed(1)} ${(hy - 5).toFixed(1)} C ${(hx + 15).toFixed(1)} ${(hy - 15).toFixed(1)}, ${(hx + 17).toFixed(1)} ${(hy - 1).toFixed(1)}, ${hx.toFixed(1)} ${(hy + 11).toFixed(1)}`, 'heart-footer', {
          width: 2.7,
          onProgress: (p) => {
            if (sealRef.current) sealRef.current.classList.toggle('is-stamped', p >= 0.9)
          },
        })
        if (sealRef.current) {
          sealRef.current.style.left = `${Math.min(docW - 46, hx + 62)}px`
          sealRef.current.style.top = `${hy + 2}px`
        }
      }

      // Restore hero & scroll reveal classes cleanly
      prevReveals.forEach((el, idx) => {
        el.classList.add('fp-reveal')
        if (wasRevealed[idx] || reduced) el.classList.add('is-revealed')
      })
      pendingReveals.forEach((el) => {
        el.classList.add('fp-reveal')
        if (reduced) el.classList.add('is-revealed')
      })

      // Lay pieces onto virtual timeline
      let prevEnd = 0
      pieces.forEach((p) => {
        const start = Math.max(prevEnd, p.startY - 60)
        p.vStart = start
        p.vEnd = start + p.budget
        prevEnd = p.vEnd
      })
      s.pieces = pieces
      s.totalEnd = Math.max(1, prevEnd)

      if (reduced) {
        applyPieces(s.totalEnd + 100)
        if (sealRef.current) sealRef.current.classList.add('is-stamped')
      } else {
        applyPieces(s.scrollCur)
      }
    }

    function applyPieces(pos) {
      let penPt = null
      let penLift = true
      let lastFin = null
      for (let i = 0; i < s.pieces.length; i++) {
        const p = s.pieces[i]
        const prog = pos <= p.vStart ? 0 : pos >= p.vEnd ? 1 : (pos - p.vStart) / (p.vEnd - p.vStart)
        if (prog > 0 && !p.color && (p.type === 'ink' || p.type === 'thread')) {
          p.color = s.inkColor
          p.el.setAttribute('stroke', p.color)
        }
        if (p.type === 'ink' || p.type === 'thread') {
          p.el.style.strokeDashoffset = `${(1 - prog) * p.len}`
          if (p.onProgress) p.onProgress(prog)
          if (prog > 0 && prog < 1) {
            const pt = p.el.getPointAtLength(prog * p.len)
            penPt = { x: pt.x, y: pt.y }
            penLift = false
          } else if (prog >= 1) {
            lastFin = p.endPt
          }
        } else if (p.type === 'write') {
          if (p.onProgress) p.onProgress(prog)
          const pt = applyWriteProgress(p.segs, p.len, prog)
          if (prog > 0 && prog < 1 && pt) {
            penPt = pt
            penLift = false
          } else if (prog >= 1) {
            lastFin = p.endPt
          }
        } else if (p.type === 'move') {
          if (prog > 0 && prog < 1) {
            penPt = {
              x: p.from.x + (p.to.x - p.from.x) * prog,
              y: p.from.y + (p.to.y - p.from.y) * prog - Math.sin(prog * Math.PI) * 18,
            }
            penLift = true
          } else if (prog >= 1) {
            lastFin = p.to
          }
        }
      }
      if (penPt) {
        s.activeScrollPen = { x: penPt.x - window.scrollX, y: penPt.y - window.scrollY, lift: penLift }
      } else if (lastFin && pos > 0) {
        s.activeScrollPen = { x: lastFin.x - window.scrollX, y: lastFin.y - window.scrollY, lift: true }
      } else {
        s.activeScrollPen = null
      }
    }

    function computeTarget() {
      const sy = window.scrollY
      if (sy < 2) return 0
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      const tail = s.totalEnd - (maxScroll - 20 - sy) * 2.5
      return Math.max(sy + window.innerHeight * 0.62, tail)
    }

    function updatePen() {
      const p = s.pen
      const dx = p.tx - p.x
      const dy = p.ty - p.y
      p.x += dx * 0.52
      p.y += dy * 0.52
      p.lift += (p.tLift - p.lift) * 0.28
      const targetTilt = Math.max(-9, Math.min(9, dx * 0.16))
      p.tilt += (targetTilt - p.tilt) * 0.25

      const w = penWrap.getBoundingClientRect().width || 168
      const h = w * (POINTS.pen.height / POINTS.pen.width)
      const nibX = (POINTS.pen.nib.x / POINTS.pen.width) * w
      const nibY = (POINTS.pen.nib.y / POINTS.pen.height) * h
      const liftY = -12 * p.lift
      const scale = 1 + 0.03 * p.lift

      penWrap.style.transformOrigin = `${nibX}px ${nibY}px`
      penWrap.style.transform = `translate3d(${p.x - nibX}px, ${p.y - nibY + liftY}px, 0) rotate(${p.tilt.toFixed(2)}deg) scale(${scale.toFixed(3)})`
      penImg.style.filter = `drop-shadow(${(2 + 12 * p.lift).toFixed(1)}px ${(4 + 18 * p.lift).toFixed(1)}px ${(2 + 10 * p.lift).toFixed(1)}px rgba(0,0,0,${(0.36 - 0.14 * p.lift).toFixed(2)}))`
    }

    const onPointerMove = (e) => {
      if (e.pointerType === 'touch' || reduced || s.introActive || s.dipAnim) return
      const hero = document.getElementById('top')
      if (!hero) return
      const r = hero.getBoundingClientRect()
      const inHero = e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right
      s.heroHover = inHero
      s.heroPointer.x = e.clientX
      s.heroPointer.y = e.clientY
      if (s.curDoodle && inHero) {
        const nx = e.clientX - r.left
        const ny = e.clientY - r.top
        const prev = s.curDoodle.pts[s.curDoodle.pts.length - 1]
        if (Math.hypot(nx - prev.x, ny - prev.y) >= 1.5) {
          s.curDoodle.pts.push({ x: nx, y: ny })
          drawNibSeg(cv.getContext('2d'), prev.x, prev.y, nx, ny, 8, s.curDoodle.color)
        }
      }
    }
    const onPointerDown = (e) => {
      if (e.pointerType === 'touch' || e.button !== 0 || reduced || s.introActive || s.dipAnim) return
      if (e.target.closest('a, button, input, textarea, select, .modal, .work-detail, .fp-bottle-btn')) return
      const hero = document.getElementById('top')
      if (!hero) return
      const r = hero.getBoundingClientRect()
      if (e.clientY < r.top || e.clientY > r.bottom) return
      s.curDoodle = { color: s.inkColor, pts: [{ x: e.clientX - r.left, y: e.clientY - r.top }] }
      s.doodles.push(s.curDoodle)
      s.heroPointer.down = true
      setHasDoodle(true)
    }
    const onPointerUp = () => { s.curDoodle = null; s.heroPointer.down = false }
    const onScroll = () => {
      if (s.introActive && window.scrollY > 4) revealHeroInstantly()
      s.scrollTarget = computeTarget()
    }

    let resizeTimer = 0
    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(() => { sizeDoodle(); buildScene(); s.scrollTarget = computeTarget() }, 160)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)

    sizeDoodle()
    buildScene()

    const settleTimer = window.setTimeout(() => { sizeDoodle(); buildScene() }, 450)
    const lateTimer = window.setTimeout(() => { sizeDoodle(); buildScene() }, 1600)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { sizeDoodle(); buildScene() })
    }

    let raf = 0
    const loop = (now) => {
      if (!reduced) {
        penWrap.classList.add('is-visible')

        if (!s.introDone && !s.introActive) {
          s.introActive = true
          s.introStart = now
          s.pen.x = window.innerWidth + 110
          s.pen.y = 180
        }

        if (s.dipAnim) {
          const d = s.dipAnim
          const dt = (now - d.start) / 1000
          if (dt < 0.42) {
            const p = easeInOutQuad(dt / 0.42)
            s.pen.tx = d.fromX + (d.mouthX - d.fromX) * p
            s.pen.ty = d.fromY + (d.mouthY - 22 - d.fromY) * p - Math.sin(p * Math.PI) * 30
            s.pen.tLift = 1
          } else if (dt < 0.68) {
            const p = easeInOutQuad((dt - 0.42) / 0.26)
            s.pen.tx = d.mouthX
            s.pen.ty = d.mouthY - 22 + 30 * p
            s.pen.tLift = 0
            if (p > 0.7 && !d.switched) {
              d.switched = true
              setInkIdx(d.nextIdx)
              try { window.localStorage.setItem('dj-fp-ink-idx', String(d.nextIdx)) } catch {}
              if (rippleRef.current) {
                rippleRef.current.classList.remove('is-active')
                void rippleRef.current.getBBox()
                rippleRef.current.classList.add('is-active')
              }
            }
          } else if (dt < 0.98) {
            const p = easeInOutQuad((dt - 0.68) / 0.30)
            s.pen.tx = d.mouthX
            s.pen.ty = d.mouthY + 8 - 42 * p
            s.pen.tLift = 1
            if (p > 0.5 && !d.dropped && inkDropRef.current) {
              d.dropped = true
              const drop = inkDropRef.current
              drop.style.background = d.nextCol
              drop.style.left = `${d.mouthX}px`
              drop.style.top = `${d.mouthY - 12}px`
              drop.style.opacity = '1'
              drop.animate([
                { transform: 'translate(-50%, -50%) scale(0.8)', opacity: 1 },
                { transform: 'translate(-50%, 30px) scale(1.05)', opacity: 0 },
              ], { duration: 480, easing: 'cubic-bezier(0.5, 0, 1, 0.8)' })
              window.setTimeout(() => { drop.style.opacity = '0' }, 490)
            }
          } else if (dt < 1.38) {
            const p = easeInOutQuad((dt - 0.98) / 0.40)
            s.pen.tx = d.mouthX + (d.fromX - d.mouthX) * p
            s.pen.ty = d.mouthY - 34 + (d.fromY - (d.mouthY - 34)) * p - Math.sin(p * Math.PI) * 26
            s.pen.tLift = 1
          } else {
            s.dipAnim = null
          }
        } else if (s.introActive && s.heroSwoosh) {
          const dt = (now - s.introStart) / 1000
          const eb0 = s.heroEyebrowSegs[0]?.line
          const hh0 = s.heroH1Segs[0]?.line
          const hhLast = s.heroH1Segs[s.heroH1Segs.length - 1]?.line
          const ebStart = eb0 ? { x: eb0.left - window.scrollX, y: eb0.cy - window.scrollY } : { x: window.innerWidth * 0.4, y: 180 }
          const hhStart = hh0 ? { x: hh0.left - window.scrollX, y: hh0.cy - window.scrollY } : { x: window.innerWidth * 0.3, y: 260 }
          const hhEnd = hhLast ? { x: hhLast.right - window.scrollX, y: hhLast.cy - window.scrollY } : { x: window.innerWidth * 0.6, y: 400 }
          const swStart = { x: s.heroSwoosh.startPt.x - window.scrollX, y: s.heroSwoosh.startPt.y - window.scrollY }
          const hdrRect = s.headerEl ? s.headerEl.getBoundingClientRect() : { top: 0, height: 68, left: 0, width: window.innerWidth }
          const hdrY = hdrRect.top + hdrRect.height * 0.52

          if (dt < 0.48) {
            // Glide in across blank white page to the start of the top bar
            const p = easeOutCubic(dt / 0.48)
            const sx = window.innerWidth + 110, sy = hdrY + 24
            s.pen.tx = sx + (24 - sx) * p
            s.pen.ty = sy + (hdrY - sy) * p - Math.sin(p * Math.PI) * 18
            s.pen.tLift = 1
          } else if (dt < 1.38) {
            // Sweep across top bar — draws the bar left-to-right AND writes every link!
            const p = (dt - 0.48) / 0.90
            if (s.headerEl) {
              s.headerEl.style.clipPath = `inset(0 ${((1 - p) * 100).toFixed(1)}% 0 0)`
            }
            applyWriteProgress(s.navSegs, s.navLen, p)
            const px = 24 + (hdrRect.width - 48) * p
            s.pen.tx = px
            s.pen.ty = hdrY + Math.sin(p * Math.PI * 10) * 5
            s.pen.tLift = 0
          } else if (dt < 1.66) {
            // Finish top bar & lift down to eyebrow
            if (s.headerEl) {
              s.headerEl.classList.remove('fp-header-writing')
              s.headerEl.classList.add('fp-header-done')
              s.headerEl.style.clipPath = ''
            }
            applyWriteProgress(s.navSegs, s.navLen, 1)
            const p = easeInOutQuad((dt - 1.38) / 0.28)
            const fx = hdrRect.width - 36
            s.pen.tx = fx + (ebStart.x - fx) * p
            s.pen.ty = hdrY + (ebStart.y - hdrY) * p - Math.sin(p * Math.PI) * 22
            s.pen.tLift = 1
          } else if (dt < 2.25) {
            const p = (dt - 1.66) / 0.59
            const pt = applyWriteProgress(s.heroEyebrowSegs, s.heroEyebrowLen, p)
            if (pt) { s.pen.tx = pt.x - window.scrollX; s.pen.ty = pt.y - window.scrollY; s.pen.tLift = 0 }
          } else if (dt < 2.50) {
            applyWriteProgress(s.heroEyebrowSegs, s.heroEyebrowLen, 1)
            const p = easeInOutQuad((dt - 2.25) / 0.25)
            const ebEnd = eb0 ? { x: eb0.right - window.scrollX, y: eb0.cy - window.scrollY } : ebStart
            s.pen.tx = ebEnd.x + (hhStart.x - ebEnd.x) * p
            s.pen.ty = ebEnd.y + (hhStart.y - ebEnd.y) * p - Math.sin(p * Math.PI) * 22
            s.pen.tLift = 1
          } else if (dt < 4.10) {
            const p = (dt - 2.50) / 1.60
            const pt = applyWriteProgress(s.heroH1Segs, s.heroH1Len, p)
            if (pt) { s.pen.tx = pt.x - window.scrollX; s.pen.ty = pt.y - window.scrollY; s.pen.tLift = 0 }
          } else if (dt < 4.32) {
            applyWriteProgress(s.heroH1Segs, s.heroH1Len, 1)
            const p = easeInOutQuad((dt - 4.10) / 0.22)
            s.pen.tx = hhEnd.x + (swStart.x - hhEnd.x) * p
            s.pen.ty = hhEnd.y + (swStart.y - hhEnd.y) * p - Math.sin(p * Math.PI) * 20
            s.pen.tLift = 1
          } else if (dt < 5.05) {
            const p = easeInOutQuad((dt - 4.32) / 0.73)
            s.heroSwoosh.el.style.strokeDashoffset = `${(1 - p) * s.heroSwoosh.len}`
            const pt = s.heroSwoosh.el.getPointAtLength(p * s.heroSwoosh.len)
            s.pen.tx = pt.x - window.scrollX
            s.pen.ty = pt.y - window.scrollY
            s.pen.tLift = 0
          } else {
            s.heroSwoosh.el.style.strokeDashoffset = '0'
            s.introActive = false
            s.introDone = true
            revealHeroChrome(true)
            s.pen.tx = s.heroSwoosh.endPt.x - window.scrollX
            s.pen.ty = s.heroSwoosh.endPt.y - window.scrollY
            s.pen.tLift = 1
          }
        } else {
          // Snappy 26% catch-up easing so the pen keeps right up with scrolling while writing every letter!
          s.scrollTarget = computeTarget()
          const diff = s.scrollTarget - s.scrollCur
          s.scrollCur = Math.abs(diff) > 0.25 ? s.scrollCur + diff * 0.26 : s.scrollTarget
          applyPieces(s.scrollCur)

          // During sticky WorkCarousel, gently place pen nib right beside the active right-side project matter!
          const workEl = document.getElementById('work')
          const wr = workEl ? workEl.getBoundingClientRect() : null
          const inStickyWork = wr && wr.top <= 10 && wr.bottom >= window.innerHeight - 10
          const focusedBtn = inStickyWork ? workEl.querySelector('.work-carousel__list button.is-focused .work-list__title') : null
          if (focusedBtn) {
            const br = focusedBtn.getBoundingClientRect()
            s.pen.tx = Math.min(window.innerWidth - 36, br.right + 14)
            s.pen.ty = br.top + br.height * 0.55
            s.pen.tLift = 0
          } else if (window.scrollY < 16 && s.heroHover) {
            s.pen.tx = s.heroPointer.x
            s.pen.ty = s.heroPointer.y
            s.pen.tLift = s.heroPointer.down ? 0 : 1
          } else if (s.activeScrollPen) {
            s.pen.tx = s.activeScrollPen.x
            s.pen.ty = s.activeScrollPen.y
            s.pen.tLift = s.activeScrollPen.lift ? 1 : 0
          } else if (s.heroSwoosh && window.scrollY < 16) {
            s.pen.tx = s.heroSwoosh.endPt.x - window.scrollX
            s.pen.ty = s.heroSwoosh.endPt.y - window.scrollY
            s.pen.tLift = 1
          }
        }
        updatePen()
      }
      raf = window.requestAnimationFrame(loop)
    }
    raf = window.requestAnimationFrame(loop)

    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(settleTimer)
      window.clearTimeout(lateTimer)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    }
  }, [active, pageKey])

  if (!active) return null

  return (
    <>
      <svg className="fp-ink-layer" ref={inkLayerRef} aria-hidden="true" xmlns="http://www.w3.org/2000/svg" />
      <canvas className="fp-doodle-canvas" ref={doodleCanvasRef} aria-hidden="true" />
      <img
        className="fp-wax-seal"
        ref={sealRef}
        src={`${import.meta.env.BASE_URL}props/seal.png`}
        alt=""
        width="299"
        height="300"
        aria-hidden="true"
        draggable="false"
      />
      <div className="fp-pen-wrap" ref={penWrapRef} aria-hidden="true">
        <img
          className="fp-pen-img"
          ref={penImgRef}
          src={`${import.meta.env.BASE_URL}props/pen.png`}
          alt=""
          width="395"
          height="393"
          draggable="false"
        />
      </div>
      <div className="fp-ink-drop" ref={inkDropRef} aria-hidden="true" />
      <button
        className={`fp-clear-doodle ${hasDoodle ? 'is-show' : ''}`}
        type="button"
        onClick={clearDoodle}
        aria-label="Clear drawing"
      >
        clear ✕
      </button>
      <button
        className="fp-bottle-btn"
        ref={bottleBtnRef}
        type="button"
        onClick={triggerDip}
        aria-label="Dip fountain pen in ink bottle to change ink colour"
        title="Dip pen to change ink colour"
      >
        <span className="fp-bottle-img-wrap">
          <img src={`${import.meta.env.BASE_URL}props/bottle.png`} alt="" width="313" height="373" draggable="false" />
          <svg className="fp-bottle-mouth" viewBox="0 0 313 373" aria-hidden="true">
            <ellipse cx="151.7" cy="85.5" rx="47.5" ry="12.5" fill={inkColor} opacity="0.78" />
            <ellipse ref={rippleRef} className="fp-ink-ripple" cx="151.7" cy="85.5" rx="10" ry="3" />
          </svg>
        </span>
        <span className="fp-bottle-note">dip me</span>
      </button>
    </>
  )
}
