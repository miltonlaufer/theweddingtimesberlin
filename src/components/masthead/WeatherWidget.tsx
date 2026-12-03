'use client'

import Link from 'next/link'
import React, { useEffect, useState } from 'react'

type Weather = {
  low: number
  high: number
  condition: string
  iconVariant?: 'spitting-cloud' | null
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
      <WeatherSymbol condition={weather.condition} iconVariant={weather.iconVariant} />
      <span>
        {weather.low}° / {weather.high}°C
      </span>
    </Link>
  )
}

function WeatherSymbol({ condition, iconVariant }: Pick<Weather, 'condition' | 'iconVariant'>) {
  const spittingCloud = iconVariant === 'spitting-cloud'
  const clear = !spittingCloud && /^(clear|sunny)/i.test(condition)
  const partly = !spittingCloud && /partly|fair/i.test(condition)
  const fog = !spittingCloud && /fog/i.test(condition)
  const snow = !spittingCloud && /snow|sleet|freez/i.test(condition)
  const spit = !spittingCloud && /drizzle|shower/i.test(condition) && !snow
  const wet = !spittingCloud && /rain|drizzle|thunder|shower/i.test(condition)
  const rain = wet && !snow && !spit
  const overcast = !spittingCloud && !clear && !partly && !fog && !snow && !wet

  return (
    <svg
      aria-hidden="true"
      width="30"
      height="30"
      viewBox="0 0 32 32"
      className="shrink-0"
      fill="none"
      stroke="#0c2536"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {clear && (
        <>
          <path d="M13 1v3m0 16v3M2 12h3m16 0h3M5 4l2 2m12 12 2 2m0-16-2 2M7 18l-2 2" />
          <circle cx="13" cy="12" r="7" fill="#ffc847" />
          <path d="M10 10h.2m6 0h.2M12 14h3" />
          <path d="M23 13h6v8a3 3 0 0 1-6 0z" fill="#ffc847" />
          <path d="M23 14h6m-5-3 2-1 2 1" />
        </>
      )}
      {partly && (
        <>
          <path d="M22 1v2m6 1-2 2m3 4h2" />
          <circle cx="22" cy="9" r="5.5" fill="#ffc847" />
        </>
      )}
      {!clear && !fog && (
        <>
          <path
            d="M7 20C.6 20 .8 10.2 7.3 10.2 9.6 3.8 18.4 3.5 21.3 9.4c6.8-.9 9.3 9.9 2.4 10.6Z"
            fill="#fffdf7"
          />
          {spittingCloud ? (
            <path d="m9 12 3 2m10-2-3 2m-5 3 3 1" />
          ) : partly ? (
            <path d="M9 12h4v2h-4zm8 0h4v2h-4zm-4 0h4" fill="#0c2536" />
          ) : spit ? (
            <path d="m9 12 2-.7m6 0 2 .7m1 4h2" />
          ) : (
            <path d="m8 11 3 1m6 0 3-1m-8 5h4" />
          )}
        </>
      )}
      {fog && <path d="M6 9h20M3 15h26M7 21h18m-12 0v5h6v-5" />}
      {rain && (
        <path
          d="M16 20c0 3 2 2 3 3.5s.5 3.3 3 5.5m-8-4-1.6 3.5m12-6 .9 2.5"
          stroke="#ba7910"
          strokeWidth="2.6"
        />
      )}
      {spittingCloud && <path d="m17 18 5 5m3 1 4 1m-6 2 2 3" stroke="#ba7910" />}
      {spit && <path d="M24 17q4 1 5 4m-5 1 2 2m-5 .5 1 2" stroke="#ba7910" />}
      {snow && <path d="M15 22v8m-3.5-6 7 4m0-4-7 4m-4-5h.2m16-1h.2" />}
      {overcast && (
        <path
          d="M15 20c1 3 3 3 4 5m5 5h-7c-1.5-1.7-.5-3 1.2-3.4-.2-1.4.3-2.6 2.5-3 .3 1.6 2.6 1.7 2.7 3.1 2 .2 2.4 2 .6 3.3Z"
          fill="#c59035"
        />
      )}
    </svg>
  )
}
