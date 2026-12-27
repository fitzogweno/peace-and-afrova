import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api', '/portal', '/driver', '/partners/dashboard', '/partners/login'] }],
    sitemap: 'https://peaceandafrova.com/sitemap.xml',
  }
}
