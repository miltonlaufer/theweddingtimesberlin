import { publishArticleToInstagram } from '@/collections/Articles'
import { revalidatePath } from 'next/cache'
import type { Payload } from 'payload'
import {
  convertMarkdownToLexical,
  defaultEditorConfig,
  sanitizeServerEditorConfig,
} from '@payloadcms/richtext-lexical'
import sharp from 'sharp'
import { z } from 'zod'
import { createHeadlineModel } from '@/lib/generation/headlineProvider'
import { generateAndUploadImage } from '@/lib/images/generateAndUploadImage'
import { getStorageAdapter, CACHE_CONTROL_IMMUTABLE } from '@/lib/storage'
import { berlinDay, type BerlinForecast } from './forecast'
import { claimWeatherWork, ensureBerlinForecast, saveWeatherIcon } from './dailyWeather'

const WeatherCopy = z.object({
  headline: z.string().trim().min(1).max(140),
  subheadline: z.string().trim().min(1).max(220),
  excerpt: z.string().trim().min(1).max(300),
  bodyMarkdown: z.string().trim().min(1),
  panels: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(60),
        icon: z.string().trim().min(1).max(240),
      }),
    )
    .length(4),
})

const escapeXml = (text: string) =>
  text.replace(
    /[<>&"']/g,
    (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]!,
  )

function wrapLabel(label: string) {
  const lines: string[] = []
  for (const word of label.split(/\s+/)) {
    const current = lines.at(-1)
    if (current && current.length + word.length + 1 <= 21) {
      lines[lines.length - 1] = `${current} ${word}`
    } else {
      lines.push(word)
    }
  }
  return lines
}

async function makeWeatherGraphics(
  forecast: BerlinForecast,
  panels: z.infer<typeof WeatherCopy>['panels'],
  slug: string,
) {
  const sprite = await generateAndUploadImage({
    fileBaseName: `${slug}-icons`,
    illustration: true,
    prompt: [
      'A precise 2 by 2 sheet of FOUR isolated weather icons on pure white. White gutters and generous padding. Each artwork must fit strictly inside its own quadrant.',
      'Bleak black editorial woodcuts, dark cynical Berlin newspaper caricature, only a touch of dirty yellow. Bold silhouette, no cute faces, no lettering, no typography. Keep each underlying weather symbol recognizable at 24px.',
      ...panels.map(
        (panel, index) =>
          `Cell ${index + 1} (reading order): ${forecast.days[index].condition}. ${panel.icon}`,
      ),
    ].join('\n'),
  })
  const response = await fetch(sprite.pngPublicUrl, { signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`Weather icon sheet HTTP ${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  const { width, height } = await sharp(buffer).metadata()
  if (!width || !height) throw new Error('Invalid weather icon sheet')
  const halfWidth = Math.floor(width / 2)
  const halfHeight = Math.floor(height / 2)
  const icons = await Promise.all(
    panels.map((_, index) =>
      sharp(buffer)
        .extract({
          left: (index % 2) * halfWidth,
          top: Math.floor(index / 2) * halfHeight,
          width: halfWidth,
          height: halfHeight,
        })
        .resize(220, 220, { fit: 'contain', background: '#fff' })
        .png()
        .toBuffer(),
    ),
  )
  const days = forecast.days
    .map((day, index) => {
      const date = new Date(`${day.date}T12:00:00Z`)
      const weekday = new Intl.DateTimeFormat('en-GB', {
        weekday: 'long',
        timeZone: 'Europe/Berlin',
      }).format(date)
      const heading =
        index === 0 ? `Today · ${weekday}` : index === 1 ? `Tomorrow · ${weekday}` : weekday
      const shortDate = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'Europe/Berlin',
      }).format(date)
      return `<g transform="translate(${index * 300} 0)">
      <path d="M299 0v470" stroke="#ccc"/>
      <text x="20" y="37" font-size="21" font-weight="bold">${escapeXml(heading)}</text>
      <text x="20" y="64" font-size="17">${escapeXml(shortDate)}</text>
      <text x="20" y="108" font-size="28" font-weight="bold">${Math.round(day.low)}° / ${Math.round(day.high)}°C</text>
      <text x="20" y="366" font-size="17">${escapeXml(day.condition)}</text>
      ${wrapLabel(panels[index].label)
        .map(
          (line, row) =>
            `<text x="20" y="${400 + row * 22}" font-size="20" font-weight="bold">${escapeXml(line)}</text>`,
        )
        .join('')}
    </g>`
    })
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="490"><rect width="100%" height="100%" fill="white"/><g font-family="sans-serif" fill="#171717">${days}<text x="20" y="479" font-size="14">Forecast: ${forecast.source} · Berlin · Daily low / high</text></g></svg>`
  const storage = getStorageAdapter()
  const path = `weather/${slug}-${Date.now()}`
  const graphic = await sharp(Buffer.from(svg))
    .composite(
      icons.map((input, index) => ({
        input,
        left: index * 300 + 40,
        top: 125,
      })),
    )
    .webp()
    .toBuffer()
  await Promise.all([
    storage.upload(graphic, `${path}.webp`, {
      contentType: 'image/webp',
      cacheControl: CACHE_CONTROL_IMMUTABLE,
    }),
    storage.upload(icons[0], `${path}-widget.png`, {
      contentType: 'image/png',
      cacheControl: CACHE_CONTROL_IMMUTABLE,
    }),
  ])
  return {
    graphic: storage.getPublicUrl(`${path}.webp`),
    icon: storage.getPublicUrl(`${path}-widget.png`),
  }
}

export async function prepareDailyWeather(payload: Payload, publish = false) {
  try {
    const day = berlinDay()
    const forecast = await ensureBerlinForecast(payload, day)
    if (!publish || !forecast) return
    const slug = `weather-${day}`
    const existing = await payload.find({
      collection: 'articles',
      where: { slug: { equals: slug } },
      limit: 1,
    })
    if (existing.totalDocs > 0) return
    const claim = await claimWeatherWork(
      payload,
      `weather:issue:${day}`,
      new Date(Date.now() + 10 * 60_000).toISOString(),
    )
    if (!claim) return

    try {
      const categories = await payload.find({
        collection: 'categories',
        where: { slug: { equals: 'weather' } },
        limit: 1,
      })
      const category =
        categories.docs[0] ??
        (await payload.create({
          collection: 'categories',
          data: {
            name: 'Weather',
            slug: 'weather',
            description: 'Berlin weather and satirical forecasts.',
          },
        }))
      const authors = await payload.find({ collection: 'authors', limit: 1 })
      if (!authors.docs[0]) throw new Error('A weather article needs an author')
      const monthDay = day.slice(5)
      const season =
        monthDay >= '04-15' && monthDay < '09-23'
          ? 'Manic excitement about light, heat and beers in parks.'
          : 'Darkness, short days, cloud cover and the indignities of winter.'
      const result = await createHeadlineModel().invoke(
        [
          {
            role: 'system',
            content: [
              'Write a short dark, cynical, tragicomic Berlin weather article in English. Treat the absurdity with total seriousness. Aim at institutions and exploitation, not at people suffering.',
              'Preserve the supplied forecast facts. Start with today’s real weather and an absurd cause. Write four short daily beats in order, escalating the same cruel premise. Do not copy previous pitches or invent real quotations.',
              'Write the article first. Then derive each corresponding forecast panel label and an iconic woodcut motif from its day in the article. The image and captions must follow the same four beats. No cuteness or smiling mascots.',
              'Return only JSON with headline (140 chars), subheadline (220 chars), excerpt (300 chars), bodyMarkdown, and panels (exactly four objects with label <=60 chars and icon <=240 chars).',
              season,
            ].join('\n'),
          },
          { role: 'user', content: JSON.stringify(forecast) },
        ],
        { signal: AbortSignal.timeout(90000) },
      )
      const copy = WeatherCopy.parse(
        JSON.parse(
          String(result.content)
            .trim()
            .replace(/^```(?:json)?\s*|\s*```$/g, ''),
        ),
      )
      const graphics = await makeWeatherGraphics(forecast, copy.panels, slug)
      const editorConfig = await sanitizeServerEditorConfig(defaultEditorConfig, payload.config)
      await saveWeatherIcon(payload, day, graphics.icon)
      await payload.create({
        collection: 'articles',
        data: {
          headline: copy.headline,
          subheadline: copy.subheadline,
          excerpt: copy.excerpt,
          slug,
          content: convertMarkdownToLexical({ editorConfig, markdown: copy.bodyMarkdown }),
          featuredImageUrl: graphics.graphic,
          category: category.id,
          author: authors.docs[0].id,
          imageCaption: `Berlin four-day forecast · Real temperatures from ${forecast.source}. The illustrated outlook is satire.`,
          status: 'published',
          publishedAt: new Date().toISOString(),
          layout: 'standard',
        },
      })
      if (
        process.env.INSTAGRAM_AUTO_POST_ON_ARTICLE_CREATE !== 'true' &&
        process.env.CRON_AUTO_PUBLISH_INSTAGRAM === 'true' &&
        process.env.INSTAGRAM_ENABLED === 'true' &&
        process.env.INSTAGRAM_IG_USER_ID?.trim()
      ) {
        await publishArticleToInstagram({
          slug,
          headline: copy.headline,
          excerpt: copy.excerpt,
          featuredImageUrl: graphics.graphic,
        })
      }
      for (const path of ['/', '/archive', '/section/weather', `/article/${slug}`])
        revalidatePath(path)
    } finally {
      await payload.delete({ collection: 'generation-cache', id: claim.id })
    }
  } catch (error) {
    console.warn('[Weather] Preflight failed:', error instanceof Error ? error.message : error)
  }
}
