import React from 'react'
import type { Metadata } from 'next'
import { NytContainer } from '@/components/NytContainer'
import { getBaseUrl } from '@/lib/getBaseUrl'

// Load shared navigation and footer categories at request time.
export const dynamic = 'force-dynamic'

/******************* METADATA ***********************/

export async function generateMetadata(): Promise<Metadata> {
  const baseUrl = getBaseUrl()
  const logoUrl = `${baseUrl}/logo-200x200.png`

  return {
    title: 'About | The Wedding Times',
    description:
      "Learn about The Wedding Times, Berlin's premier satirical neighbourhood publication covering Wedding.",
    openGraph: {
      title: 'About | The Wedding Times',
      description:
        "Learn about The Wedding Times, Berlin's premier satirical neighbourhood publication covering Wedding.",
      type: 'website',
      url: `${baseUrl}/about`,
      images: [
        {
          url: logoUrl,
          width: 200,
          height: 200,
          alt: 'The Wedding Times',
        },
      ],
    },
  }
}

/******************* PAGE ***********************/

export default function AboutPage() {
  return (
    <NytContainer className="py-8">
      <article className="max-w-3xl mx-auto">
        <h1 className="font-headline text-[48px] font-bold leading-[1.1] tracking-[-0.02em] text-[#121212] mb-6">
          About The Wedding Times
        </h1>

        <div className="font-serif text-[17px] leading-[1.6] text-[#333] space-y-4">
          <p>
            The Wedding Times covers Berlin from Wedding, where the city’s decisions generally
            arrive before the people who made them. This gives us time to find out what they cost.
          </p>

          <p>
            We report on the district office, the housing market, and the rats. Only the rats have
            agreed to speak on the record.
          </p>

          <p>
            We follow public money as far as the public is allowed to go. From there, we ask whoever
            comes out whether they saw it.
          </p>

          <p>
            The editor-in-chief is{' '}
            <a
              href="https://www.miltonlaufer.com.ar"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Milton Läufer
            </a>
            . The editorial office is open whenever somebody leaves the building and we can catch
            the door.
          </p>

          <p>
            <strong className="font-semibold">Important Disclaimer:</strong> The Wedding Times is a
            satirical publication. All articles, stories, and characters appearing in this
            publication are fictitious. Any resemblance to real persons, living or dead, is purely
            coincidental and unintentional. No actual Wedding residents were harmed in the making of
            this publication.
          </p>
        </div>
      </article>
    </NytContainer>
  )
}
