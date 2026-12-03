import path from 'node:path'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import sharp from 'sharp'
import type { BerlinForecast } from './forecast'

let fontRegistered = false
export const FORECAST_FONT = 'Weather Baskerville'

export function registerForecastFont() {
  if (!fontRegistered) {
    fontRegistered = Boolean(
      GlobalFonts.registerFromPath(
        path.join(process.cwd(), 'public', 'fonts', 'LibreBaskerville-Regular.ttf'),
        FORECAST_FONT,
      ),
    )
    if (!fontRegistered) throw new Error('Bundled forecast font could not be loaded')
  }
}

export async function renderForecastGraphic(
  forecast: BerlinForecast,
  labels: string[],
  icons: Buffer[],
): Promise<Buffer> {
  registerForecastFont()
  const canvas = createCanvas(1200, 490)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const font = (size: number) => {
    ctx.font = `${size}px "${FORECAST_FONT}"`
  }
  for (const [index, day] of forecast.days.entries()) {
    const x = index * 300 + 20
    const date = new Date(`${day.date}T12:00:00Z`)
    const weekday = new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      timeZone: 'Europe/Berlin',
    }).format(date)
    const heading =
      index === 0 ? `Today · ${weekday}` : index === 1 ? `Tomorrow · ${weekday}` : weekday
    ctx.fillStyle = '#ccc'
    ctx.fillRect(x + 279, 0, 1, 470)
    ctx.fillStyle = '#171717'
    font(20)
    ctx.fillText(heading, x, 37, 260)
    font(16)
    ctx.fillText(
      new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Europe/Berlin',
      }).format(date),
      x,
      64,
    )
    font(27)
    ctx.fillText(`${Math.round(day.low)}° / ${Math.round(day.high)}°C`, x, 108)
    font(16)
    ctx.fillText(day.condition, x, 366, 260)
    font(18)
    const lines: string[] = []
    for (const word of labels[index].split(/\s+/)) {
      const current = lines.at(-1)
      if (current && ctx.measureText(`${current} ${word}`).width <= 258)
        lines[lines.length - 1] = `${current} ${word}`
      else lines.push(word)
    }
    const lineHeight = Math.min(20, 67 / lines.length)
    font(Math.min(18, lineHeight))
    lines.forEach((line, row) => ctx.fillText(line, x, 399 + lineHeight * row, 260))
  }
  ctx.fillStyle = '#171717'
  font(13)
  ctx.fillText(`Forecast: ${forecast.source} · Berlin · Daily low / high`, 20, 484)
  return sharp(canvas.toBuffer('image/png'))
    .composite(icons.map((input, index) => ({ input, left: index * 300 + 40, top: 125 })))
    .webp()
    .toBuffer()
}
