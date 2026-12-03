'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'

type Weather = {
  low: number
  high: number
  condition: string
  iconVariant?: 'spitting-cloud' | null
  date?: string
}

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
      <WeatherSymbol weather={weather} />
      <span>
        {weather.low}° / {weather.high}°C
      </span>
    </Link>
  )
}

const cloudShape = (
  <path
    d="M7 20C.6 20 .8 10.2 7.3 10.2 9.6 3.8 18.4 3.5 21.3 9.4c6.8-.9 9.3 9.9 2.4 10.6Z"
    fill="#fffdf7"
  />
)

const sunShape = (
  <>
    <path d="M13 1v2m0 22v2M1 14h2m20 0h3M4 5l2 2m14 14 2 2M4 23l2-2M20 7l2-2" stroke="#ba7910" />
    <circle cx="13" cy="14" r="8" fill="#ffc247" />
  </>
)

const weatherIcons = {
  'leaky-cloud': (
    <>
      {cloudShape}
      <path d="M10 12h.2m8-.2h.2" />
      <path d="M12 16q2 2 4 0" />
      <g className="weather-motion-fall">
        <path d="M14 20q0 4 4 5l2 4m-9-5-2 4m15-5 2 4" stroke="#ba7910" />
      </g>
    </>
  ),
  'spitting-cloud': (
    <>
      {cloudShape}
      <path d="m9 12 3 2m10-2-3 2" />
      <path className="weather-spit-mouth" d="M14 17q2-1.6 3 1-2 1.5-3-1Z" />
      <g className="weather-motion-spit">
        <path d="m20 20 2 2m4 0 2 1m-5 2 1 2" stroke="#ba7910" />
      </g>
    </>
  ),
  'wringing-cloud': (
    <>
      {cloudShape}
      <path d="m9 12 3 2-3 1m11-3-3 2 3 1" />
      <g className="weather-motion-fall">
        <path d="m9 23-2 4m8-4-2 6m8-6-2 4" stroke="#ba7910" />
      </g>
    </>
  ),
  'dumping-cloud': (
    <>
      {cloudShape}
      <path d="m9 12 3-1m6 0 3 1m-8 5h4" />
      <g className="weather-motion-fall">
        <path d="M13 29h11q0-3-4-3 1-3-2-3-2 0-2 3-3 0-3 3Z" fill="#ffc247" />
      </g>
    </>
  ),
  'dandruff-cloud': (
    <>
      {cloudShape}
      <path d="M10 12h.2m8-.2h.2m-6 4 4 1" />
      <g className="weather-motion-fall">
        <path d="M7 22v6m-3-3h6m14-3v6m-3-3h6m-10 3v2" />
      </g>
    </>
  ),
  'spitting-sun': (
    <>
      {sunShape}
      <path d="m9 12 2 1m6-1-2 1m1 4 3 1" />
      <g className="weather-motion-spit">
        <path d="m21 19 4 3m2 2 2 1m-5 1 1 2" />
      </g>
    </>
  ),
  'sweating-sun': (
    <>
      {sunShape}
      <path d="m9 12 2 1m6-1-2 1m-4 5 4-1" />
      <g className="weather-motion-fall">
        <path d="M28 15q-6 8 0 8 5 0 0-8Z" fill="#95b5c5" />
      </g>
    </>
  ),
  'coffee-sun': (
    <>
      {sunShape}
      <path d="M9 11v3m8-3v3m-6 4h4" />
      <g className="weather-motion-tip">
        <path d="M20 21h7v6q-3 4-7 0Zm7 1h2q2 2-2 4" fill="#fffdf7" />
      </g>
    </>
  ),
  'dentures-cloud': (
    <>
      {cloudShape}
      <path d="m9 12 3 1m5 0 3-1m-8 5h4m-7 7h7m-12 4h9" />
      <g className="weather-motion-spit">
        <path d="m20 23 8 2-2 4-6-2Z" fill="#ffc247" />
      </g>
    </>
  ),
  'brick-cloud': (
    <>
      {cloudShape}
      <path d="m9 12 3 2m8-2-3 2m-5 3h5" />
      <g className="weather-motion-fall">
        <path d="m6 23 6 1-1 5-6-1Zm13 1 6-2 2 5-6 2Z" fill="#ffc247" />
      </g>
    </>
  ),
  'incognito-cloud': (
    <>
      {cloudShape}
      <path d="M7 12h6v4H8Zm10 0h6l-1 4h-5Zm-4 1h4" fill="#0c2536" />
      <g className="weather-motion-drift">
        <path d="M5 24h21M9 29h14" stroke="#ba7910" />
      </g>
    </>
  ),
  'thunder-cloud': (
    <>
      {cloudShape}
      <path d="M9 12h.2m11-.2h.2m-9 4q3 4 6 0" />
      <g className="weather-motion-flash">
        <path d="m16 20-5 6h5l-1 5 8-8h-5l2-3" fill="#ffc247" />
      </g>
    </>
  ),
}

function pickWeatherIcon({ condition, date, iconVariant }: Weather): keyof typeof weatherIcons {
  if (iconVariant) return iconVariant

  const day = date ? Math.floor(Date.parse(date) / 86_400_000) : 0
  if (/hail/i.test(condition)) return 'brick-cloud'
  if (/thunder/i.test(condition)) return 'thunder-cloud'
  if (/snow|sleet|freez/i.test(condition)) return 'dandruff-cloud'
  if (/fog/i.test(condition)) return 'incognito-cloud'
  if (/wind/i.test(condition)) return 'dentures-cloud'
  if (/drizzle|shower/i.test(condition)) return 'spitting-cloud'
  if (/rain/i.test(condition)) {
    const rainIcons = ['spitting-cloud', 'leaky-cloud', 'wringing-cloud'] as const
    return rainIcons[day % rainIcons.length]
  }
  if (/clear|sunny|fair|partly/i.test(condition)) {
    const sunIcons = ['spitting-sun', 'sweating-sun', 'coffee-sun'] as const
    return sunIcons[day % sunIcons.length]
  }
  return day % 2 === 0 ? 'dumping-cloud' : 'dentures-cloud'
}

function WeatherSymbol({ weather }: { weather: Weather }) {
  const icon = pickWeatherIcon(weather)
  return (
    <svg
      aria-hidden="true"
      data-weather-icon={icon}
      width="30"
      height="30"
      viewBox="0 0 32 32"
      className="shrink-0"
      fill="none"
      stroke="#0c2536"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {weatherIcons[icon]}
    </svg>
  )
}
