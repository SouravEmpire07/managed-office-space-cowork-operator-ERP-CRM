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

const TITLE = 'BookSFT — Your layout PDF is losing you buyers'
const DESCRIPTION =
  'BookSFT turns your plotted layout into a live site plan. Every plot, every price, every sale on one link your buyers can open at 11 pm. Set up for you in a day.'

export const metadata: Metadata = {
  metadataBase: new URL(MARKETING_ORIGIN),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  icons: { icon: '/booksft-icon.png' },
  openGraph: { type: 'website', siteName: 'BookSFT', url: MARKETING_ORIGIN, title: TITLE, description: DESCRIPTION },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
}

// Runs before first paint: opt into the choreographed entrance only when the
// visitor allows motion, and fall back to the static page if the motion
// bundle never reports ready (slow network, blocked script).
const MOTION_BOOT = `(function(){try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches){var d=document.documentElement;d.classList.add('mk-motion');setTimeout(function(){if(!d.classList.contains('mk-ready'))d.classList.remove('mk-motion')},4000)}}catch(e){}})();`

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`mk ${archivo.variable} ${rethink.variable} ${caveat.variable}`}>
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT }} />
      {children}
    </div>
  )
}
