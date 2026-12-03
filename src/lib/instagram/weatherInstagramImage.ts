import { createCanvas } from '@napi-rs/canvas'
import { FORECAST_FONT, registerForecastFont } from '@/lib/weather/forecastGraphic'
import sharp from 'sharp'

// The Weather article graphic has four 300px columns and a 20px attribution strip.
export async function renderWeatherInstagramImage(image: Buffer): Promise<Buffer | null> {
  const { width, height } = await sharp(image).metadata()
  if (width !== 1200 || height !== 490) return null

  const panels = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      sharp(image)
        .extract({ left: index * 300, top: 0, width: 300, height: 470 })
        .resize(350, 548, { fit: 'fill' })
        .png()
        .toBuffer(),
    ),
  )
  const attribution = await sharp(image)
    .extract({ left: 0, top: 470, width: 600, height: 20 })
    .resize(750)
    .png()
    .toBuffer()
  registerForecastFont()
  const canvas = createCanvas(1080, 1350)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#1b2529'
  ctx.fillRect(36, 34, 1008, 4)
  ctx.font = `29px "${FORECAST_FONT}"`
  ctx.fillText('The Wedding Times', 54, 78)
  ctx.font = `48px "${FORECAST_FONT}"`
  ctx.fillText('Berlin Weather', 54, 131)
  ctx.fillStyle = '#bcc3c5'
  for (const y of [155, 711, 1270]) ctx.fillRect(36, y, 1008, 2)
  ctx.fillRect(540, 156, 2, 1114)
  ctx.fillStyle = '#4a5559'
  ctx.font = `18px "${FORECAST_FONT}"`
  ctx.fillText('The illustrated outlook is satire.', 57, 1331)
  return sharp(canvas.toBuffer('image/png'))
    .composite([
      ...panels.map((input, index) => ({
        input,
        left: index % 2 === 0 ? 56 : 560,
        top: index < 2 ? 159 : 717,
      })),
      { input: attribution, left: 36, top: 1280 },
    ])
    .jpeg({ quality: 92 })
    .toBuffer()
}
