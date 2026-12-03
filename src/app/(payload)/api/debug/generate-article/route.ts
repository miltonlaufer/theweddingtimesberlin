import { berlinPhotoWeather } from '@/lib/weather/dailyWeather'
import { prepareDailyWeather } from '@/lib/weather/weatherArticle'
import { NextResponse } from 'next/server'
import { getPayload } from '@/lib/payload'
import { fetchRssTopics } from '@/lib/rss/fetchRssTopics'
import {
  extractHeadlinePatterns,
  generateArticle,
  isRetryableGenerationError,
  shouldIncludeHumorPerspectiveMethod,
  summarizeRecentArticlesForBlacklist,
} from '@/lib/generation/generateArticle'
import { generateAuthors } from '@/lib/generation/generateAuthors'
import { generateAndUploadImage } from '@/lib/images/generateAndUploadImage'
import { getOrComputeBlacklistSummary } from '@/lib/generation/blacklistSummaryCache'
import {
  evaluateDraftCandidate,
  generateDraftCandidate,
  reviseDraftCandidate,
} from '@/lib/generation/draftPipeline'
import { refineDraftInnuendo } from '@/lib/generation/refineDraftInnuendo'
import type { DraftCandidate, DraftEvaluation, SlotConfig } from '@/lib/generation/pipelineTypes'
import { buildSummaryFromMarkdownContent } from '@/lib/text/articleSummary'
import { normalizeOptionalExcerptForStorage } from '@/lib/text/excerptQuality'
import { normalizeOptionalSubheadlineForStorage } from '@/lib/text/subheadline'
import {
  convertMarkdownToLexical,
  defaultEditorConfig,
  sanitizeServerEditorConfig,
} from '@payloadcms/richtext-lexical'

/******************* HELPERS ***********************/

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

function slugToCategoryName(slug: string): string {
  // Convert slug to readable category name
  // e.g., "gentrification" -> "Gentrification", "food-drink" -> "Food & Drink"
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' & ')
}

function pickTwoThirds(): boolean {
  return Math.random() < 2 / 3
}

const MAX_GENERATION_ATTEMPTS = Math.max(1, Number(process.env.GENERATION_MAX_ATTEMPTS ?? 3))

/******************* ROUTE ***********************/

