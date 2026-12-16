// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.
// Bảng nghiệp vụ phòng tập ở 0002, xem docs/02-dac-ta.md mục 13.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','frontdesk','cashier','trainer')),
  branch_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Lõi phòng tập + nhân sự, tiền công, thu chi giữ từ khuôn (docs/02-dac-ta.md mục 13)
    name: '0002_gym_core',
    sql: `
CREATE TABLE branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('time','visits','pt')),
  days INTEGER NOT NULL,
  visits INTEGER NOT NULL DEFAULT 0,
  price INTEGER NOT NULL,
  branch_id TEXT REFERENCES branches(id),
  allow_classes INTEGER NOT NULL DEFAULT 1,
  max_freeze_days INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  user_id TEXT REFERENCES users(id),
  is_trainer INTEGER NOT NULL DEFAULT 1,
  pt_rate INTEGER NOT NULL DEFAULT 0,
  class_rate INTEGER NOT NULL DEFAULT 0,
  sale_percent REAL NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE staff_salaries (
  staff_id TEXT NOT NULL REFERENCES staff(id),
  from_day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (staff_id, from_day)
);

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  card_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT '',
  birth_day TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  emergency_name TEXT NOT NULL DEFAULT '',
  emergency_phone TEXT NOT NULL DEFAULT '',
  branch_id TEXT REFERENCES branches(id),
  source TEXT NOT NULL DEFAULT '',
  metrics_consent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'lead' CHECK (status IN ('lead','active','inactive')),
  note TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_members_branch ON members(branch_id, status);

CREATE TABLE body_metrics (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  day TEXT NOT NULL,
  weight REAL,
  body_fat REAL,
  muscle REAL,
  waist REAL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_metrics_member ON body_metrics(member_id);

CREATE TABLE memberships (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL REFERENCES members(id),
  plan_id TEXT NOT NULL REFERENCES plans(id),
  plan_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('time','visits','pt')),
  branch_id TEXT REFERENCES branches(id),
  allow_classes INTEGER NOT NULL DEFAULT 1,
  price INTEGER NOT NULL,
  visits_total INTEGER NOT NULL DEFAULT 0,
  -- lượt đã dùng trước khi chuyển nhượng / nâng gói (mang sang gói mới)
  visits_carried INTEGER NOT NULL DEFAULT 0,
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  max_freeze_days INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','transferred','upgraded','cancelled')),
  trainer_id TEXT REFERENCES staff(id),
  seller_id TEXT REFERENCES staff(id),
  sale_amount INTEGER NOT NULL DEFAULT 0,
  commission INTEGER NOT NULL DEFAULT 0,
  sale_day TEXT NOT NULL,
  from_membership_id TEXT REFERENCES memberships(id),
  to_membership_id TEXT REFERENCES memberships(id),
  origin TEXT NOT NULL DEFAULT 'sale' CHECK (origin IN ('sale','transfer','upgrade')),
  end_reason TEXT,
  ended_at INTEGER,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_ms_member ON memberships(member_id, status);
CREATE INDEX idx_ms_end ON memberships(end_day);

CREATE TABLE membership_freezes (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  from_day TEXT NOT NULL,
  until_day TEXT NOT NULL,
  days INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_freezes_ms ON membership_freezes(membership_id);

CREATE TABLE checkins (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  day TEXT NOT NULL,
  at INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'search' CHECK (method IN ('search','qr')),
  counted INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','void')),
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  voided_by TEXT,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE INDEX idx_checkins_day ON checkins(day, branch_id);
CREATE INDEX idx_checkins_ms ON checkins(membership_id, day);
-- BR-08: mỗi gói chỉ trừ một lượt mỗi ngày
CREATE UNIQUE INDEX idx_checkins_counted ON checkins(membership_id, day) WHERE counted = 1 AND status = 'ok';

CREATE TABLE classes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  style TEXT NOT NULL DEFAULT '',
  branch_id TEXT NOT NULL REFERENCES branches(id),
  room_id TEXT REFERENCES rooms(id),
  coach_id TEXT REFERENCES staff(id),
  capacity INTEGER NOT NULL,
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  coach_rate INTEGER,
  pattern_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','finished','cancelled')),
  note TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE class_sessions (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL REFERENCES classes(id),
  day TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  room_id TEXT REFERENCES rooms(id),
  coach_id TEXT REFERENCES staff(id),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')),
  coach_pay INTEGER NOT NULL DEFAULT 0,
  done_by TEXT,
  done_at INTEGER,
  cancel_reason TEXT,
  cancelled_by TEXT,
  cancelled_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_cs_day ON class_sessions(day, start_min);
CREATE INDEX idx_cs_class ON class_sessions(class_id, day);

CREATE TABLE session_changes (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  user_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE class_bookings (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES class_sessions(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled','attended','no_show')),
  counted INTEGER NOT NULL DEFAULT 0,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  cancel_reason TEXT,
  cancelled_by TEXT,
  cancelled_at INTEGER,
  marked_by TEXT,
  marked_at INTEGER
);
CREATE UNIQUE INDEX idx_bookings_one ON class_bookings(session_id, member_id) WHERE status <> 'cancelled';
CREATE INDEX idx_bookings_ms ON class_bookings(membership_id);

CREATE TABLE pt_sessions (
  id TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES memberships(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  trainer_id TEXT NOT NULL REFERENCES staff(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  room_id TEXT REFERENCES rooms(id),
  day TEXT NOT NULL,
  start_min INTEGER NOT NULL,
  end_min INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','no_show','cancelled')),
  counted INTEGER NOT NULL DEFAULT 0,
  pt_pay INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  confirmed_by TEXT,
  confirmed_at INTEGER,
  cancel_reason TEXT,
  cancelled_by TEXT,
  cancelled_at INTEGER,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_pt_day ON pt_sessions(day, trainer_id);
CREATE INDEX idx_pt_ms ON pt_sessions(membership_id);

-- Khoản phải thu. net = amount - discount (âm với khoản ghi có)
CREATE TABLE fee_charges (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  membership_id TEXT REFERENCES memberships(id),
  kind TEXT NOT NULL CHECK (kind IN ('plan','upgrade','transfer_fee','locker','deposit','adjust','credit')),
  amount INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT NOT NULL DEFAULT '',
  net INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  ref_type TEXT,
  ref_id TEXT,
  day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','void')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  voided_by TEXT,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE INDEX idx_charges_member ON fee_charges(member_id, status);
CREATE INDEX idx_charges_ms ON fee_charges(membership_id);

CREATE TABLE fee_payments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  member_id TEXT NOT NULL REFERENCES members(id),
  membership_id TEXT REFERENCES memberships(id),
  kind TEXT NOT NULL CHECK (kind IN ('receipt','refund')),
  day TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','void')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  voided_by TEXT,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE INDEX idx_payments_member ON fee_payments(member_id);
CREATE INDEX idx_payments_day ON fee_payments(day);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'drink',
  unit TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE stock_moves (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','adjust','sale','void')),
  ref_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_stock_product ON stock_moves(product_id);

CREATE TABLE retail_sales (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  member_id TEXT REFERENCES members(id),
  branch_id TEXT REFERENCES branches(id),
  day TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','transfer','card')),
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  discount_reason TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','void')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  voided_by TEXT,
  voided_at INTEGER,
  void_reason TEXT
);
CREATE INDEX idx_sales_day ON retail_sales(day);

CREATE TABLE retail_items (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES retail_sales(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price INTEGER NOT NULL,
  amount INTEGER NOT NULL
);
CREATE INDEX idx_items_sale ON retail_items(sale_id);

CREATE TABLE lockers (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  code TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (branch_id, code)
);

CREATE TABLE locker_rentals (
  id TEXT PRIMARY KEY,
  locker_id TEXT NOT NULL REFERENCES lockers(id),
  member_id TEXT NOT NULL REFERENCES members(id),
  from_day TEXT NOT NULL,
  until_day TEXT NOT NULL,
  fee INTEGER NOT NULL,
  deposit INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','returned')),
  deposit_kept INTEGER NOT NULL DEFAULT 0,
  return_reason TEXT,
  client_key TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  returned_by TEXT,
  returned_at INTEGER
);
-- BR-31: một tủ chỉ một lượt thuê đang hiệu lực
CREATE UNIQUE INDEX idx_locker_active ON locker_rentals(locker_id) WHERE status = 'active';

CREATE TABLE cash_entries (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('in','out')),
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash' CHECK (method IN ('cash','transfer','card')),
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_by TEXT,
  deleted_at INTEGER
);
CREATE INDEX idx_cash_entries_day ON cash_entries(day);

CREATE TABLE cash_counts (
  day TEXT PRIMARY KEY,
  counted INTEGER NOT NULL,
  expected INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE payroll_items (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id),
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bonus','penalty','advance','salary')),
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_payroll_items_day ON payroll_items(day);

CREATE TABLE payroll_periods (
  id TEXT PRIMARY KEY,
  from_day TEXT NOT NULL,
  to_day TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'closed' CHECK (status IN ('closed','reopened')),
  closed_by TEXT,
  closed_at INTEGER NOT NULL,
  reopened_by TEXT,
  reopened_at INTEGER,
  reopen_reason TEXT
);
`,
  },
];
