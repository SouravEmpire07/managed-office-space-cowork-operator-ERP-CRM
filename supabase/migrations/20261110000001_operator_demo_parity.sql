-- Workspace demo parity (WORKSPACE_DEMO_PARITY_PLAN.md).
-- 1. Floors can be typed "Managed office" (the demo's list).
-- 2. A building document records whether its scanned values were used to fill the building.

alter table public.op_floors drop constraint if exists op_floors_type;
alter table public.op_floors
  add constraint op_floors_type
  check (type in ('Office', 'Coworking', 'Managed office', 'Amenity', 'Parking', 'Retail', 'Other'));

alter table public.op_documents
  add column if not exists scanned boolean not null default false;
