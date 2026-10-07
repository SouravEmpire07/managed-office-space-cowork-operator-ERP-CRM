import type { Metadata } from 'next'
import { Archivo, Rethink_Sans, Caveat } from 'next/font/google'
import { MARKETING_ORIGIN } from '@/lib/seo/site'
import './marketing.css'

// The BookSFT product marketing site — served ONLY on booksft.{root domain}
// (proxy.ts rewrites that host here). Archivo (variable width) carries the
// display type and is animated along its wdth axis; Rethink Sans is the brand
// body face; Caveat is the sales manager's red pen on the old PDF.

const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo' })
const rethink = Rethink_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-rethink' })
const caveat = Caveat({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-caveat' })

// Search/share copy says what the product IS; the page's hook headline does the selling.
const TITLE = 'BookSFT — Live site plans for plotted developers'
const DESCRIPTION =
  'Turn your layout PDF into a live site plan. Every plot, price and booking updates the moment it sells. Built for plotted developers in India, set up in a day.'
const SHARE_IMAGE = { url: '/marketing/og.jpg', width: 1200, height: 630, alt: 'BookSFT — live site plans for plotted developers' }

export const metadata: Metadata = {
  metadataBase: new URL(MARKETING_ORIGIN),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: 'BookSFT',
  appleWebApp: { title: 'BookSFT' },
  alternates: { canonical: '/' },
  icons: { icon: '/booksft-icon.png', apple: '/booksft-icon.png' },
  openGraph: { type: 'website', siteName: 'BookSFT', url: MARKETING_ORIGIN, title: TITLE, description: DESCRIPTION, images: [SHARE_IMAGE] },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: [SHARE_IMAGE.url] },
}

// Google takes a site's display name from WebSite structured data; this keeps
// it "BookSFT" (it previously surfaced the default tenant, NAVA).
const STRUCTURED = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${MARKETING_ORIGIN}/#website`, url: `${MARKETING_ORIGIN}/`, name: 'BookSFT', alternateName: 'BookSFT by XploreSFT', description: DESCRIPTION },
    { '@type': 'Organization', '@id': `${MARKETING_ORIGIN}/#org`, name: 'BookSFT', url: `${MARKETING_ORIGIN}/`, logo: `${MARKETING_ORIGIN}/booksft-icon.png`, parentOrganization: { '@type': 'Organization', name: 'XploreSFT' } },
  ],
}

// Runs before first paint: opt into the choreographed entrance only when the
// visitor allows motion, and fall back to the static page if the motion
// bundle never reports ready (slow network, blocked script).
const MOTION_BOOT = `(function(){try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches){var d=document.documentElement;d.classList.add('mk-motion');setTimeout(function(){if(!d.classList.contains('mk-ready'))d.classList.remove('mk-motion')},4000)}}catch(e){}})();`

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`mk ${archivo.variable} ${rethink.variable} ${caveat.variable}`}>
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED) }} />
      {children}
    </div>
  )
}
