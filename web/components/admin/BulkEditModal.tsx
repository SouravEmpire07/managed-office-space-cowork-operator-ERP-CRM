'use client'

import { useRef, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import { calculateTotalPrice } from '@/lib/pricing'
import type { Database, Enums } from '@/types/database'

type PlotStatus = Enums<'plot_status'>
type PlotFacing = Enums<'plot_facing'>
type PlotUpdate = Database['public']['Tables']['plots']['Update']

interface Charge {
  label: string
  charge_type: 'percentage' | 'flat' | 'per_sqft'
  value: string
}

interface Props {
  plotIds: string[]
  projectId: string
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
  onClose: () => void
  onSuccess: (message: string) => void
}

const STATUS_OPTIONS: PlotStatus[] = ['available', 'booked', 'sold', 'blocked', 'negotiation']
const FACING_OPTIONS: PlotFacing[] = [
  'North', 'South', 'East', 'West',
  'North-East', 'North-West', 'South-East', 'South-West',
]

const fieldCls =
  'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent disabled:bg-gray-50 disabled:text-gray-400'

export default function BulkEditModal({ plotIds, projectId, companyId, onClose, onSuccess }: Props) {
  const count = plotIds.length

  // Each section is opt-in via its own checkbox — only enabled ones are written.
  const [applyPhase, setApplyPhase] = useState(false)
  const [phase, setPhase] = useState('')

  const [applyStatus, setApplyStatus] = useState(false)
  const [status, setStatus] = useState<PlotStatus>('available')

  const [applyFacing, setApplyFacing] = useState(false)
  const [facing, setFacing] = useState<PlotFacing>('North')

  const [applyDims, setApplyDims] = useState(false)
  const [widthFt, setWidthFt] = useState('')
  const [depthFt, setDepthFt] = useState('')
  const [areaSqft, setAreaSqft] = useState('')

  const [applyPricing, setApplyPricing] = useState(false)
  const [costPerSqft, setCostPerSqft] = useState('')
  const [charges, setCharges] = useState<Charge[]>([])

  const previewArea = applyDims && areaSqft ? areaSqft : '1000'
  const calculatedPreview = calculateTotalPrice(costPerSqft, previewArea, charges)

  const [applyDoc, setApplyDoc] = useState(false)
  const [docName, setDocName] = useState('')
  const [docFile, setDocFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function addCharge() {
    setCharges((prev) => [...prev, { label: '', charge_type: 'percentage', value: '' }])
  }
  function removeCharge(i: number) {
    setCharges((prev) => prev.filter((_, idx) => idx !== i))
  }
  function updateCharge(i: number, field: keyof Charge, val: string) {
    setCharges((prev) => prev.map((c, idx) => (idx === i ? { ...c, [field]: val } : c)))
  }

  async function handleConfirm() {
    setError(null)

    if (!applyPhase && !applyStatus && !applyFacing && !applyDims && !applyPricing && !applyDoc) {
      setError('Enable at least one field to apply.')
      return
    }

    // ── Build the plain column update (phase / status / facing / dimensions) ──
    const update: PlotUpdate = {}
    if (applyPhase) update.phase_name = phase.trim() || null
    if (applyStatus) update.status = status
    if (applyFacing) update.facing = facing
    if (applyDims) {
      update.width_ft = widthFt ? parseInt(widthFt) : null
      update.depth_ft = depthFt ? parseInt(depthFt) : null
      update.area_sqft = areaSqft ? parseFloat(areaSqft) : null
    }

    if (applyPricing) {
      for (const c of charges) {
        if (!c.label.trim()) {
          setError('All charge labels are required.')
          return
        }
      }
      if (!costPerSqft && charges.length === 0) {
        setError('Either cost per sqft or charges must be provided.')
        return
      }
    }

    if (applyDoc && (!docFile || !docName.trim())) {
      setError('A document file and display name are required to attach a document.')
      return
    }

    setSaving(true)
    const supabase = createBrowserClient()

    try {
      // ── Plain column update ──
      if (Object.keys(update).length > 0) {
        setProgress('Updating plot details…')
        const { error: updErr } = await supabase.from('plots').update(update).in('id', plotIds)
        if (updErr) throw new Error(updErr.message)
      }

      // ── Pricing (fetch plots, calculate totals, update individually) ──
      if (applyPricing) {
        setProgress('Applying pricing…')
        const parsedCharges = charges.map((c, idx) => ({
          label: c.label.trim(),
          charge_type: c.charge_type,
          value: parseFloat(c.value) || 0,
          display_order: idx,
        }))

        // Update cost_per_sqft and total_price only if costPerSqft is provided
        if (costPerSqft) {
          const { data: plots, error: fetchErr } = await supabase
            .from('plots')
            .select('id, area_sqft')
            .in('id', plotIds)

          if (fetchErr) throw new Error(fetchErr.message)
          if (!plots || plots.length === 0) throw new Error('No plots found')

          const costPerSqftNum = parseFloat(costPerSqft)

          // Calculate total for each plot based on its area
          const updates = plots.map((plot) => {
            const area = plot.area_sqft || 0
            let total = costPerSqftNum * area

            parsedCharges.forEach((charge) => {
              if (charge.charge_type === 'percentage') {
                total += (charge.value / 100) * (costPerSqftNum * area)
              } else if (charge.charge_type === 'flat') {
                total += charge.value
              } else if (charge.charge_type === 'per_sqft') {
                total += charge.value * area
              }
            })

            return {
              id: plot.id,
              cost_per_sqft: costPerSqftNum,
              total_price: total,
            }
          })

          // Update each plot with its calculated total
          for (const plotUpdate of updates) {
            const { error: updateErr } = await supabase
              .from('plots')
              .update({ cost_per_sqft: plotUpdate.cost_per_sqft, total_price: plotUpdate.total_price })
              .eq('id', plotUpdate.id)

            if (updateErr) throw new Error(updateErr.message)
          }
        }

        // Upsert charges for each plot (delete matching labels, insert new ones)
        if (parsedCharges.length > 0) {
          const chargeLabels = parsedCharges.map((c) => c.label)

          // Delete existing charges with matching labels for these plots
          const { error: deleteErr } = await supabase
            .from('plot_charges')
            .delete()
            .in('plot_id', plotIds)
            .in('label', chargeLabels)

          if (deleteErr) throw new Error(deleteErr.message)

          // Insert new charges for each plot
          const chargeInserts = plotIds.flatMap((plotId) =>
            parsedCharges.map((charge) => ({
              plot_id: plotId,
              label: charge.label,
              charge_type: charge.charge_type,
              value: charge.value,
              display_order: charge.display_order,
            }))
          )

          const { error: insertErr } = await supabase.from('plot_charges').insert(chargeInserts)
          if (insertErr) throw new Error(insertErr.message)
        }
      }

      // ── Document (upload once, link to every plot) ──
      if (applyDoc && docFile) {
        setProgress('Uploading document…')
        const ext = docFile.name.split('.').pop() ?? 'pdf'
        const storagePath = `${companyId}/${projectId}/shared-docs/${Date.now()}.${ext}`
        const res = await fetch('/api/storage/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ bucket: 'plot-docs', path: storagePath, content_type: docFile.type }),
        })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          throw new Error((body as { error?: string }).error ?? 'Failed to get upload URL')
        }
        const { upload_url } = (await res.json()) as { upload_url: string }
        const putRes = await fetch(upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': docFile.type },
          body: docFile,
        })
        if (!putRes.ok) throw new Error('File upload failed')

        setProgress('Linking document…')
        const { error: docErr } = await supabase.from('plot_documents').insert(
          plotIds.map((plotId) => ({
            plot_id: plotId,
            display_name: docName.trim(),
            file_url: storagePath,
          }))
        )
        if (docErr) throw new Error(docErr.message)
      }

      onSuccess(`Updated ${count} plot${count !== 1 ? 's' : ''}.`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setSaving(false)
      setProgress(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-6 py-4 border-b border-gray-200 shrink-0">
          <h2 className="text-base font-semibold text-gray-900">Edit {count} Selected Plot{count !== 1 ? 's' : ''}</h2>
          <p className="text-sm text-gray-400 mt-0.5">Toggle a field to apply it. Untouched fields are left unchanged.</p>
        </div>

        <div className="px-6 py-5 space-y-5 overflow-y-auto">
          {/* ── Phase ── */}
          <Section title="Phase" enabled={applyPhase} onToggle={setApplyPhase}>
            <input
              type="text"
              value={phase}
              disabled={!applyPhase}
              onChange={(e) => setPhase(e.target.value)}
              placeholder="e.g. Phase 1 (leave empty to clear)"
              className={fieldCls}
            />
          </Section>

          {/* ── Status ── */}
          <Section title="Status" enabled={applyStatus} onToggle={setApplyStatus}>
            <select value={status} disabled={!applyStatus} onChange={(e) => setStatus(e.target.value as PlotStatus)} className={fieldCls}>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s} className="capitalize">{s}</option>
              ))}
            </select>
          </Section>

          {/* ── Facing ── */}
          <Section title="Facing" enabled={applyFacing} onToggle={setApplyFacing}>
            <select value={facing} disabled={!applyFacing} onChange={(e) => setFacing(e.target.value as PlotFacing)} className={fieldCls}>
              {FACING_OPTIONS.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </Section>

          {/* ── Dimensions ── */}
          <Section title="Dimensions" enabled={applyDims} onToggle={setApplyDims}>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Width (ft)</label>
                <input type="number" min="0" value={widthFt} disabled={!applyDims} onChange={(e) => setWidthFt(e.target.value)} className={fieldCls} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Depth (ft)</label>
                <input type="number" min="0" value={depthFt} disabled={!applyDims} onChange={(e) => setDepthFt(e.target.value)} className={fieldCls} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Area (sqft)</label>
                <input type="number" min="0" value={areaSqft} disabled={!applyDims} onChange={(e) => setAreaSqft(e.target.value)} className={fieldCls} />
              </div>
            </div>
          </Section>

          {/* ── Pricing ── */}
          <Section title="Pricing & charges" enabled={applyPricing} onToggle={setApplyPricing}>
            <p className="text-xs text-gray-400 -mt-1 mb-2">Overwrites existing pricing and charges on each plot. Total is calculated per plot based on its area.</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Cost per sqft (₹)</label>
                <input type="number" min="0" value={costPerSqft} disabled={!applyPricing} onChange={(e) => setCostPerSqft(e.target.value)} placeholder="5000" className={fieldCls} />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Total price preview (₹)</label>
                <div className="px-3 py-2 border border-gray-300 rounded-md text-sm bg-gray-50 text-gray-700 font-medium flex items-center min-h-10">
                  {calculatedPreview !== null ? `₹ ${calculatedPreview.toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—'}
                </div>
                <p className="mt-1 text-xs text-gray-400">{applyDims ? 'Based on new area' : `Based on sample 1000 sqft`}</p>
              </div>
            </div>
            <div className="mt-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-gray-600">Additional Charges</span>
                <button type="button" disabled={!applyPricing} onClick={addCharge} className="text-xs text-gray-500 hover:text-gray-900 underline disabled:opacity-40 disabled:no-underline">
                  + Add charge
                </button>
              </div>
              {charges.length === 0 && <p className="text-xs text-gray-400">No additional charges.</p>}
              <div className="space-y-2">
                {charges.map((charge, i) => (
                  <div key={i} className="flex gap-2 items-start">
                    <input type="text" placeholder="Label" value={charge.label} disabled={!applyPricing} onChange={(e) => updateCharge(i, 'label', e.target.value)} className={fieldCls + ' flex-1'} />
                    <select value={charge.charge_type} disabled={!applyPricing} onChange={(e) => updateCharge(i, 'charge_type', e.target.value)} className="px-2 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 disabled:bg-gray-50">
                      <option value="per_sqft">₹/sqft</option>
                      <option value="percentage">%</option>
                      <option value="flat">₹</option>
                    </select>
                    <input type="number" min="0" placeholder="Value" value={charge.value} disabled={!applyPricing} onChange={(e) => updateCharge(i, 'value', e.target.value)} className="w-24 px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 disabled:bg-gray-50" />
                    <button type="button" disabled={!applyPricing} onClick={() => removeCharge(i)} className="px-2 py-2 text-gray-400 hover:text-red-600 transition-colors disabled:opacity-40" aria-label="Remove charge">✕</button>
                  </div>
                ))}
              </div>
            </div>
          </Section>

          {/* ── Document ── */}
          <Section title="Attach document" enabled={applyDoc} onToggle={setApplyDoc}>
            <p className="text-xs text-gray-400 -mt-1 mb-1">Uploads once and links to each selected plot.</p>
            <input type="text" value={docName} disabled={!applyDoc} onChange={(e) => setDocName(e.target.value)} placeholder="Display name (e.g. Floor Plan)" className={fieldCls} />
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
              disabled={!applyDoc}
              onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <button
              type="button"
              disabled={!applyDoc}
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-left text-gray-500 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {docFile ? docFile.name : 'Choose file…'}
            </button>
          </Section>

          {progress && <p className="text-xs text-blue-600">{progress}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3 shrink-0">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={handleConfirm} disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors disabled:opacity-50">
            {saving ? 'Applying…' : `Apply to ${count} plot${count !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}

function Section({
  title,
  enabled,
  onToggle,
  children,
}: {
  title: string
  enabled: boolean
  onToggle: (v: boolean) => void
  children: React.ReactNode
}) {
  return (
    <div className={`rounded-lg border p-4 transition-colors ${enabled ? 'border-gray-300 bg-white' : 'border-gray-200 bg-gray-50'}`}>
      <label className="flex items-center gap-2 mb-3 cursor-pointer select-none">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} className="rounded" />
        <span className="text-sm font-medium text-gray-800">{title}</span>
      </label>
      {children}
    </div>
  )
}
