'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

type Weather = { low: number; high: number; condition: string }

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
      <WeatherSymbol condition={weather.condition} />
      <span>
        {weather.low}° / {weather.high}°C
      </span>
    </Link>
  )
}

function WeatherSymbol({ condition }: { condition: string }) {
  const clear = /^(clear|sunny)/i.test(condition)
  const partly = /partly|fair/i.test(condition)
  const fog = /fog/i.test(condition)
  const snow = /snow|sleet|freez/i.test(condition)
  const rain = /rain|drizzle|thunder|shower/i.test(condition)

  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {clear && (
        <>
          <circle cx="12" cy="12" r="4" fill="#e1ae37" />
          <path d="M11 9v6m2-6v6" />
          <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" />
        </>
      )}
      {partly && (
        <>
          <path d="M15 5V3m4 5 2-1" />
          <circle cx="15" cy="9" r="4" fill="#e1ae37" />
        </>
      )}
      {!clear && !fog && (
        <path d="M6 15a3.5 3.5 0 1 1 1-7 5 5 0 0 1 9.5 2A2.5 2.5 0 1 1 18 15Z" fill="#e8e8e8" />
      )}
      {fog && <path d="M7 7h10M3 11h18M5 15h14m-7 0v5m-2 0h4" />}
      {!clear && !partly && !fog && !rain && !snow && (
        <>
          <path d="m12 15 1 3 3 1" />
          <circle cx="18" cy="20" r="2.5" fill="currentColor" />
        </>
      )}
      {snow && <path d="M11 17v6m-2.6-4.5 5.2 3m0-3-5.2 3m5-4 3 3m0-3-3 3" />}
      {rain && !snow && <path d="M7 18v4m-2-4h4m3 0v4m-2-4h4m3 0v4m-2-4h4" />}
    </svg>
  )
}
