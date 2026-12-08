// Database types matching the Supabase schema

export const MAX_PHOTOS = 5;

export type UserRole = 'pending' | 'rep' | 'admin';
export type AccountType = 'agency' | 'wholesale';
export type AccountStatus = 'prospect' | 'customer';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  is_approved: boolean;
  visible_pages: string[] | null;
  extra_pages?: string[] | null;
  default_warehouse_id?: string | null;
  payroll_access?: boolean;
  accounting_access?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Account {
  id: string;
  type: AccountType;
  agency_id: string | null;
  permit_number: string | null;
  display_name: string;
  legal_name: string | null;
  district: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  delivery_day: string | null;
  warehouse: string | null;
  county: string | null;
  wholesale: string | null;
  order_day: string | null;
  week: string | null;
  d8_permit: boolean;
  sale_tags: boolean;
  linked_agency_name: string | null;
  linked_agency_id: string | null;
  status: AccountStatus;
  owner_rep_id: string | null;
  needs_review: boolean;
  created_at: string;
  updated_at: string;
  // Joined fields
  owner_rep?: Profile;
  contacts?: Contact[];
  visit_logs?: VisitLog[];
  last_visited_at?: string | null;
}

export interface Contact {
  id: string;
  name: string;
  account_id: string;
  phone: string | null;
  email: string | null;
  title_role: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  account?: Account;
}

export const KPI_OPTIONS = ['Display', 'Menu', 'Feature', 'Event', 'Barrel Pick'] as const;
export type KpiType = typeof KPI_OPTIONS[number];

/** Barrel Pick KPIs must name one of these (payout rates: src/lib/kpi-payouts.ts). */
export const BARREL_TYPES = ['Barrel Select', 'Cigar Cask', 'Double Double Oaked', 'Double Oaked'] as const;
export type BarrelType = typeof BARREL_TYPES[number];

export type VisitType = 'in_person' | 'phone_call';

export interface VisitKpi {
  id: string;
  visit_id: string;
  kpi_type: string;
  kpi_quantity: number;
  sold_status: 'sold' | 'unsold';
  display_type?: string | null;
  /** Barrel Pick only */
  barrel_type?: string | null;
  /** Barrel Pick only — paid at half the full-barrel rate */
  is_half_barrel?: boolean;
  created_at: string;
}

export interface VisitLog {
  id: string;
  /** null for a guest visit (no CRM account): see guest_name */
  account_id: string | null;
  /** who the visit was with when there's no CRM account (e.g. a barrel pick's customer) */
  guest_name?: string | null;
  rep_id: string;
  visited_at: string;
  notes: string | null;
  /** @deprecated use visit_kpis instead */
  kpi: string | null;
  /** @deprecated use visit_kpis instead */
  kpi_quantity: number | null;
  visit_type: VisitType;
  created_at: string;
  // Joined
  account?: Account;
  rep?: Profile;
  visit_photos?: VisitPhoto[];
  visit_kpis?: VisitKpi[];
}

export type AssignmentStatus = 'pending' | 'completed';

export interface Assignment {
  id: string;
  account_id: string;
  assigned_to: string;
  assigned_by: string;
  notes: string | null;
  status: AssignmentStatus;
  photo_urls: string[];
  created_at: string;
  completed_at: string | null;
  // Joined
  account?: Pick<Account, 'id' | 'display_name' | 'city' | 'type'>;
  rep?: Pick<Profile, 'id' | 'full_name' | 'email'>;
  assigner?: Pick<Profile, 'id' | 'full_name' | 'email'>;
}

export interface VisitPhoto {
  id: string;
  visit_id: string;
  photo_url: string;
  caption: string | null;
  sort_order: number;
  created_at: string;
}

export type TastingStatus = 'needs_staff' | 'staffed' | 'completed' | 'cancelled';
export type StaffCategory = 'DBC' | 'HB Internal Staff' | 'HB Sales Team';

export interface Tasting {
  id: string;
  agency_id: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:MM or HH:MM:SS
  end_time: string;
  city: string | null;
  status: TastingStatus;
  staff_category: StaffCategory | null;
  staff_person: string | null;
  notes: string | null;
  report_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  // Joined
  agency?: {
    id: string;
    display_name: string;
    city: string | null;
    address: string | null;
    agency_id: string | null;
    state: string | null;
    zip: string | null;
  };
  creator?: { id: string; full_name: string | null; email: string } | null;
}
