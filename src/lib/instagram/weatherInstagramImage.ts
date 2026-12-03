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
  const base = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350">
    <rect width="1080" height="1350" fill="#fff"/>
    <rect x="36" y="34" width="1008" height="4" fill="#1b2529"/>
    <text x="54" y="78" fill="#1b2529" font-family="serif" font-size="29">The Wedding Times</text>
    <text x="54" y="131" fill="#171717" font-family="serif" font-weight="bold" font-size="48">Berlin Weather</text>
    <path d="M36 155H1044 M540 156V1270 M36 711H1044 M36 1270H1044" stroke="#bcc3c5" stroke-width="2"/>
    <text x="57" y="1331" fill="#4a5559" font-family="sans-serif" font-size="18">The illustrated outlook is satire.</text>
  </svg>`)
  return sharp(base)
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
