import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { withCors, handleCorsPreflight } from "@/lib/cors";
import { guardSubmission } from "@/lib/abuse-guard";
import { companyIdFromRequestHost } from "@/lib/tenant-server";
import { V1_SCHEMA } from '@/lib/supabase/schema'

// Fri / Sat / Sun only
const OPEN_DAYS = new Set([0, 5, 6]); // Sun, Fri, Sat

// 9 AM – 4 PM hourly (last slot 4 PM for ~1h visits before 5 PM close)
const ALLOWED_TIMES = new Set([
  "09:00","10:00","11:00","12:00","13:00","14:00","15:00","16:00",
]);

function timeLabel(time: string): string {
  const h = parseInt(time.split(":")[0], 10);
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h === 12 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:00 ${period}`;
}

// Map an hourly slot to PDIM's coarse time_slot enum
function timeSlot(time: string): Database["public"]["Enums"]["time_slot"] {
  const h = parseInt(time.split(":")[0], 10);
  if (h < 12) return "morning";
  if (h < 16) return "afternoon";
  return "evening";
}

function isPast(dateStr: string): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return new Date(dateStr + "T00:00:00") < today;
}

async function handlePOST(request: NextRequest) {
  let body: {
    name?: string; phone?: string; email?: string;
    date?: string; time?: string;
    ownTransport?: boolean; notes?: string;
    project?: string; plot?: string;
    device_id?: string; captcha_token?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { name, phone, email, date, time, ownTransport = false, notes, project, plot, device_id, captcha_token } = body;

  // ── Validation ────────────────────────────────────────────────────────────────
  if (!name?.trim())
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  if (!phone || !/^\d{10}$/.test(phone))
    return NextResponse.json({ error: "A valid 10-digit phone number is required" }, { status: 400 });
  if (!date)
    return NextResponse.json({ error: "Date is required" }, { status: 400 });
  if (!time)
    return NextResponse.json({ error: "Time is required" }, { status: 400 });
  if (isPast(date))
    return NextResponse.json({ error: "Cannot book a date in the past" }, { status: 400 });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return NextResponse.json({ error: "Invalid email address" }, { status: 400 });

  const day = new Date(date + "T00:00:00").getDay();
  if (!OPEN_DAYS.has(day))
    return NextResponse.json({ error: "Please select a Friday, Saturday, or Sunday" }, { status: 400 });
  if (!ALLOWED_TIMES.has(time))
    return NextResponse.json({ error: "Please select a time between 9 AM and 4 PM" }, { status: 400 });

  // Anti-abuse: CAPTCHA (when configured) + per-phone/IP/device quota. Refresh-proof.
  const guard = await guardSubmission({
    request,
    kind: "booking",
    phone,
    deviceId: device_id,
    captchaToken: captcha_token,
  });
  if (!guard.ok) {
    const msg = guard.error === "captcha_failed"
      ? "Verification failed. Please complete the check and try again."
      : "Too many requests. Please try again later.";
    return NextResponse.json({ error: msg }, { status: guard.status });
  }

  // ── PDIM Supabase client + project lookup ─────────────────────────────────────
  // Resolve the booked project (id for the PDIM booking row, name for the note).
  // Best-effort: never block the booking if this lookup fails.
  const pdim = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } }
  );

  // Which company's site this booking came from (tenant = request host).
  // Project slugs are only unique per company, so the lookup is scoped to it.
  let companyId: string | null = await companyIdFromRequestHost(request);

  let projectId: string | null = null;
  let projectName: string | null = null;
  if (project) {
    try {
      let query = pdim.from("projects").select("id, name, company_id").eq("slug", project);
      if (companyId) query = query.eq("company_id", companyId);
      const { data: proj } = await query.maybeSingle();
      projectId = proj?.id ?? null;
      projectName = proj?.name ?? null;
      companyId = proj?.company_id ?? companyId;
    } catch (e) {
      console.error("Book project lookup threw:", e);
    }
  }

  // Fall back to the raw slug if the name couldn't be resolved.
  const projectLabel = projectName ?? project ?? null;

  // ── Pickup note (stored in lead_engagements) ──────────────────────────────────
  // Append the selected plot + project so the lead carries what the visitor was
  // looking at (e.g. "… | Plot: P2-01 | Project: Manchanbale").
  const basePickupNote = ownTransport
    ? "Booked via website — own transport, no pickup needed."
    : `Booked via website — ${notes?.trim() || "pickup point not specified"}`;
  const noteTags: string[] = [];
  if (plot?.trim()) noteTags.push(`Plot: ${plot.trim()}`);
  if (projectLabel) noteTags.push(`Project: ${projectLabel}`);
  const pickupNote = noteTags.length
    ? `${basePickupNote} | ${noteTags.join(" | ")}`
    : basePickupNote;

  // ── PDIM DB (site_visit_bookings) — source of truth, must succeed ────────────
  // Saved FIRST so a CRM outage or missing XBOT_* config can never lose a booking
  // (CLAUDE.md: "Never block lead submission on CRM push failure").
  const { error: pdimErr } = await pdim
    .from("site_visit_bookings")
    .insert({
      name: name.trim(),
      phone,
      preferred_date: date,
      preferred_time_slot: timeSlot(time),
      project_id: projectId,
      company_id: companyId,
    });

  if (pdimErr) {
    console.error("Book PDIM insert error:", pdimErr.message);
    return NextResponse.json({ error: "Booking failed. Please try again." }, { status: 500 });
  }

  // ── Xbot CRM (leads / lead_engagements) — best-effort, never blocks the booking ─
  if (process.env.XBOT_SUPABASE_URL && process.env.XBOT_SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const xbot = createClient(
        process.env.XBOT_SUPABASE_URL,
        process.env.XBOT_SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } }
      );

      // Upsert by phone
      const { data: existing, error: lookupErr } = await xbot
        .from("leads")
        .select("id")
        .eq("phone", phone)
        .maybeSingle();
      if (lookupErr) throw lookupErr;

      let leadId: string | null = null;
      if (existing) {
        const { error } = await xbot
          .from("leads")
          .update({
            status: "SITE_VISIT_SCHEDULED",
            callback_date: date,
            callback_time: timeLabel(time),
            ...(email?.trim() ? { email: email.trim() } : {}),
            last_interaction_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        if (error) throw error;
        leadId = existing.id;
      } else {
        const { data: inserted, error } = await xbot
          .from("leads")
          .insert({
            name: name.trim(),
            phone,
            email: email?.trim() || null,
            status: "SITE_VISIT_SCHEDULED",
            callback_date: date,
            callback_time: timeLabel(time),
          })
          .select("id")
          .single();
        if (error) throw error;
        leadId = inserted?.id ?? null;
      }

      // Record pickup info as engagement note
      if (leadId) {
        await xbot.from("lead_engagements").insert({
          lead_id: leadId,
          engagement_type: "new_lead",
          outcome: "positive",
          notes: pickupNote,
        });
      }
    } catch (e) {
      console.error("Book xbot sync failed:", e);
    }
  }

  return NextResponse.json({ ok: true });
}

export const POST = withCors(handlePOST);
export const OPTIONS = handleCorsPreflight;
