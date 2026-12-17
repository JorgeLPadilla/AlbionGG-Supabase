import { createPortal } from 'react-dom'
import { useEffect, useRef } from 'react'
import { useTheme } from '@/contexts/ThemeContext'

const STAR_COUNT = 180

const GLOW = {
  dark:   { shadow: '#ffcc44', rgba: '255,204,68'  },
  purple: { shadow: '#cc77ff', rgba: '204,119,255' },
  blue:   { shadow: '#5599ff', rgba: '85,153,255'  },
  orange: { shadow: '#ff9933', rgba: '255,153,51'  },
  white:  { shadow: '#ddeeff', rgba: '220,238,255' },
}

export function StarField() {
  const { theme } = useTheme()
  const canvasRef = useRef(null)
  const glowRef = useRef(GLOW[theme] ?? GLOW.dark)
  const themeRef = useRef(theme)

  // Solo actualiza el color — nunca reinicia el loop
  useEffect(() => {
    glowRef.current = GLOW[theme] ?? GLOW.dark
    themeRef.current = theme
  }, [theme])

  // Una sola vez: inicializa estrellas y arranca el loop
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let animId

    canvas.width = window.innerWidth
    canvas.height = window.innerHeight

    const stars = Array.from({ length: STAR_COUNT }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: Math.random() * 1.2 + 0.3,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.007 + 0.002,
      halo: Math.random() * 2.5 + 2.5,
    }))

    const onResize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const isRgb = themeRef.current === 'rgb'
      const rgbHue = isRgb ? (Date.now() / 25) % 360 : 0
      const shadow = isRgb ? `hsl(${rgbHue},100%,60%)` : glowRef.current.shadow

      for (const star of stars) {
        star.phase += star.speed
        const t = 0.5 + 0.5 * Math.sin(star.phase)
        const coreAlpha = 0.2 + 0.4 * t
        const haloAlpha = 0.02 + 0.07 * t

        // Halo coloreado exterior
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.r * star.halo, 0, Math.PI * 2)
        ctx.fillStyle = isRgb
          ? `hsla(${rgbHue},100%,60%,${haloAlpha})`
          : `rgba(${glowRef.current.rgba},${haloAlpha})`
        ctx.fill()

        // Núcleo blanco con shadow glow en el color del tema
        ctx.shadowColor = shadow
        ctx.shadowBlur = 3 + star.r * 3
        ctx.beginPath()
        ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255,255,255,${coreAlpha})`
        ctx.fill()
        ctx.shadowBlur = 0
      }

      animId = requestAnimationFrame(draw)
    }

    window.addEventListener('resize', onResize)
    animId = requestAnimationFrame(draw)

    return () => {
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(animId)
    }
  }, [])

  return createPortal(
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: -1,
        pointerEvents: 'none',
        width: '100vw',
        height: '100vh',
      }}
    />,
    document.body
  )
}
