'use client'

import { Suspense } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import type { MapProject, Landmark } from './MaplibreMap'

const MaplibreMap = dynamic(() => import('./MaplibreMap'), { ssr: false })

interface Props {
  projects: MapProject[]
  landmarks: Landmark[]
  companyName: string
  logoDark?: string | null
  logoWhite?: string | null
  xsquaredLogo?: string | null
}

function MapWithParams({ projects, landmarks, companyName, logoDark, logoWhite, xsquaredLogo }: Props) {
  // Read ?project= on the client so the /map route stays statically cacheable
  const searchParams = useSearchParams()
  const initialSlug = searchParams.get('project') ?? undefined

  return (
    <MaplibreMap
      projects={projects}
      landmarks={landmarks}
      companyName={companyName}
      initialSlug={initialSlug}
      logoDark={logoDark}
      logoWhite={logoWhite}
      xsquaredLogo={xsquaredLogo}
    />
  )
}

export default function MaplibreMapClient({ projects, landmarks, companyName, logoDark, logoWhite, xsquaredLogo }: Props) {
  return (
    <Suspense fallback={null}>
      <MapWithParams projects={projects} landmarks={landmarks} companyName={companyName} logoDark={logoDark} logoWhite={logoWhite} xsquaredLogo={xsquaredLogo} />
    </Suspense>
  )
}
