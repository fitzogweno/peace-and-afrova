import type { MetadataRoute } from 'next'

const PRIVATE = ['/admin', '/api', '/portal', '/driver', '/partners/dashboard', '/partners/login', '/offer', '/unsubscribe']
// Public pages are open to every crawler, including AI search and assistant crawlers, so they can read and cite the site.
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Bingbot', 'Googlebot']

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      ...AI_BOTS.map((userAgent) => ({ userAgent, allow: '/', disallow: PRIVATE })),
    ],
    sitemap: 'https://peaceandafrova.com/sitemap.xml',
    host: 'https://peaceandafrova.com',
  }
}
