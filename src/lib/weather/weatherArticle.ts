import { renderForecastGraphic } from './forecastGraphic'
import { publishArticleToInstagram } from '@/collections/Articles'
import { revalidatePath } from 'next/cache'
import type { Payload, RequiredDataFromCollectionSlug } from 'payload'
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
import { claimWeatherWork, clearWeatherSuppression, ensureBerlinForecast } from './dailyWeather'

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
  const storage = getStorageAdapter()
  const path = `weather/${slug}-${Date.now()}.webp`
  const graphic = await renderForecastGraphic(
    forecast,
    panels.map((panel) => panel.label),
    icons,
  )
  await storage.upload(graphic, path, {
    contentType: 'image/webp',
    cacheControl: CACHE_CONTROL_IMMUTABLE,
  })
  return storage.getPublicUrl(path)
}

async function saveWeatherArticle(
  payload: Payload,
  data: RequiredDataFromCollectionSlug<'articles'>,
  replace: boolean,
) {
  if (!replace) return payload.create({ collection: 'articles', data })
  const transactionID = await payload.db.beginTransaction()
  if (transactionID == null) throw new Error('Weather replacement requires a database transaction')
  const req = { transactionID }
  try {
    await payload.delete({ collection: 'articles', where: { slug: { equals: data.slug } }, req })
    const article = await payload.create({
      collection: 'articles',
      data,
      req,
      context: { deferWeatherInstagram: true },
    })
    await payload.db.commitTransaction(transactionID)
    return article
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}

export async function prepareDailyWeather(payload: Payload, publish = false, replace = false) {
  try {
    const day = berlinDay()
    const forecast = await ensureBerlinForecast(payload, day)
    if (!publish) return
    if (!forecast) {
      if (replace) return { status: 'unavailable' as const, day }
      return
    }
    const slug = `weather-${day}`
    const existing = await payload.find({
      collection: 'articles',
      where: { slug: { equals: slug } },
      limit: 1,
    })
    if (!replace && existing.totalDocs > 0) return
    if (replace) await clearWeatherSuppression(payload, day)
    const claim = await claimWeatherWork(
      payload,
      `weather:issue:${day}`,
      new Date(Date.now() + 10 * 60_000).toISOString(),
    )
    if (!claim) return { status: 'busy' as const, day }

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
      const recentWeather = await payload.find({
        collection: 'articles',
        where: {
          category: { equals: category.id },
          status: { equals: 'published' },
          slug: { not_equals: slug },
        },
        sort: '-publishedAt',
        limit: 7,
        depth: 0,
        select: { headline: true, subheadline: true, excerpt: true },
      })
      const result = await createHeadlineModel().invoke(
        [
          {
            role: 'system',
            content: [
              'Write a short dark, cynical, tragicomic Berlin weather article in English. Treat the absurdity with total seriousness. Aim at institutions and exploitation, not at people suffering.',
              'Preserve the supplied forecast facts. Start with today’s real weather and an absurd cause. Write four short daily beats in order, escalating the same cruel premise. Do not invent real quotations.',
              'Write the article first. Then derive each corresponding forecast panel label and an iconic woodcut motif from its day in the article. The image and captions must follow the same four beats. No cuteness or smiling mascots.',
              'Return only JSON with headline (140 chars), subheadline (220 chars), excerpt (300 chars), bodyMarkdown, and panels (exactly four objects with label <=60 chars and icon <=240 chars).',
              'Use recent weather stories as an exclusion list. Change the central joke, its subject, what the weather physically does, and the headline construction. A new agency or verb attached to the same joke still counts as a repeat.',
              'Give the headline a concrete comic action or consequence. Draw the premise from one specific detail in today’s forecast. Winter darkness can set the mood, but do not make treating daylight as property or a regulated resource the recurring joke.',
              season,
            ].join('\n'),
          },
          {
            role: 'user',
            content: JSON.stringify({ forecast, recentWeather: recentWeather.docs }),
          },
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
      const graphicUrl = await makeWeatherGraphics(forecast, copy.panels, slug)
      const editorConfig = await sanitizeServerEditorConfig(defaultEditorConfig, payload.config)
      const article = await saveWeatherArticle(
        payload,
        {
          headline: copy.headline,
          subheadline: copy.subheadline,
          excerpt: copy.excerpt,
          slug,
          content: convertMarkdownToLexical({ editorConfig, markdown: copy.bodyMarkdown }),
          featuredImageUrl: graphicUrl,
          category: category.id,
          author: authors.docs[0].id,
          imageCaption: `Berlin four-day forecast · Real temperatures from ${forecast.source}. The illustrated outlook is satire.`,
          status: 'published',
          publishedAt: new Date().toISOString(),
          layout: 'standard',
        },
        replace,
      )
      if (
        (process.env.INSTAGRAM_AUTO_POST_ON_ARTICLE_CREATE === 'true'
          ? replace
          : process.env.CRON_AUTO_PUBLISH_INSTAGRAM === 'true') &&
        process.env.INSTAGRAM_ENABLED === 'true' &&
        process.env.INSTAGRAM_IG_USER_ID?.trim()
      ) {
        await publishArticleToInstagram({
          slug,
          headline: copy.headline,
          excerpt: copy.excerpt,
          featuredImageUrl: graphicUrl,
        })
      }
      for (const path of ['/', '/archive', '/section/weather', `/article/${slug}`])
        revalidatePath(path)
      return { status: 'published' as const, day, slug, articleId: article.id }
    } finally {
      await payload.delete({ collection: 'generation-cache', id: claim.id })
    }
  } catch (error) {
    console.warn('[Weather] Preflight failed:', error instanceof Error ? error.message : error)
    if (replace) throw error
  }
}
