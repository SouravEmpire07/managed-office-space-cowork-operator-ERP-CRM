'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import FileUpload from '@/components/admin/FileUpload'
import { calculateTotalPrice } from '@/lib/pricing'
import { nextLandlordColor } from '@/lib/landlords'
import type { Tables, Enums, Json } from '@/types/database'

type Plot = Tables<'plots'>
type PlotImage = Tables<'plot_images'>
type PlotDocument = Tables<'plot_documents'>
type PlotCharge = Tables<'plot_charges'>
type PlotFacing = Enums<'plot_facing'>
type Landlord = Tables<'landlords'>

interface SiteDimension {
  north_ft?: number
  south_ft?: number
  east_ft?: number
  west_ft?: number
}

const FACING_OPTIONS = [
  'North', 'South', 'East', 'West',
  'North-East', 'North-West', 'South-East', 'South-West',
] as const

interface PlotFormProps {
  plot?: Plot
  images?: PlotImage[]
  documents?: PlotDocument[]
  charges?: PlotCharge[]
  projectId: string
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
}

interface ChargeRow {
  id?: string
  label: string
  charge_type: 'percentage' | 'flat' | 'per_sqft'
  value: string
  display_order: number
}

export default function PlotForm({
  plot,
  images: initialImages = [],
  documents: initialDocs = [],
  charges: initialCharges = [],
  projectId,
  companyId,
}: PlotFormProps) {
  const router = useRouter()
  const isEdit = !!plot

  const [identifier, setIdentifier] = useState(plot?.plot_identifier ?? '')
  const [widthFt, setWidthFt] = useState(plot?.width_ft?.toString() ?? '')
  const [depthFt, setDepthFt] = useState(plot?.depth_ft?.toString() ?? '')
  const [areaSqft, setAreaSqft] = useState(plot?.area_sqft?.toString() ?? '')
  const [facing, setFacing] = useState<PlotFacing | ''>(plot?.facing ?? '')
  const [surveyNumber, setSurveyNumber] = useState(plot?.survey_number ?? '')

  const initialDim = (plot?.site_dimension as SiteDimension | null) ?? null
  const [northFt, setNorthFt] = useState(initialDim?.north_ft?.toString() ?? '')
  const [southFt, setSouthFt] = useState(initialDim?.south_ft?.toString() ?? '')
  const [eastFt, setEastFt] = useState(initialDim?.east_ft?.toString() ?? '')
  const [westFt, setWestFt] = useState(initialDim?.west_ft?.toString() ?? '')
  const [costPerSqft, setCostPerSqft] = useState(plot?.cost_per_sqft?.toString() ?? '')
  const [tour360Url, setTour360Url] = useState(plot?.tour_360_url ?? '')
  const [phaseName, setPhaseName] = useState((plot as unknown as { phase_name?: string | null })?.phase_name ?? '')

  const [charges, setCharges] = useState<ChargeRow[]>(
    initialCharges.map((c) => ({
      id: c.id,
      label: c.label,
      charge_type: c.charge_type,
      value: c.value.toString(),
      display_order: c.display_order,
    }))
  )

  // Only labelled rows are saved (see handleSave), so only they may count toward
  // total_price — otherwise the stored all-in total includes a phantom charge.
  const calculatedTotal = calculateTotalPrice(
    costPerSqft,
    areaSqft,
    charges.filter((c) => c.label.trim()),
  )

  const [images, setImages] = useState<PlotImage[]>(initialImages)
  const [documents, setDocuments] = useState<PlotDocument[]>(initialDocs)
  const [newDocName, setNewDocName] = useState('')
  const [pendingDocUrl, setPendingDocUrl] = useState<string | null>(null)
  // Bumped after each attach so the FileUpload widget remounts fresh (otherwise it
  // keeps showing the previous file as "Replace file", making it look single-doc).
  const [docUploadKey, setDocUploadKey] = useState(0)
  const [addingDoc, setAddingDoc] = useState(false)
  const [docError, setDocError] = useState<string | null>(null)

  // Ownership (internal): company landlords + this plot's assignments.
  const [landlords, setLandlords] = useState<Landlord[]>([])
  const [selectedLandlordIds, setSelectedLandlordIds] = useState<string[]>([])
  const [newLandlordName, setNewLandlordName] = useState('')
  const [addingLandlord, setAddingLandlord] = useState(false)
  const [landlordError, setLandlordError] = useState<string | null>(null)

  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createBrowserClient()
    let cancelled = false
    async function load() {
      const { data: lls } = await supabase
        .from('landlords')
        .select('*')
        .eq('company_id', companyId)
        .order('name')
      if (!cancelled && lls) setLandlords(lls)

      if (plot) {
        const { data: assigned } = await supabase
          .from('plot_landlords')
          .select('landlord_id')
          .eq('plot_id', plot.id)
        if (!cancelled && assigned) setSelectedLandlordIds(assigned.map((a) => a.landlord_id))
      }
    }
    load()
    return () => { cancelled = true }
  }, [companyId, plot])

  function toggleLandlord(id: string) {
    setSelectedLandlordIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  async function handleAddLandlord() {
    const name = newLandlordName.trim()
    if (!name) return
    setAddingLandlord(true)
    setLandlordError(null)
    const supabase = createBrowserClient()
    const { data, error: insertError } = await supabase
      .from('landlords')
      .insert({ company_id: companyId, name, color: nextLandlordColor(landlords) })
      .select()
      .single()
    setAddingLandlord(false)
    if (insertError || !data) {
      setLandlordError(insertError?.message ?? 'Could not add landlord.')
      return
    }
    setLandlords((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)))
    setSelectedLandlordIds((prev) => [...prev, data.id])
    setNewLandlordName('')
  }

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  function addCharge() {
    setCharges((prev) => [
      ...prev,
      { label: '', charge_type: 'percentage', value: '', display_order: prev.length },
    ])
  }

  function removeCharge(i: number) {
    setCharges((prev) => prev.filter((_, idx) => idx !== i))
  }

  function updateCharge(i: number, field: keyof ChargeRow, val: string) {
    setCharges((prev) =>
      prev.map((c, idx) => (idx === i ? { ...c, [field]: val } : c))
    )
  }

  async function handleSave() {
    if (!identifier.trim()) {
      setError('Plot identifier is required.')
      return
    }
    if (!/^[a-zA-Z0-9-]+$/.test(identifier.trim())) {
      setError('Identifier can only contain letters, numbers, and hyphens.')
      return
    }

    setSaving(true)
    setError(null)

    const supabase = createBrowserClient()

    const dim: SiteDimension = {}
    if (northFt) dim.north_ft = parseFloat(northFt)
    if (southFt) dim.south_ft = parseFloat(southFt)
    if (eastFt) dim.east_ft = parseFloat(eastFt)
    if (westFt) dim.west_ft = parseFloat(westFt)

    const payload = {
      plot_identifier: identifier.trim(),
      project_id: projectId,
      phase_name: phaseName.trim() || null,
      width_ft: widthFt ? parseInt(widthFt) : null,
      depth_ft: depthFt ? parseInt(depthFt) : null,
      area_sqft: areaSqft ? parseFloat(areaSqft) : null,
      facing: (facing || null) as PlotFacing | null,
      survey_number: surveyNumber || null,
      site_dimension: (Object.keys(dim).length > 0 ? dim : null) as Json,
      cost_per_sqft: costPerSqft ? parseFloat(costPerSqft) : null,
      total_price: calculatedTotal,
      tour_360_url: tour360Url || null,
    }

    let plotId = plot?.id

    if (isEdit) {
      const { error: updateError } = await supabase
        .from('plots')
        .update(payload)
        .eq('id', plot!.id)

      if (updateError) {
        setSaving(false)
        setError(updateError.message)
        return
      }
    } else {
      const { data: newPlot, error: insertError } = await supabase
        .from('plots')
        .insert({ ...payload, status: 'available' })
        .select()
        .single()

      if (insertError || !newPlot) {
        setSaving(false)
        setError(insertError?.message ?? 'Failed to create plot.')
        return
      }
      plotId = newPlot.id
    }

    // Ownership + charges are separate tables. total_price (written above) already
    // includes the charges, so a failure here must be surfaced, never shown as success.
    let sideError: string | null = null
    if (plotId) {
      // Ownership (delete + reinsert, same pattern as charges).
      const { error: llDelErr } = await supabase.from('plot_landlords').delete().eq('plot_id', plotId)
      if (llDelErr) sideError ??= `Ownership: ${llDelErr.message}`
      if (!llDelErr && selectedLandlordIds.length > 0) {
        const { error: llInsErr } = await supabase
          .from('plot_landlords')
          .insert(selectedLandlordIds.map((landlord_id) => ({ plot_id: plotId!, landlord_id })))
        if (llInsErr) sideError ??= `Ownership: ${llInsErr.message}`
      }

      const { error: chDelErr } = await supabase.from('plot_charges').delete().eq('plot_id', plotId)
      if (chDelErr) sideError ??= `Charges: ${chDelErr.message}`

      if (!chDelErr && charges.length > 0) {
        const chargeRows = charges
          .filter((c) => c.label.trim())
          .map((c, idx) => ({
            plot_id: plotId!,
            label: c.label.trim(),
            charge_type: c.charge_type,
            value: parseFloat(c.value) || 0,
            display_order: idx,
          }))

        if (chargeRows.length > 0) {
          const { error: chInsErr } = await supabase.from('plot_charges').insert(chargeRows)
          if (chInsErr) sideError ??= `Charges: ${chInsErr.message}`
        }
      }
    }

    if (sideError) {
      setSaving(false)
      setError(
        isEdit
          ? `Plot details saved, but this part failed — ${sideError}. Fix it and save again.`
          : `Plot was created, but this part failed — ${sideError}. Open the plot from the plots list and save again (saving here would create a duplicate).`,
      )
      return
    }

    setSaving(false)
    showToast(isEdit ? 'Plot saved.' : 'Plot created.')

    if (!isEdit && plotId) {
      router.push(`/admin/projects/${projectId}/plots/${plotId}`)
    }
  }

  async function handleDelete() {
    if (!plot) return
    if (!confirm(`Delete plot "${plot.plot_identifier}"? This cannot be undone.`)) return

    setDeleting(true)
    const supabase = createBrowserClient()
    const { error: delError } = await supabase.from('plots').delete().eq('id', plot.id)
    if (delError) {
      setDeleting(false)
      setError(`Could not delete plot: ${delError.message}`)
      return
    }
    router.push(`/admin/projects/${projectId}/plots`)
  }

  async function handleAddImage(publicUrl: string) {
    if (!plot) return
    const supabase = createBrowserClient()
    const { data, error: imgError } = await supabase
      .from('plot_images')
      .insert({ plot_id: plot.id, image_url: publicUrl, display_order: images.length })
      .select()
      .single()

    if (imgError) setError(`Could not add image: ${imgError.message}`)
    if (data) setImages((prev) => [...prev, data])
  }

  async function handleRemoveImage(imageId: string) {
    if (!plot) return
    const supabase = createBrowserClient()
    const { error: rmError } = await supabase.from('plot_images').delete().eq('id', imageId)
    if (rmError) {
      setError(`Could not remove image: ${rmError.message}`)
      return
    }
    setImages((prev) => prev.filter((img) => img.id !== imageId))
  }

  async function handleAddDocument() {
    if (!plot || !newDocName.trim() || !pendingDocUrl) return
    setAddingDoc(true)
    setDocError(null)
    const supabase = createBrowserClient()
    const { data, error: insertError } = await supabase
      .from('plot_documents')
      .insert({ plot_id: plot.id, display_name: newDocName.trim(), file_url: pendingDocUrl })
      .select()
      .single()

    setAddingDoc(false)
    if (insertError || !data) {
      setDocError(insertError?.message ?? 'Could not attach document.')
      return
    }

    setDocuments((prev) => [...prev, data])
    setNewDocName('')
    setPendingDocUrl(null)
    // Reset the upload widget so the next document starts clean.
    setDocUploadKey((k) => k + 1)
  }

  async function handleRemoveDocument(docId: string) {
    if (!plot) return
    setDocError(null)
    const supabase = createBrowserClient()
    const { error: delError } = await supabase.from('plot_documents').delete().eq('id', docId)
    if (delError) {
      setDocError(delError.message)
      return
    }
    setDocuments((prev) => prev.filter((d) => d.id !== docId))
  }

  return (
    <div className="space-y-8">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg text-sm text-white bg-gray-900 shadow-lg">
          {toast}
        </div>
      )}

      {/* Core details */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-5">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Details</h2>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Plot Identifier <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. P1-01"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
            <p className="mt-1 text-xs text-gray-400">Alphanumeric and hyphens only. Unique per project.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phase</label>
            <input
              type="text"
              value={phaseName}
              onChange={(e) => setPhaseName(e.target.value)}
              placeholder="e.g. Phase 1"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Facing</label>
            <select
              value={facing}
              onChange={(e) => setFacing(e.target.value as PlotFacing | '')}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            >
              <option value="">— Select —</option>
              {FACING_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Width (ft)</label>
            <input
              type="number"
              min="0"
              value={widthFt}
              onChange={(e) => setWidthFt(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Depth (ft)</label>
            <input
              type="number"
              min="0"
              value={depthFt}
              onChange={(e) => setDepthFt(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Area (sqft)</label>
            <input
              type="number"
              min="0"
              value={areaSqft}
              onChange={(e) => setAreaSqft(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Survey Number</label>
            <input
              type="text"
              value={surveyNumber}
              onChange={(e) => setSurveyNumber(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Site Dimension (ft)</label>
          <div className="grid grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-gray-400 mb-1">North</label>
              <input
                type="number"
                min="0"
                step="any"
                value={northFt}
                onChange={(e) => setNorthFt(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">South</label>
              <input
                type="number"
                min="0"
                step="any"
                value={southFt}
                onChange={(e) => setSouthFt(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">East</label>
              <input
                type="number"
                min="0"
                step="any"
                value={eastFt}
                onChange={(e) => setEastFt(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-400 mb-1">West</label>
              <input
                type="number"
                min="0"
                step="any"
                value={westFt}
                onChange={(e) => setWestFt(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Ownership — internal metadata, never shown to clients */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Ownership</h2>
          <p className="mt-1 text-xs text-gray-400">
            Landlord(s) who own this plot. Internal only — never shown on the public site.
          </p>
        </div>

        {landlords.length === 0 ? (
          <p className="text-sm text-gray-400">No landlords yet — add the first one below.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {landlords.map((ll) => {
              const selected = selectedLandlordIds.includes(ll.id)
              return (
                <button
                  key={ll.id}
                  type="button"
                  onClick={() => toggleLandlord(ll.id)}
                  aria-pressed={selected}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm transition-colors ${
                    selected
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: ll.color }}
                  />
                  {ll.name}
                  {selected && <span className="text-xs">✓</span>}
                </button>
              )
            })}
          </div>
        )}

        <div className="flex gap-2 items-center border-t border-gray-100 pt-4">
          <input
            type="text"
            placeholder="New landlord name"
            value={newLandlordName}
            onChange={(e) => setNewLandlordName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddLandlord() } }}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
          />
          <button
            type="button"
            onClick={handleAddLandlord}
            disabled={!newLandlordName.trim() || addingLandlord}
            className="px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50"
          >
            {addingLandlord ? 'Adding…' : '+ Add landlord'}
          </button>
        </div>
        {landlordError && <p className="text-xs text-red-600">{landlordError}</p>}
        <p className="text-xs text-gray-400">
          Ownership is saved with the plot. Colours can be changed from the Site View page.
        </p>
      </section>

      {/* Pricing */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-5">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Pricing</h2>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Cost per sqft (₹)</label>
            <input
              type="number"
              min="0"
              value={costPerSqft}
              onChange={(e) => setCostPerSqft(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Total Price (₹)</label>
            <div className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm bg-gray-50 text-gray-700 font-medium flex items-center min-h-10">
              {calculatedTotal !== null ? `₹ ${calculatedTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}
            </div>
            <p className="mt-1 text-xs text-gray-400">Calculated from cost/sqft, area, and charges.</p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <label className="text-sm font-medium text-gray-700">Additional Charges</label>
            <button
              type="button"
              onClick={addCharge}
              className="text-xs text-gray-500 hover:text-gray-900 underline"
            >
              + Add charge
            </button>
          </div>

          {charges.length === 0 ? (
            <p className="text-xs text-gray-400">No additional charges.</p>
          ) : (
            <div className="space-y-2">
              {charges.map((charge, i) => (
                <div key={i} className="flex gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Label"
                    value={charge.label}
                    onChange={(e) => updateCharge(i, 'label', e.target.value)}
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                  <select
                    value={charge.charge_type}
                    onChange={(e) => updateCharge(i, 'charge_type', e.target.value)}
                    className="px-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  >
                    <option value="per_sqft">₹/sqft</option>
                    <option value="percentage">%</option>
                    <option value="flat">₹</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Value"
                    value={charge.value}
                    onChange={(e) => updateCharge(i, 'value', e.target.value)}
                    className="w-24 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
                  />
                  <button
                    type="button"
                    onClick={() => removeCharge(i)}
                    className="text-gray-400 hover:text-red-600 transition-colors text-sm"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Gallery — only available after plot is created */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Gallery</h2>

        {!isEdit ? (
          <p className="text-sm text-gray-400">Save the plot first to upload images.</p>
        ) : (
          <>
            {images.length > 0 && (
              <div className="grid grid-cols-4 gap-3 mb-4">
                {images.map((img) => (
                  <div key={img.id} className="relative group rounded-lg overflow-hidden border border-gray-200 aspect-square bg-gray-50">
                    <img
                      src={img.image_url}
                      alt=""
                      className="w-full h-full object-contain"
                    />
                    <button
                      onClick={() => handleRemoveImage(img.id)}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <FileUpload
        companyId={companyId}
              label="Add image"
              bucket="plot-gallery"
              storagePath={`${projectId}/${plot!.id}/${Date.now()}.jpg`}
              accept="image/*"
              hint="Recommended: 1600×900px (16:9), landscape. The gallery shows the whole image, so any ratio works — 16:9 fills the frame best."
              onUpload={handleAddImage}
            />
          </>
        )}
      </section>

      {/* 360 Tour */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">360° Tour</h2>

        {!isEdit ? (
          <p className="text-sm text-gray-400">Save the plot first to upload a 360° image.</p>
        ) : (
          <FileUpload
        companyId={companyId}
            label="360° panorama image"
            bucket="plot-360"
            storagePath={`${projectId}/${plot!.id}/tour.jpg`}
            accept="image/*"
            currentUrl={tour360Url || null}
            onUpload={(rawUrl) => {
              // Fixed storage path — cache-bust so a replaced panorama shows everywhere.
              const url = `${rawUrl.split('?')[0]}?v=${Date.now()}`
              setTour360Url(url)
              const supabase = createBrowserClient()
              supabase
                .from('plots')
                .update({ tour_360_url: url })
                .eq('id', plot!.id)
                .then(({ error }) => {
                  if (error) setTour360Url(plot?.tour_360_url ?? '')
                })
            }}
          />
        )}
      </section>

      {/* Documents */}
      <section className="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Documents</h2>

        {!isEdit ? (
          <p className="text-sm text-gray-400">Save the plot first to attach documents.</p>
        ) : (
          <>
            {documents.length > 0 ? (
              <div className="space-y-2 mb-4">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between px-3 py-2 bg-gray-50 border border-gray-200 rounded-md"
                  >
                    <span className="text-sm text-gray-700">{doc.display_name}</span>
                    <button
                      onClick={() => handleRemoveDocument(doc.id)}
                      className="text-xs text-gray-400 hover:text-red-600 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400 mb-4">No documents attached yet.</p>
            )}

            <div className="space-y-3 border-t border-gray-100 pt-4">
              <p className="text-xs font-medium text-gray-500">
                Add {documents.length > 0 ? 'another ' : ''}document — you can attach as many as you need.
              </p>
              <input
                type="text"
                placeholder="Document display name (e.g. Title Deed)"
                value={newDocName}
                onChange={(e) => setNewDocName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900"
              />
              <FileUpload
        companyId={companyId}
                key={docUploadKey}
                label="Upload document (PDF)"
                bucket="plot-docs"
                storagePath={`${projectId}/${plot!.id}/${Date.now()}.pdf`}
                accept=".pdf"
                isPrivate
                onUpload={(path) => setPendingDocUrl(path)}
              />
              {pendingDocUrl && (
                <button
                  type="button"
                  onClick={handleAddDocument}
                  disabled={!newDocName.trim() || addingDoc}
                  className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
                >
                  {addingDoc ? 'Attaching…' : 'Attach Document'}
                </button>
              )}
              {docError && <p className="text-xs text-red-600">{docError}</p>}
            </div>
          </>
        )}
      </section>

      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between pb-8">
        {isEdit ? (
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="px-4 py-2 text-sm font-medium text-red-600 border border-red-200 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            {deleting ? 'Deleting…' : 'Delete Plot'}
          </button>
        ) : (
          <div />
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-6 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50"
        >
          {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Plot'}
        </button>
      </div>
    </div>
  )
}
