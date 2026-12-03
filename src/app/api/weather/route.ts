import { getPayload } from '@/lib/payload'
import { readWeatherWidget } from '@/lib/weather/dailyWeather'

export async function GET() {
  try {
    const payload = await getPayload()
    const weather = payload ? await readWeatherWidget(payload) : null
    return Response.json(weather, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json(null, { headers: { 'Cache-Control': 'no-store' } })
  }
}
