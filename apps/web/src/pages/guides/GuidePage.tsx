import { useEffect } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { GuideArticleView } from '@/components/guides/GuideArticleView'
import { getGuideBySlug } from '@/guides/registry'
import { NotFoundPage } from '@/pages/NotFoundPage'

export function GuidePage() {
  const { slug } = useParams<{ slug: string }>()
  const { hash } = useLocation()
  const guide = slug ? getGuideBySlug(slug) : undefined

  useEffect(() => {
    if (hash) {
      document.getElementById(hash.slice(1))?.scrollIntoView()
      return
    }
    window.scrollTo(0, 0)
  }, [slug, hash])

  if (!guide) {
    return <NotFoundPage />
  }

  return <GuideArticleView key={guide.slug} guide={guide} />
}
