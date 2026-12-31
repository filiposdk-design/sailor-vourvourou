-- Sailor CMS schema. Dates are UTC date-only 'YYYY-MM-DD'; every range is half-open [start, end):
-- the end date is the check-out day and is always free for the next arrival.
-- A nightly price of 0 means "not set yet": the website then says the owners will confirm the rate.

CREATE TABLE suites (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_el TEXT NOT NULL,
  tagline_en TEXT NOT NULL DEFAULT '',
  tagline_el TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  description_el TEXT NOT NULL DEFAULT '',
  max_guests INTEGER NOT NULL CHECK (max_guests BETWEEN 1 AND 12),
  bedrooms INTEGER NOT NULL DEFAULT 1,
  size_sqm INTEGER,
  bed_config_en TEXT NOT NULL DEFAULT '',
  bed_config_el TEXT NOT NULL DEFAULT '',
  view_label_en TEXT NOT NULL DEFAULT '',
  view_label_el TEXT NOT NULL DEFAULT '',
  amenities_json TEXT NOT NULL DEFAULT '[]',
  base_price_eur INTEGER NOT NULL DEFAULT 0 CHECK (base_price_eur >= 0),
  default_min_nights INTEGER NOT NULL DEFAULT 3 CHECK (default_min_nights >= 1),
  availability_note_en TEXT NOT NULL DEFAULT '',
  availability_note_el TEXT NOT NULL DEFAULT '',
  cover_image_json TEXT,
  gallery_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','hidden')),
  updated_at TEXT NOT NULL
);

CREATE TABLE seasonal_rates (
  id TEXT PRIMARY KEY,
  suite_id TEXT NOT NULL REFERENCES suites(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  nightly_price_eur INTEGER NOT NULL DEFAULT 0 CHECK (nightly_price_eur >= 0),
  min_nights INTEGER NOT NULL DEFAULT 3 CHECK (min_nights >= 1),
  updated_at TEXT NOT NULL,
  CHECK (start_date < end_date)
);
CREATE INDEX idx_rates_suite_dates ON seasonal_rates (suite_id, start_date, end_date);

CREATE TABLE inquiries (
  id TEXT PRIMARY KEY,
  request_code TEXT NOT NULL UNIQUE,
  suite_id TEXT REFERENCES suites(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL,
  guest_email TEXT NOT NULL DEFAULT '',
  guest_phone TEXT NOT NULL DEFAULT '',
  guest_language TEXT NOT NULL DEFAULT 'en' CHECK (guest_language IN ('en','el')),
  check_in TEXT NOT NULL,
  check_out TEXT NOT NULL,
  adults INTEGER NOT NULL CHECK (adults >= 1),
  children INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
  estimated_total_eur INTEGER,
  quoted_total_eur INTEGER,
  deposit_amount_eur INTEGER,
  source TEXT NOT NULL DEFAULT 'direct_web' CHECK (source IN ('direct_web','whatsapp','phone','repeat')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','quoted','confirmed','checked_out','declined','cancelled')),
  guest_notes TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  gdpr_consent_at TEXT,
  checkin_sent_at TEXT,
  review_requested_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (check_in < check_out)
);
CREATE INDEX idx_inquiries_status ON inquiries (status, created_at);
CREATE INDEX idx_inquiries_suite_dates ON inquiries (suite_id, check_in, check_out);

CREATE TABLE manual_blocks (
  id TEXT PRIMARY KEY,
  suite_id TEXT NOT NULL REFERENCES suites(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'ota_manual' CHECK (reason IN ('direct_booking','ota_manual','owner_stay','maintenance')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  CHECK (start_date < end_date)
);
CREATE INDEX idx_blocks_suite_dates ON manual_blocks (suite_id, start_date, end_date);

CREATE TABLE local_guide (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('beach','dining','boat_excursion','experience','essentials')),
  title_en TEXT NOT NULL,
  title_el TEXT NOT NULL,
  -- The brief had one distance_label; the site shows it in both languages, so it is split.
  distance_label TEXT NOT NULL DEFAULT '',
  distance_label_el TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  description_el TEXT NOT NULL DEFAULT '',
  maps_url TEXT NOT NULL DEFAULT '',
  image_json TEXT,
  featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
  deleted_at TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_guide_live ON local_guide (deleted_at, status, sort_order);

CREATE TABLE testimonials (
  id TEXT PRIMARY KEY,
  guest_name TEXT NOT NULL,
  guest_country TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'google' CHECK (source IN ('google','booking','airbnb','direct')),
  rating INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
  quote_en TEXT NOT NULL DEFAULT '',
  quote_el TEXT NOT NULL DEFAULT '',
  stay_month TEXT NOT NULL DEFAULT '',
  featured INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden')),
  updated_at TEXT NOT NULL
);

CREATE TABLE site_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  public_settings_json TEXT NOT NULL DEFAULT '{}',
  private_host_json TEXT NOT NULL DEFAULT '{}',
  content_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
INSERT INTO site_settings (id, updated_at) VALUES (1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- Running number per year for request codes (SLR-2027-001). Kept apart from inquiries so a code
-- is never handed out twice, even after a guest's data is deleted.
CREATE TABLE request_counters (year INTEGER PRIMARY KEY, last_number INTEGER NOT NULL);

-- Fixed-window counters for the login and request forms. Keys are salted hashes, never raw IPs.
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL);
