import { z } from 'zod'

export const BERLIN_TIME_ZONE = 'Europe/Berlin'
const berlinDate = new Intl.DateTimeFormat('sv-SE', { timeZone: BERLIN_TIME_ZONE })

export function berlinDay(date = new Date()): string {
  return berlinDate.format(date)
}

export const ForecastSchema = z.object({
  source: z.enum(['Open-Meteo', 'MET Norway']),
  days: z
    .array(
      z.object({
        date: z.string(),
        low: z.number(),
        high: z.number(),
        condition: z.string(),
      }),
    )
    .length(4),
})
export type BerlinForecast = z.infer<typeof ForecastSchema>

function weatherCondition(code: number): string {
  if (code === 0) return 'Clear'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code <= 48) return 'Fog'
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'Freezing precipitation'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Snow'
  if (code === 96 || code === 99) return 'Thunderstorms with hail'
  if (code >= 95) return 'Thunderstorms'
  return 'Rain'
}

export async function fetchBerlinForecast(date: string): Promise<BerlinForecast> {
  const dates = Array.from({ length: 4 }, (_, index) =>
    new Date(Date.parse(date) + index * 86_400_000).toISOString().slice(0, 10),
  )
  try {
    const response = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.405&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Europe%2FBerlin&forecast_days=4',
      {
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      },
    )
    if (!response.ok) throw new Error(`Open-Meteo HTTP ${response.status}`)
    const { daily } = z
      .object({
        daily: z.object({
          time: z.array(z.string()),
          weather_code: z.array(z.number()),
          temperature_2m_min: z.array(z.number()),
          temperature_2m_max: z.array(z.number()),
        }),
      })
      .parse(await response.json())
    return ForecastSchema.parse({
      source: 'Open-Meteo',
      days: dates.map((day) => {
        const index = daily.time.indexOf(day)
        if (!Number.isFinite(daily.weather_code[index]))
          throw new Error('Missing daily weather code')
        return {
          date: day,
          low: daily.temperature_2m_min[index],
          high: daily.temperature_2m_max[index],
          condition: weatherCondition(daily.weather_code[index]),
        }
      }),
    })
  } catch (error) {
    console.warn(
      '[Weather] Primary forecast unavailable:',
      error instanceof Error ? error.message : error,
    )
  }
  const response = await fetch(
    'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=52.52&lon=13.405',
    {
      headers: { 'User-Agent': 'TheWeddingTimesWeather/1.0 https://theweddingtimesberlin.de' },
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    },
  )
  if (!response.ok) throw new Error(`MET Norway HTTP ${response.status}`)
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: BERLIN_TIME_ZONE, hour: '2-digit' })
  const {
    properties: { timeseries },
  } = z
    .object({
      properties: z.object({
        timeseries: z.array(
          z.object({
            time: z.string(),
            data: z.object({
              instant: z.object({ details: z.object({ air_temperature: z.number() }) }),
              next_6_hours: z.object({ summary: z.object({ symbol_code: z.string() }) }).optional(),
            }),
          }),
        ),
      }),
    })
    .parse(await response.json())
  return ForecastSchema.parse({
    source: 'MET Norway',
    days: dates.map((day) => {
      const hours = timeseries.filter((row) => berlinDay(new Date(row.time)) === day)
      const temperatures = hours.map((row) => row.data.instant.details.air_temperature)
      const midday = hours.find((row) => hour.format(new Date(row.time)) === '12')
      const symbol = (
        midday?.data.next_6_hours ?? hours.find((row) => row.data.next_6_hours)?.data.next_6_hours
      )?.summary.symbol_code
      const condition = symbol
        ?.replace(/_(day|night|polartwilight)$/, '')
        .replace(/(and|showers|thunder)/g, ' $1 ')
        .replace(/\s+/g, ' ')
        .trim()
      return {
        date: day,
        low: Math.min(...temperatures),
        high: Math.max(...temperatures),
        condition,
      }
    }),
  })
}
