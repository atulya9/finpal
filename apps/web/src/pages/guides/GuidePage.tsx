import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { GuideArticleView } from '@/components/guides/GuideArticleView'
import { getGuideBySlug } from '@/guides/registry'
import { NotFoundPage } from '@/pages/NotFoundPage'

export function GuidePage() {
  const { slug } = useParams<{ slug: string }>()
  const guide = slug ? getGuideBySlug(slug) : undefined

  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [slug])

  if (!guide) {
    return <NotFoundPage />
  }

  return <GuideArticleView guide={guide} />
}
