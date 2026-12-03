import { afterEach, expect, it, vi } from 'vitest'
import { berlinDay, fetchBerlinForecast } from './forecast'

afterEach(() => vi.unstubAllGlobals())

it('uses the Berlin date at midnight even when UTC is still yesterday', () => {
  expect(berlinDay(new Date('2026-12-02T23:15:00Z'))).toBe('2026-12-03')
})

it('falls back to MET Norway if the primary forecast is unavailable', async () => {
  const timeseries = [3, 4, 5, 6].flatMap((day) =>
    [0, 4].map((temperature, index) => ({
      time: `2026-12-0${day}T${index ? 11 : '05'}:00:00Z`,
      data: {
        instant: { details: { air_temperature: temperature } },
        next_6_hours: { summary: { symbol_code: 'snow' } },
      },
    })),
  )
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ properties: { timeseries } }))
  vi.stubGlobal('fetch', fetchMock)
  const forecast = await fetchBerlinForecast('2026-12-03')
  expect(forecast.source).toBe('MET Norway')
  expect(forecast.days[0]).toEqual({ date: '2026-12-03', low: 0, high: 4, condition: 'snow' })
  expect(fetchMock).toHaveBeenCalledTimes(2)
})