export async function POST(req: Request) {
  // Hypotheses:
  // A: Missing categories/authors in Payload (cannot link relationships)
  // B: Lexical conversion fails due to missing sanitized editor config
  // C: Payload create fails (schema/validation)
  // D: Image generation/upload fails (OpenAI/Supabase)

  const cronSecret = process.env.CRON_SECRET
  const providedSecret = req.headers.get('x-cron-secret')
  const isProd = process.env.NODE_ENV === 'production'

  // In production, require the secret (this endpoint writes into the DB).
  // In dev, allow manual triggering without needing to set/copy headers.
  if (isProd && cronSecret && providedSecret !== cronSecret) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 })
  }

  const url = new URL(req.url)
  const publish = url.searchParams.get('publish') !== '0'
  // Presence-based flag: /api/debug/generate-article?draft
  const saveAsDraft = url.searchParams.has('draft')
  const useDraftPipeline =
    url.searchParams.has('draftPath') ||
    url.searchParams.get('pipeline') === 'draft' ||
    ['1', 'true', 'yes', 'on'].includes(
      (url.searchParams.get('useDraftPipeline') ?? '').trim().toLowerCase(),
    )
  const articleStatus: 'published' | 'draft' = saveAsDraft ? 'draft' : 'published'

  const payload = await getPayload()

  if (!payload) {
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 503 })
  }
  await prepareDailyWeather(payload)

  // Fetch categories, authors, and recent articles in parallel (3 queries instead of 5)
  const [categoriesRes, authorsRes, recentArticlesRes] = await Promise.all([
    payload.find({ collection: 'categories', limit: 100, sort: 'order' }),
    payload.find({ collection: 'authors', limit: 200, sort: 'name' }),
    payload.find({
      collection: 'articles',
      where: { status: { equals: 'published' } },
      limit: 50,
      sort: '-publishedAt',
      depth: 0, // Don't need relations, just headlines/excerpts
    }),
  ])

  // Track if we need to refetch after seeding
  let categoriesResFinal = categoriesRes
  let authorsResFinal = authorsRes

  // Auto-bootstrap: if the DB is empty, seed minimal categories so generation can always run.
  const shouldSeedCategories = (categoriesRes.totalDocs ?? 0) === 0
  if (shouldSeedCategories) {
    const baselineCategories = [
      { name: 'Bureaucracy', slug: 'bureaucracy', order: 1 },
      { name: 'Leopoldplatz', slug: 'leopoldplatz', order: 2 },
      { name: 'Nightlife', slug: 'nightlife', order: 3 },
      { name: 'Opinion', slug: 'opinion', order: 4 },
      { name: 'Doener & Drinks', slug: 'food-drink', order: 5 },
      { name: 'Crime', slug: 'crime', order: 6 },
      { name: 'Techno', slug: 'techno', order: 7 },
      { name: 'Kiez News', slug: 'kiez', order: 8 },
      { name: 'Gentrification', slug: 'gentrification', order: 9 },
    ]
    for (const cat of baselineCategories) {
      await payload.create({ collection: 'categories', data: cat })
    }
    // Only refetch if we seeded
    categoriesResFinal = await payload.find({ collection: 'categories', limit: 100, sort: 'order' })
  }

  // Auto-bootstrap authors: ensure we have a pool with bios so the LLM can pick meaningfully.
  const minAuthors = Number(process.env.MIN_AUTHOR_POOL ?? 8)
  const maxNewAuthorsPerRun = Number(process.env.MAX_NEW_AUTHORS_PER_RUN ?? 3)
  const currentAuthorsCount = authorsRes.totalDocs ?? 0

  if (currentAuthorsCount < minAuthors) {
    const toCreate = Math.max(1, Math.min(maxNewAuthorsPerRun, minAuthors - currentAuthorsCount))
    const generatedAuthors = await generateAuthors({ count: toCreate })

    for (const a of generatedAuthors) {
      try {
        await payload.create({
          collection: 'authors',
          data: {
            name: a.name,
            slug: a.slug,
            title: a.title,
            bio: a.bio,
          },
        })
      } catch {
        // Ignore duplicates/uniques; just move on.
      }
    }
    // Only refetch if we created authors
    authorsResFinal = await payload.find({ collection: 'authors', limit: 200, sort: 'name' })
  }

  const categories = (
    categoriesResFinal.docs as Array<{ id: string; slug: string; name: string }>
  ).map((c) => ({
    slug: c.slug,
    name: c.name,
  }))
  const authors = (
    authorsResFinal.docs as Array<{
      id: string
      slug: string
      name: string
      title?: string
      bio?: string
    }>
  ).map((a) => ({
    slug: a.slug,
    name: a.name,
    title: a.title,
    bio: a.bio,
  }))

  if (categories.length === 0 || authors.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Need at least 1 category and 1 author in Payload before generating.',
      },
      { status: 400 },
    )
  }

  const includeTopics = pickTwoThirds()
  const { topics: rssTopics, topicSummary } = await fetchRssTopics()

  // Use the recent articles we already fetched in the parallel query above
  const recentArticlesForOverlap = recentArticlesRes.docs
    .map((a) => {
      const doc = a as unknown as { headline?: string; excerpt?: string }
      const headline = typeof doc.headline === 'string' ? doc.headline.trim() : ''
      if (!headline) return null
      const excerpt = typeof doc.excerpt === 'string' ? doc.excerpt.trim() : ''
      return { headline, excerpt }
    })
    .filter(
      (entry): entry is { headline: string; excerpt: string } =>
        entry !== null && entry.headline.length > 0,
    )

  const recentArticleTitles = recentArticlesForOverlap.map((entry) => entry.headline)
  const recentArticleExcerpts = recentArticlesForOverlap.map((entry) => entry.excerpt)

  const recentCanonicalStoryReferences = recentArticlesRes.docs
    .map((a) => {
      const doc = a as unknown as {
        canonicalSourceAuthor?: string
        canonicalSourceStory?: string
      }
      return {
        author: doc.canonicalSourceAuthor?.trim() ?? '',
        story: doc.canonicalSourceStory?.trim() ?? '',
      }
    })
    .filter((ref) => ref.author.length > 0 && ref.story.length > 0)
    .slice(0, 20)

  // Extract headline patterns to avoid repetition (using the enhanced function from generateArticle)
  const recentHeadlinePatterns = extractHeadlinePatterns(recentArticleTitles)
  const uniquePatterns = Array.from(new Set(recentHeadlinePatterns))
  const maxRecentForAnalysis = 20
  const titlesForAnalysis = recentArticleTitles.slice(0, maxRecentForAnalysis)
  const excerptsForAnalysis = recentArticleExcerpts.slice(0, maxRecentForAnalysis)
  const blacklistCache = await getOrComputeBlacklistSummary({
    payload,
    titles: titlesForAnalysis,
    excerpts: excerptsForAnalysis,
    computeSummary: () =>
      summarizeRecentArticlesForBlacklist({
        titles: titlesForAnalysis,
        excerpts: excerptsForAnalysis,
      }),
  })
  console.log(
    `[DEBUG-GENERATE] Pre-analysis cache: ${blacklistCache.cacheHit ? 'HIT' : 'MISS'} | signature=${blacklistCache.signature.slice(0, 12)}...`,
  )

  let generated: Awaited<ReturnType<typeof generateArticle>>['article'] | undefined
  let usedRssTopic: string | null = null
  let lastGenerationError: unknown
  let seedDraftForGeneration:
    | {
        headline: string
        subheadline: string | null
        excerpt: string | null
        topicHint: string | null
      }
    | undefined
  let draftPathDebug:
    | {
        enabled: true
        accepted: boolean
        attempts: number
        selectedDraft: DraftCandidate
        selectedEvaluation: DraftEvaluation
      }
    | undefined
  const useHumorPerspectiveMethod = shouldIncludeHumorPerspectiveMethod()

  if (useDraftPipeline) {
    const slot: SlotConfig = {
      forceDrugsTechno: false,
      forceStartup: false,
      forceRss: false,
      forceOpinion: false,
      includeTopics,
      useHumorPerspectiveMethod,
    }

    const recentCoverage = recentArticlesForOverlap
      .slice(0, 40)
      .map((entry) => ({ headline: entry.headline, excerpt: entry.excerpt }))

    const draftAttempts = Math.max(1, Number(process.env.DEBUG_DRAFT_ATTEMPTS ?? 3))
    const attemptedDrafts: DraftCandidate[] = []
    const triedSourceTopics = new Set<string>()

    let selectedDraft: DraftCandidate | null = null
    let selectedEvaluation: DraftEvaluation | null = null
    let selectedTopicHint: string | null = null
    let lastEvaluation: DraftEvaluation | null = null

    for (let attempt = 1; attempt <= draftAttempts; attempt++) {
      const generatedDraft = await generateDraftCandidate({
        slot,
        topicSummary,
        rssTopics,
        recentCoverage,
        blacklistSummary: blacklistCache.summary,
        acceptedDrafts: attemptedDrafts,
        forbiddenSourceTopics: Array.from(triedSourceTopics),
      })

      if (
        typeof generatedDraft.sourceRssTopic === 'string' &&
        generatedDraft.sourceRssTopic.trim().length > 0
      ) {
        triedSourceTopics.add(generatedDraft.sourceRssTopic.trim())
      }

      let evaluation = await evaluateDraftCandidate({
        candidate: generatedDraft.draft,
        recentCoverage,
        acceptedDrafts: attemptedDrafts,
      })
      const refined = await refineDraftInnuendo({
        draft: generatedDraft.draft,
        evaluation,
        revise: (draft, verdict) =>
          reviseDraftCandidate({
            draft,
            editorDirection: slot.editorDirection,
            sourceRssTopic: generatedDraft.sourceRssTopic,
            feedback: JSON.stringify({
              reason: verdict.reason,
              toneReason: verdict.tone.reason,
              evidence: verdict.tone.innuendoEvidence,
              styleDiversity: verdict.styleDiversity,
            }),
          }),
        evaluate: (candidate) =>
          evaluateDraftCandidate({
            candidate,
            recentCoverage: recentCoverage,
            acceptedDrafts: attemptedDrafts,
          }),
      })
      generatedDraft.draft = refined.draft
      evaluation = refined.evaluation
      lastEvaluation = evaluation

      attemptedDrafts.push(generatedDraft.draft)

      if (evaluation.accepted) {
        selectedDraft = generatedDraft.draft
        selectedEvaluation = evaluation
        selectedTopicHint = generatedDraft.sourceRssTopic
        break
      }
    }

    if (!selectedDraft || !selectedEvaluation) {
      const lastReason = lastEvaluation?.reason ?? 'no draft evaluation was produced'
      throw new Error(
        `Draft pipeline exhausted ${attemptedDrafts.length} attempt(s) without an accepted draft: ${lastReason}`,
      )
    }

    seedDraftForGeneration = {
      headline: selectedDraft.headline,
      subheadline: selectedDraft.subheadline,
      excerpt: selectedDraft.excerpt,
      topicHint: selectedTopicHint,
    }
    draftPathDebug = {
      enabled: true,
      accepted: selectedEvaluation.accepted,
      attempts: attemptedDrafts.length,
      selectedDraft,
      selectedEvaluation,
    }
  }

  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
    try {
      const result = await generateArticle({
        berlinPhotoWeather: await berlinPhotoWeather(payload),
        categories,
        authors,
        topicSummary,
        rssTopics,
        includeTopics,
        recentArticleTitles: recentArticleTitles.slice(0, 40), // Pass last 40 for topic avoidance and structure variety
        recentArticleExcerpts: recentArticleExcerpts.slice(0, 40), // Parallel array to titles
        recentCanonicalStoryReferences,
        precomputedBlacklistSummary: blacklistCache.summary,
        recentHeadlinePatterns: uniquePatterns,
        useHumorPerspectiveMethod,
        seedDraft: seedDraftForGeneration,
      })
      generated = result.article
      usedRssTopic = result.usedRssTopic
      break
    } catch (error) {
      lastGenerationError = error
      if (!isRetryableGenerationError(error) || attempt >= MAX_GENERATION_ATTEMPTS) {
        throw error
      }
      const message = error instanceof Error ? error.message : String(error)
      console.warn(
        `[DEBUG-GENERATE] repetition guard triggered on attempt ${attempt}/${MAX_GENERATION_ATTEMPTS}; retrying (${message})`,
      )
    }
  }

  if (!generated) {
    if (lastGenerationError instanceof Error) throw lastGenerationError
    throw new Error('Article generation failed without a result')
  }

  // Check if category exists, or if we need to create a new one
  let categoryDoc: { id: string | number; slug: string } | undefined = (
    categoriesResFinal.docs as Array<{ id: string | number; slug: string }>
  ).find((c) => c.slug === generated.categorySlug)

  // If category doesn't exist, create it
  if (!categoryDoc) {
    try {
      const categoryName = slugToCategoryName(generated.categorySlug)
      // Get the highest order number and add 1, or default to 100
      const maxOrder = Math.max(
        ...(categoriesResFinal.docs as unknown as Array<{ order?: number }>).map(
          (c) => c.order ?? 0,
        ),
        0,
      )
      const newOrder = maxOrder + 1

      const newCategory = await payload.create({
        collection: 'categories',
        data: {
          name: categoryName,
          slug: generated.categorySlug,
          order: newOrder,
        },
      })
      categoryDoc = { id: newCategory.id, slug: generated.categorySlug }
    } catch {
      // If creation failed (e.g., duplicate slug), try to find existing category again
      const existingCategory = await payload.find({
        collection: 'categories',
        where: { slug: { equals: generated.categorySlug } },
        limit: 1,
      })
      if (existingCategory.docs.length > 0) {
        const found = existingCategory.docs[0] as { id: string | number; slug: string }
        categoryDoc = { id: found.id, slug: found.slug }
      }
    }
  }

  // Check if author exists, or if we need to create a new one
  // Try exact match first
  const authorsArray = authorsResFinal.docs as Array<{ id: string | number; slug: string }>
  let authorDoc: { id: string | number; slug: string } | undefined = authorsArray.find(
    (a) => a.slug === generated.authorSlug,
  )

  // If not found, try fuzzy matching (LLM sometimes drops or adds "new-author-" prefix)
  if (!authorDoc) {
    // Try with "new-author-" prefix
    const withPrefix = `new-author-${generated.authorSlug}`
    authorDoc = authorsArray.find((a) => a.slug === withPrefix)

    // Try without "new-author-" prefix
    if (!authorDoc && generated.authorSlug.startsWith('new-author-')) {
      const withoutPrefix = generated.authorSlug.replace(/^new-author-/, '')
      authorDoc = authorsArray.find((a) => a.slug === withoutPrefix)
    }

    // Try case-insensitive match as last resort
    if (!authorDoc) {
      const lowerSlug = generated.authorSlug.toLowerCase()
      authorDoc = authorsArray.find(
        (a) =>
          a.slug.toLowerCase() === lowerSlug ||
          a.slug.toLowerCase() === `new-author-${lowerSlug}` ||
          a.slug.toLowerCase().replace(/^new-author-/, '') === lowerSlug,
      )
    }
  }

  // If author doesn't exist and new author fields are provided, create the author
  if (!authorDoc && generated.newAuthorName) {
    try {
      const newAuthor = await payload.create({
        collection: 'authors',
        data: {
          name: generated.newAuthorName,
          slug: generated.authorSlug,
          title: generated.newAuthorTitle ?? undefined,
          bio: generated.newAuthorBio ?? undefined,
        },
      })
      // Keep ID in original format (could be number or string depending on DB)
      authorDoc = { id: newAuthor.id, slug: generated.authorSlug }
    } catch {
      // If creation failed (e.g., duplicate slug), try to find existing author again
      const existingAuthor = await payload.find({
        collection: 'authors',
        where: { slug: { equals: generated.authorSlug } },
        limit: 1,
      })
      if (existingAuthor.docs.length > 0) {
        const found = existingAuthor.docs[0] as { id: string | number; slug: string }
        authorDoc = { id: found.id, slug: found.slug }
      }
    }
  }

  if (!categoryDoc || !authorDoc) {
    const availableCategories = (categoriesResFinal.docs as unknown as Array<{ slug: string }>)
      .map((c) => c.slug)
      .join(', ')
    const availableAuthors = (authorsResFinal.docs as unknown as Array<{ slug: string }>)
      .map((a) => a.slug)
      .join(', ')

    let errorMsg = 'Generated categorySlug/authorSlug did not match existing Payload docs. '
    if (!categoryDoc) {
      errorMsg += `Category slug "${generated.categorySlug}" not found. Available: ${availableCategories}. `
    }
    if (!authorDoc) {
      errorMsg += `Author slug "${generated.authorSlug}" not found. `
      if (generated.newAuthorName) {
        errorMsg += `New author creation was attempted but failed. `
      } else {
        errorMsg += `No newAuthorName provided, so author creation was not attempted. `
      }
      errorMsg += `Available: ${availableAuthors}.`
    }

    return NextResponse.json({ ok: false, error: errorMsg }, { status: 500 })
  }

  const sanitizedEditorConfig = await sanitizeServerEditorConfig(
    defaultEditorConfig,
    payload.config,
  )
  const lexical = convertMarkdownToLexical({
    editorConfig: sanitizedEditorConfig,
    markdown: generated.bodyMarkdown,
  })

  const slug = `${slugify(generated.headline)}-${Date.now()}`

  let featuredImageUrl: string | undefined
  const imagePrompt = typeof generated.imagePrompt === 'string' ? generated.imagePrompt : ''
  const shouldGenerateImage = imagePrompt.length > 0

  if (shouldGenerateImage) {
    try {
      const uploaded = await generateAndUploadImage({
        prompt: imagePrompt,
        fileBaseName: slug,
      })
      featuredImageUrl = uploaded.publicUrl
    } catch {}
  }

  if (!publish) {
    return NextResponse.json({
      ok: true,
      dryRun: true,
      debug: {
        useDraftPipeline,
        draftPath: draftPathDebug ?? null,
      },
      generated: {
        ...generated,
        slug,
        featuredImageUrl: featuredImageUrl ?? null,
      },
    })
  }

  const normalizedSubheadline =
    normalizeOptionalSubheadlineForStorage(generated.subheadline) ??
    buildSummaryFromMarkdownContent(generated.bodyMarkdown, 220)
  const normalizedExcerpt =
    normalizeOptionalExcerptForStorage(generated.excerpt, 300) ??
    buildSummaryFromMarkdownContent(generated.bodyMarkdown, 300)

  const created = await payload.create({
    collection: 'articles',
    data: {
      headline: generated.headline,
      subheadline: normalizedSubheadline,
      slug,
      featuredImageUrl,
      imageCaption: generated.imageCaption ?? undefined,
      content: lexical,
      excerpt: normalizedExcerpt,
      category: categoryDoc.id,
      author: authorDoc.id,
      publishedAt: articleStatus === 'published' ? new Date().toISOString() : undefined,
      status: articleStatus,
      isFeatured: generated.isFeatured,
      isHeadline: generated.isHeadline,
      layout: generated.layout,
      sourceRssTopic: usedRssTopic ?? undefined, // Track if article was inspired by RSS news
      canonicalSourceAuthor: generated.canonicalSourceAuthor ?? undefined,
      canonicalSourceStory: generated.canonicalSourceStory ?? undefined,
    },
  })

  return NextResponse.json({
    ok: true,
    debug: {
      useDraftPipeline,
      draftPath: draftPathDebug ?? null,
    },
    created: { id: created.id, slug, status: articleStatus },
    featuredImageUrl: featuredImageUrl ?? null,
  })
}
