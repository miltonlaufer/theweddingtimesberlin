import type { CollectionConfig } from 'payload'
import { CANONICAL_SITE_URL } from '@/lib/getBaseUrl'
import { createAndUploadInstagramImage } from '@/lib/instagram/createInstagramImage'
import { postToInstagram } from '@/lib/instagram/postToInstagram'
import {
  recordInstagramIntegrationFailure,
  recordInstagramIntegrationRecovery,
} from '@/lib/instagram/instagramAlerts'

type ArticleDoc = {
  headline?: string
  slug?: string
  excerpt?: string
  featuredImageUrl?: string | null
  status?: string
}

function isInstagramReady(doc: ArticleDoc | null | undefined): boolean {
  if (!doc) return false
  if (doc.status !== 'published') return false
  return Boolean(doc.featuredImageUrl?.trim() && doc.headline?.trim() && doc.slug?.trim())
}

function shouldPostToInstagram(
  doc: ArticleDoc,
  previousDoc: ArticleDoc | null,
  operation: 'create' | 'update' | 'delete',
): boolean {
  if (process.env.INSTAGRAM_AUTO_POST_ON_ARTICLE_CREATE !== 'true') return false
  if (operation === 'delete') return false
  if (!isInstagramReady(doc)) return false
  if (operation === 'create') return true
  return !isInstagramReady(previousDoc)
}

export async function publishArticleToInstagram(doc: ArticleDoc): Promise<void> {
  const imageUrl = doc.featuredImageUrl?.trim()
  const slug = doc.slug?.trim()
  const headline = doc.headline?.trim()
  const excerpt = doc.excerpt?.trim() ?? null
  if (!imageUrl || !slug || !headline) return

  const articleUrl = `${CANONICAL_SITE_URL}/article/${slug}`
  const caption = excerpt
    ? `${headline}\n\n${excerpt}\n\n${articleUrl}`
    : `${headline}\n\n${articleUrl}`

  let result: Awaited<ReturnType<typeof postToInstagram>>
  try {
    const { publicUrl } = await createAndUploadInstagramImage({ imageUrl, headline, excerpt }, slug)
    result = await postToInstagram({
      imageUrl: publicUrl,
      caption,
      altText: headline,
    })
  } catch (error) {
    console.warn('[Instagram] Create/upload or post failed:', error)
    try {
      await recordInstagramIntegrationFailure(
        'publish',
        error instanceof Error ? error.message : String(error),
      )
    } catch (alertError) {
      console.warn('[Instagram] Alert delivery failed:', alertError)
    }
    return
  }

  if (result.ok) {
    try {
      await recordInstagramIntegrationRecovery('publish')
    } catch (alertError) {
      console.warn('[Instagram] Recovery alert delivery failed:', alertError)
    }
    return
  }

  console.warn('[Instagram] Post failed:', result.error)
  try {
    await recordInstagramIntegrationFailure(
      'publish',
      result.error ?? 'Instagram publishing failed',
    )
  } catch (alertError) {
    console.warn('[Instagram] Alert delivery failed:', alertError)
  }
}

export const Articles: CollectionConfig = {
  slug: 'articles',
  admin: {
    useAsTitle: 'headline',
    defaultColumns: ['headline', 'category', 'author', 'publishedAt', 'status'],
  },
  access: {
    read: () => true,
  },
  fields: [
    {
      name: 'headline',
      type: 'text',
      required: true,
      index: true, // For search queries
    },
    {
      name: 'subheadline',
      type: 'text',
      maxLength: 220,
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true, // Already indexed by unique, but explicit for clarity
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'featuredImage',
      type: 'upload',
      relationTo: 'media',
    },
    {
      name: 'featuredImageUrl',
      type: 'text',
      admin: {
        description: 'External image URL (e.g. Supabase Storage). Used when running on Vercel.',
      },
    },
    {
      name: 'imageCaption',
      type: 'text',
    },
    {
      name: 'content',
      type: 'richText',
      required: true,
    },
    {
      name: 'excerpt',
      type: 'textarea',
      maxLength: 300,
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      required: true,
      index: true, // For filtering by category
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'authors',
      required: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'publishedAt',
      type: 'date',
      index: true, // For sorting by date
      admin: {
        position: 'sidebar',
        date: {
          pickerAppearance: 'dayAndTime',
        },
      },
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
      index: true, // For filtering published articles
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
      ],
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'isFeatured',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Feature this article prominently on the homepage',
      },
    },
    {
      name: 'isHeadline',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Make this the main headline story',
      },
    },
    {
      name: 'layout',
      type: 'select',
      defaultValue: 'standard',
      options: [
        { label: 'Standard', value: 'standard' },
        { label: 'Wide Image', value: 'wide' },
        { label: 'Opinion', value: 'opinion' },
      ],
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'sourceRssTopic',
      type: 'text',
      admin: {
        position: 'sidebar',
        description: 'The RSS news topic that inspired this article (if any)',
      },
    },
    {
      name: 'canonicalSourceAuthor',
      type: 'text',
      admin: {
        position: 'sidebar',
        description: 'Canonical source author/tradition used for adaptation (if any)',
      },
    },
    {
      name: 'canonicalSourceStory',
      type: 'text',
      admin: {
        position: 'sidebar',
        description: 'Canonical source story/work used for adaptation (if any)',
      },
    },
  ],
  hooks: {
    afterChange: [
      ({ doc, previousDoc, operation, context }) => {
        if (context?.deferWeatherInstagram) return
        const d = doc as ArticleDoc
        const prev = (previousDoc ?? null) as ArticleDoc | null
        if (!shouldPostToInstagram(d, prev, operation as 'create' | 'update' | 'delete')) return

        return publishArticleToInstagram(d)
      },
    ],
  },
}
