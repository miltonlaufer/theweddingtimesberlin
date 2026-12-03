'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

type Weather = { low: number; high: number; condition: string; iconUrl: string }

export function useMastheadWeather() {
  const [weather, setWeather] = useState<Weather | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const refresh = () =>
      fetch('/api/weather', { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : null))
        .then(setWeather)
        .catch(() => undefined)
    void refresh()
    const timer = window.setInterval(refresh, 300_000)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [])
  return weather
}

export function WeatherWidget({
  weather,
  className,
}: {
  weather: Weather | null
  className?: string
}) {
  if (!weather) return null
  return (
    <Link
      href="/section/weather"
      className={`items-center gap-1 whitespace-nowrap font-sans text-xs ${className ?? ''}`}
      aria-label={`Berlin weather: ${weather.condition}, low ${weather.low}, high ${weather.high} Celsius`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={weather.iconUrl} alt="" width={24} height={24} />
      <span>
        {weather.low}° / {weather.high}°C
      </span>
    </Link>
  )
}
