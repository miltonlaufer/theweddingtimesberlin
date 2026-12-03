import { afterEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  weather: vi.fn(),
}))
vi.mock('@/lib/payload', () => ({ getPayload: async () => ({ create: mocks.create }) }))
vi.mock('@/lib/generation/runGenerationPipeline', () => ({ ARTICLES_PER_RUN: 6 }))
vi.mock('@/lib/weather/weatherArticle', () => ({ prepareDailyWeather: mocks.weather }))

import { GET } from './route'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('only replaces today’s weather after cron authentication', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 'test-secret')
  mocks.weather.mockResolvedValue({
    status: 'published',
    day: '2026-12-03',
    slug: 'weather-2026-12-03',
    articleId: 1,
  })
  const url = 'https://example.test/api/cron/generate?weather=true'
  expect((await GET(new Request(url))).status).toBe(401)
  expect(mocks.weather).not.toHaveBeenCalled()

  const response = await GET(new Request(url, { headers: { authorization: 'Bearer test-secret' } }))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ mode: 'weather', slug: 'weather-2026-12-03' })
  expect(mocks.weather).toHaveBeenCalledWith(expect.anything(), true, true)
  expect(mocks.create).not.toHaveBeenCalled()
})
