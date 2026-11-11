/**
 * Workspace domain types — the shapes every calculation works on.
 *
 * Pure data: no Supabase row types, no React. The repository layer maps database
 * rows (snake_case, `op_*` tables) into these; the demo fixture maps the demo seed
 * into them. Dates are ISO `YYYY-MM-DD` strings; money is a plain number (rupees).
 * A value the user never entered is `null` — never 0.
 */

export type Stage = 'prospect' | 'site_visit' | 'loi' | 'term_signed' | 'agreement_signed';
export type Billing = 'monthly' | 'quarterly';
export type DocCategory =
  | 'Lease agreement' | 'Fact sheet' | 'Floor plan' | 'Occupancy certificate'
  | 'Parking agreement' | 'Invoice' | 'Photo' | 'Other';

export type Building = {
  id: string;
  code: string;
  name: string;
  city: string;
  region: string | null;
  microMarket: string | null;
  address: string | null;
  handoverRent: number | null;
  currentRent: number | null;
  lockinEnd: string | null;
  lockinStatus: string | null;
  totalArea: number | null;
  totalSeats: number | null;
  avgPrice: number | null;
  targetPrice: number | null;
  currentRevenue: number | null;
  parkingSlots: number | null;
  parkingCost: number | null;
  parkingRevenue: number | null;
};

export type Floor = {
  id: string;
  buildingId: string;
  label: string;
  level: number | null;
  type: string | null;
  leasable: boolean;
  totalSeats: number | null;
  rentableSeats: number | null;
  targetSeats: number | null;
  chargeableArea: number | null;
  carpetArea: number | null;
};

/** Shown on screen as an "Client"; "client" in BookSFT means BookSFT's own customer. */
export type Client = { id: string; name: string; alias: string; industry: string | null };

export type Agreement = {
  id: string;
  clientId: string;
  stage: Stage;
  manager: string | null;
  signedDate: string | null;
  startDate: string;
  endDate: string | null;
  workstations: number;
  pricePerWs: number | null;
  billing: Billing | null;
  lockinMonths: number | null;
  noticeMonths: number | null;
  deposit: number | null;
  broker: string | null;
  brokerPct: number | null;
  escalationPct: number | null;
};

export type Allocation = {
  id: string;
  agreementId: string;
  floorId: string;
  workstations: number;
  startDate: string;
  endDate: string | null;
};

/** Shown on screen as a "Landlord lease". */
export type Lease = {
  id: string;
  buildingId: string;
  landlord: string;
  startDate: string;
  endDate: string | null;
  lockinMonths: number | null;
  noticeMonths: number | null;
  rent: number | null;
  cam: number | null;
  escalationPct: number | null;
};

export type OperatingCost = {
  id: string;
  buildingId: string;
  category: string;
  description: string | null;
  amount: number | null;
  startDate: string;
  endDate: string | null;
};

export type ClientCharge = {
  id: string;
  agreementId: string;
  floorId: string;
  category: string;
  description: string | null;
  amount: number | null;
  startDate: string;
  endDate: string | null;
};

/** One company's whole workspace portfolio — the input to every calculation. */
export type Snapshot = {
  buildings: Building[];
  floors: Floor[];
  clients: Client[];
  agreements: Agreement[];
  allocations: Allocation[];
  leases: Lease[];
  costs: OperatingCost[];
  charges: ClientCharge[];
};

/** A figure that may be missing: `value` null means "Not available", with `reason` saying why. */
export type Figure = { value: number | null; reason: string | null };
