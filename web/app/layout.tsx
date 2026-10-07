import type { Metadata } from 'next'
import { Barlow_Semi_Condensed, Poppins } from 'next/font/google'
import './globals.css'
import { SITE_URL } from '@/lib/seo/site'

const barlowSemiCondensed = Barlow_Semi_Condensed({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-display-loaded',
})

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '500', '700'],
  variable: '--font-body-loaded',
})

// Brand/tenant-specific metadata (title, description, OG, keywords) lives in
// the [company] layout — every public page belongs to a company. This root
// layout only carries tenant-agnostic defaults.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  category: 'Real Estate',
  formatDetection: { telephone: true, address: true, email: true },
  manifest: '/manifest.webmanifest',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  // Env-driven so no placeholder verification token ships. Set
  // NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION once the GSC property is claimed.
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
}

const SUPABASE_ORIGIN = process.env.NEXT_PUBLIC_SUPABASE_URL

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en-IN"
      className={`${barlowSemiCondensed.variable} ${poppins.variable} h-full antialiased`}
      // The marketing page's pre-paint motion script adds classes to <html>.
      suppressHydrationWarning
    >
      <body className="min-h-full">
        {/* Warm the Supabase connection early — storage images and client-side
            queries all hit this origin. React hoists this into <head>. */}
        {SUPABASE_ORIGIN && <link rel="preconnect" href={SUPABASE_ORIGIN} crossOrigin="anonymous" />}
        {children}
      </body>
    </html>
  )
}
