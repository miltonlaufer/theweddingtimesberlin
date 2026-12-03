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
    title: 'Submit a Story | The Wedding Times',
    description: 'Submission requirements and proof of contact for The Wedding Times.',
    openGraph: {
      title: 'Submit a Story | The Wedding Times',
      description: 'Submission requirements and proof of contact for The Wedding Times.',
      type: 'website',
      url: `${baseUrl}/submit`,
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

export default function SubmitPage() {
  return (
    <NytContainer className="py-8">
      <article className="max-w-3xl mx-auto">
        <h1 className="font-headline text-[48px] font-bold leading-[1.1] tracking-[-0.02em] text-[#121212] mb-6">
          Submit a Story
        </h1>

        <div className="font-serif text-[17px] leading-[1.6] text-[#333] space-y-6">
          <section>
            <h2 className="font-headline text-[28px] font-bold leading-[1.2] text-[#121212] mb-3">
              What We&apos;re Looking For
            </h2>
            <p>
              Local news, opinion, food and drink, and events that the district office has confirmed
              did not happen.
            </p>
          </section>

          <section>
            <h2 className="font-headline text-[28px] font-bold leading-[1.2] text-[#121212] mb-3">
              How to Submit
            </h2>
            <p>
              Please send a brief description, any relevant photographs, and proof that you have
              contacted us. Proof of contact is available through{' '}
              <a href="/contact" className="text-[#121212] underline hover:text-[#555]">
                Contact Us
              </a>{' '}
              once we receive your submission.
            </p>
          </section>

          <section>
            <h2 className="font-headline text-[28px] font-bold leading-[1.2] text-[#121212] mb-3">
              Editorial Process
            </h2>
            <p>
              Keep a copy for your records. When we ask to see the original, this is the copy we
              mean.
            </p>
          </section>

          <section className="pt-4 border-t border-[#e2e2e2]">
            <p className="font-sans text-sm text-[#666]">
              <strong className="font-semibold text-[#121212]">Note:</strong> The Wedding Times is a
              satirical publication. All published content is subject to our editorial review and
              may be edited for style, clarity, and satirical effect.
            </p>
          </section>
        </div>
      </article>
    </NytContainer>
  )
}
