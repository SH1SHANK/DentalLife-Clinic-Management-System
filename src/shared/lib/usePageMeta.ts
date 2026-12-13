import { useEffect } from "react"

const SITE_ORIGIN = "https://dentallife-hospital-management-system.pages.dev"

interface PageMetaOptions {
  title: string
  description: string
  canonicalPath?: string
  robots?: string
}

/**
 * Updates document title, meta description, robots directive, and canonical link
 * for public and crawler-indexed routes.
 */
export function usePageMeta({
  title,
  description,
  canonicalPath,
  robots = "index, follow",
}: PageMetaOptions) {
  useEffect(() => {
    document.title = title

    const setMeta = (name: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
      if (!el) {
        el = document.createElement("meta")
        el.name = name
        document.head.appendChild(el)
      }
      el.content = content
    }

    setMeta("description", description)
    setMeta("robots", robots)

    if (canonicalPath) {
      let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
      if (!canonical) {
        canonical = document.createElement("link")
        canonical.rel = "canonical"
        document.head.appendChild(canonical)
      }
      canonical.href = `${SITE_ORIGIN}${canonicalPath}`
    }
  }, [title, description, canonicalPath, robots])
}
