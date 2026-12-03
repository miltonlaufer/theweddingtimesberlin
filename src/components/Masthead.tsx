'use client'

import React, { useCallback, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useUIStore } from '@/stores'
import { NytContainer } from './NytContainer'
import { DrugTicker } from './masthead/DrugTicker'
import { useMastheadWeather, WeatherWidget } from './masthead/WeatherWidget'
import { MobileMenu } from './masthead/MobileMenu'
import { SearchOverlay } from './masthead/SearchOverlay'
import { HamburgerIcon, SearchIcon } from './masthead/icons'

export const Masthead: React.FC = observer(function Masthead() {
  const uiStore = useUIStore()
  const weather = useMastheadWeather()

  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  const pathname = usePathname()
  const isArticlePage = pathname.startsWith('/article/')

  const formattedDate = useMemo(() => {
    const now = new Date()
    return now.toLocaleDateString('en-US', {
      weekday: 'short',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }, [])

  const handleSearchOpen = useCallback(() => {
    setIsSearchOpen(true)
    uiStore.toggleSearch()
  }, [uiStore])

  const handleSearchClose = useCallback(() => {
    setIsSearchOpen(false)
  }, [])

  const handleMobileMenuOpen = useCallback(() => {
    setIsMobileMenuOpen(true)
  }, [])

  const handleMobileMenuClose = useCallback(() => {
    setIsMobileMenuOpen(false)
  }, [])

  return (
    <>
      <SearchOverlay isOpen={isSearchOpen} onClose={handleSearchClose} />
      <MobileMenu isOpen={isMobileMenuOpen} onClose={handleMobileMenuClose} />

      <header
        className={
          isArticlePage
            ? 'fixed top-0 left-0 right-0 bg-white z-50 border-b border-[#e2e2e2]'
            : undefined
        }
      >
        <NytContainer>
          {isArticlePage ? (
            <div className="py-2">
              <div className="relative flex items-center justify-between mb-2">
                <button
                  onClick={handleMobileMenuOpen}
                  className="bg-transparent border-none cursor-pointer p-1 flex items-center"
                  aria-label="Open menu"
                  type="button"
                >
                  <HamburgerIcon />
                </button>

                <button
                  onClick={handleSearchOpen}
                  className="bg-transparent border-none cursor-pointer p-1 flex items-center absolute left-1/2 -translate-x-1/2 z-10"
                  aria-label="Search"
                  type="button"
                >
                  <SearchIcon />
                </button>

                {weather ? (
                  <WeatherWidget weather={weather} className="flex" />
                ) : (
                  <div className="w-10" />
                )}
              </div>

              <div className="flex items-center justify-center">
                <Link href="/">
                  <span className="font-masthead font-normal tracking-tight text-[#121212] leading-none whitespace-nowrap text-[2.25rem]">
                    The Wedding Times
                  </span>
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="relative flex items-center justify-between py-2">
                <button
                  onClick={handleMobileMenuOpen}
                  className="bg-transparent border-none cursor-pointer p-1 flex items-center md:hidden"
                  aria-label="Open menu"
                  type="button"
                >
                  <HamburgerIcon />
                </button>

                <button
                  onClick={handleSearchOpen}
                  className="bg-transparent border-none cursor-pointer p-1 flex items-center absolute left-1/2 -translate-x-1/2 md:static md:translate-x-0"
                  aria-label="Search"
                  type="button"
                >
                  <SearchIcon />
                </button>

                {weather ? (
                  <WeatherWidget weather={weather} className="flex md:hidden" />
                ) : (
                  <div className="w-6 md:hidden" />
                )}
              </div>

              <div className="flex items-center justify-center md:justify-between py-3 pb-5">
                <div className="hidden md:flex flex-col flex-1">
                  <div className="font-sans text-[13px] text-[#121212]">{formattedDate}</div>
                  <Link
                    href="/archive"
                    className="font-sans text-[13px] text-[#121212] underline mt-1"
                  >
                    Archive
                  </Link>
                  <WeatherWidget weather={weather} className="mt-1 flex w-fit" />
                </div>

                <div className="text-center">
                  <Link href="/">
                    <h1 className="font-masthead font-normal tracking-tight text-[#121212] leading-none whitespace-nowrap text-[2.5rem] md:text-[5rem] lg:text-[6.5rem] xl:text-[7.5rem]">
                      The Wedding Times
                    </h1>
                  </Link>
                </div>

                <div className="hidden md:flex flex-1 justify-end items-center">
                  <DrugTicker />
                </div>
              </div>
            </>
          )}
        </NytContainer>
      </header>
    </>
  )
})
