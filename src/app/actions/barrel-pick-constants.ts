export const BARREL_TYPES = ['Double Oaked', 'Double Double Oaked', 'Cigar Cask', 'Barrel Select', 'TBD'] as const;
export type BarrelType = typeof BARREL_TYPES[number];

export const CUSTOMER_TYPES = ['Corporation', 'Influencer', 'Nonprofit', 'Wholesale Account', 'Other'] as const;
export type CustomerType = typeof CUSTOMER_TYPES[number];

export const PIPELINE_STAGES = [
  'prospect', 'scheduled', 'picked', 'in_production',
  'ready_for_delivery', 'delivered', 'completed', 'closed', 'cancelled',
] as const;
export type PipelineStage = typeof PIPELINE_STAGES[number];

export const STAGE_LABELS: Record<PipelineStage, string> = {
  prospect: 'Prospect', scheduled: 'Scheduled', picked: 'Picked',
  in_production: 'In Production', ready_for_delivery: 'Ready for Delivery',
  delivered: 'Delivered', completed: 'Completed', closed: 'Closed', cancelled: 'Cancelled',
};

/** Stages a pick can be closed out from (everything still open). */
export const isOpenStage = (s: PipelineStage) => s !== 'closed' && s !== 'cancelled';
/** Barrel types a pick can be closed out as (TBD isn't allowed when closing). */
export const CLOSE_OUT_TYPES = ['Barrel Select', 'Cigar Cask', 'Double Double Oaked', 'Double Oaked'] as const;

export const CHECKLIST_STEPS = [
  'CRF Submitted',
  'Label Proof Received',
  'Label Approved by Customer',
  'Labels Ordered',
  'Labels Arrived',
  'Bottling Scheduled',
  'Bottling Complete',
  'Invoiced',
  'Payment Received',
  'Delivery Scheduled',
  'Delivered',
] as const;

export const BARREL_DEFAULTS: Record<BarrelType, {
  price: number | null;
  fullYield: number | null;
  halfYield: number | null;
}> = {
  'Double Oaked':        { price: 74.99,  fullYield: 280, halfYield: 140 },
  'Double Double Oaked': { price: 104.99, fullYield: 250, halfYield: 125 },
  'Cigar Cask':          { price: 104.99, fullYield: 250, halfYield: null },
  'Barrel Select':       { price: 114.99, fullYield: 250, halfYield: null },
  'TBD':                 { price: null,   fullYield: null, halfYield: null },
};

export interface BarrelPick {
  id: string;
  customer_name: string;
  customer_type: CustomerType;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  barrel_type: BarrelType | null;
  is_half_barrel: boolean | null;
  price_per_bottle: number | null;
  expected_yield: number | null;
  actual_yield: number | null;
  total_value: number | null;
  status: PipelineStage;
  pick_date: string | null;
  barrel_selected: string | null;
  bottling_date: string | null;
  delivery_date: string | null;
  labels_ordered: boolean;
  paid: boolean;
  rep_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  account_id: string | null;
  closed_at: string | null;
  closed_by: string | null;
  close_notes: string | null;
  kpi_visit_id: string | null;
  account?: { id: string; display_name: string; city: string | null; owner_rep_id: string | null } | null;
  closer?: { full_name: string | null } | null;
  /** The KPI this pick created on close-out (one per pick) */
  kpi_visit?: {
    id: string;
    visited_at: string;
    rep: { id: string; full_name: string | null; email: string } | null;
    visit_kpis: { kpi_type: string; kpi_quantity: number; sold_status: 'sold' | 'unsold'; display_type: string | null; barrel_type: string | null; is_half_barrel: boolean }[];
  } | null;
  rep?: { id: string; full_name: string | null; email: string } | null;
  creator?: { id: string; full_name: string | null } | null;
  checklist?: ChecklistItem[];
  notes?: BarrelPickNote[];
}

export interface ChecklistItem {
  id: string;
  barrel_pick_id: string;
  step: string;
  status: 'not_started' | 'in_progress' | 'completed';
  completed_at: string | null;
  completed_by: string | null;
  notes: string | null;
  completer?: { full_name: string | null } | null;
}

export interface BarrelPickNote {
  id: string;
  barrel_pick_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author?: { full_name: string | null } | null;
}
