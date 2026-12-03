import { z } from 'zod'
import type { Payload } from 'payload'
import { berlinDay, fetchBerlinForecast, ForecastSchema, type BerlinForecast } from './forecast'

async function findRecord(payload: Payload, key: string) {
  const result = await payload.find({
    collection: 'generation-cache',
    where: { cacheKey: { equals: key } },
    limit: 1,
    depth: 0,
  })
  return result.docs[0]
}

export async function claimWeatherWork(payload: Payload, key: string, expiresAt?: string) {
  const existing = await findRecord(payload, key)
  if (existing) {
    if (!expiresAt || !existing.expiresAt || Date.parse(existing.expiresAt) > Date.now())
      return null
    await payload.delete({
      collection: 'generation-cache',
      where: {
        id: { equals: existing.id },
        expiresAt: { less_than_equal: new Date().toISOString() },
      },
    })
  }
  try {
    return await payload.create({
      collection: 'generation-cache',
      data: {
        cacheKey: key,
        cacheType: 'blacklist-summary',
        signature: key,
        summary: 'pending',
        articleCount: 0,
        expiresAt,
      },
    })
  } catch (error) {
    if (await findRecord(payload, key)) return null
    throw error
  }
}

export async function readBerlinForecast(
  payload: Payload,
  date = berlinDay(),
): Promise<BerlinForecast | null> {
  const record = await findRecord(payload, `weather:forecast:${date}`)
  if (!record || record.summary === 'pending' || record.summary === 'failed') return null
  return ForecastSchema.parse(JSON.parse(record.summary))
}

export async function ensureBerlinForecast(payload: Payload, date = berlinDay()) {
  const key = `weather:forecast:${date}`
  const claim = await claimWeatherWork(payload, key)
  if (!claim) {
    // Let a concurrent batch finish the same day's lookup before generating photos.
    for (let attempt = 0; attempt < 16; attempt++) {
      const record = await findRecord(payload, key)
      if (record?.summary !== 'pending') return readBerlinForecast(payload, date)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    return null
  }
  try {
    const forecast = await fetchBerlinForecast(date)
    await payload.update({
      collection: 'generation-cache',
      id: claim.id,
      data: { summary: JSON.stringify(forecast) },
    })
    return forecast
  } catch (error) {
    await payload.update({
      collection: 'generation-cache',
      id: claim.id,
      data: { summary: 'failed' },
    })
    throw error
  }
}

export async function saveWeatherIcon(payload: Payload, date: string, iconUrl: string) {
  const record = await findRecord(payload, `weather:forecast:${date}`)
  if (!record) throw new Error('Missing daily forecast record')
  const forecast = ForecastSchema.parse(JSON.parse(record.summary))
  await payload.update({
    collection: 'generation-cache',
    id: record.id,
    data: { summary: JSON.stringify({ ...forecast, iconUrl }) },
  })
}

export async function readWeatherWidget(payload: Payload) {
  const record = await findRecord(payload, `weather:forecast:${berlinDay()}`)
  if (!record || record.summary === 'pending' || record.summary === 'failed') return null
  const saved = ForecastSchema.extend({ iconUrl: z.url().optional() }).parse(
    JSON.parse(record.summary),
  )
  if (!saved.iconUrl) return null
  return {
    low: Math.round(saved.days[0].low),
    high: Math.round(saved.days[0].high),
    condition: saved.days[0].condition,
    iconUrl: saved.iconUrl,
  }
}

export async function berlinPhotoWeather(payload: Payload): Promise<string | undefined> {
  try {
    const forecast = await readBerlinForecast(payload)
    const today = forecast?.days[0]
    if (today) return `${today.date}: ${today.condition}; low ${today.low}°C, high ${today.high}°C`
  } catch (error) {
    console.warn('[Weather] Could not read conditions for article image:', error)
  }
}
