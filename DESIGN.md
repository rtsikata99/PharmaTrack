# PharmaTrack — System Design & Component Communication

## 1. Architecture Overview

PharmaTrack is a single-page Progressive Web App (React + Vite) backed by Supabase (PostgreSQL + Auth + RLS). The frontend talks to Supabase directly through the Supabase JS client; there is no custom backend server.

```
┌─────────────────────────────────────────────────────────────┐
│                      Client (Browser / PWA)                 │
│  React + Vite  ·  React Router  ·  Tailwind CSS  ·  Lucide  │
│  src/pages: Login, Dashboard, Inventory, Suppliers,         │
│              Reports, Settings, Notifications               │
│  src/services: supabase.js (single Supabase client)         │
└──────────────────┬──────────────────────────────────────────┘
                   │ HTTPS / Realtime / Edge Functions
                   ▼
┌─────────────────────────────────────────────────────────────┐
│                      Supabase (Cloud)                       │
│  ┌──────────┐  ┌──────────┐  ┌─────────────────────────┐   │
│  │  Auth    │  │ Database │  │ Realtime / Edge Fn /    │   │
│  │ (GoTrue) │  │ PostgreSQL│ │ Storage / Notifications │   │
│  └──────────┘  └──────────┘  └─────────────────────────┘   │
│         ▲                  ▲                    ▲           │
│         │  JWT session     │  RLS policies           │ Push │
│         └──────────────────┴────────────────────────┘       │
│  Scheduled Edge Function (cron) → daily expiry check →      │
│  notifications table → push/email to device                 │
└─────────────────────────────────────────────────────────────┘
```

## 2. Component Communication (Frontend)

All pages are mounted inside `src/App.jsx`, which owns:
- Supabase auth session (`supabase.auth.onAuthStateChange`)
- User profile (`profiles` table: `full_name`, `role`)
- Active page navigation (`activePage`)

Communication flow per user action:

```
User action
    │
    ▼
Page component (e.g. Inventory)
    │  calls Supabase client (select/insert/update/delete)
    ▼
Supabase RLS (row-level security) — allows/denies by role
    │
    ├─► Database table (products, product_batches, stock_movements, …)
    │
    └─► Realtime channel (optional, for live low-stock/expiry alerts)
```

Role-based access:
- `manager` — full write access to products, batches, stock movements; can manage suppliers, staff, view reports.
- `staff` — read-only access to inventory; cannot add/edit/delete historical records.

## 3. Database Schema (PostgreSQL via Supabase)

Core tables and relationships:

```
profiles          id (uuid, PK = auth.users.id), full_name, role (manager|staff), created_at
│
├─ products       id (uuid, PK), sku, generic_name, brand_name, strength,
│                 dosage_form, category, manufacturer, unit_of_measure,
│                 reorder_level, created_at, updated_at
│
└─ product_batches  id (uuid, PK), product_id (FK → products.id),
                    batch_number, manufacturing_date, expiry_date,
                    supplier, quantity_on_hand, unit_cost, selling_price,
                    created_at, updated_at
    │
    └─ stock_movements  id (uuid, PK), batch_id (FK → product_batches.id),
                        movement_type (received|dispensed|damaged|expired|return|transfer),
                        quantity, reference_number, notes, created_by (uuid → profiles.id),
                        created_at

suppliers         id (uuid, PK), name, contact_person, phone, email,
                  address, products_supplied, created_at, updated_at
notifications     id (uuid, PK), user_id (uuid → profiles.id), title, body,
                  type (expiry|low_stock), related_id, read (boolean), created_at
audit_logs        id (uuid, PK), actor_id (uuid → profiles.id), action,
                  table_name, record_id, old_values (jsonb), new_values (jsonb),
                  created_at
```

Key design decisions:
- Expiry dates live on `product_batches`, not `products` (one drug, many batches).
- `stock_movements` is append-only (no update/delete policies) to preserve an audit trail.
- `created_by` defaults to `auth.uid()` on `stock_movements` so every movement is attributed.

## 4. Security

- Row Level Security (RLS) enabled on `products`, `product_batches`, `stock_movements`.
- `is_manager()` / `is_staff()` security-definer functions read `profiles.role`.
- Staff can `SELECT` only; managers can `INSERT`/`UPDATE` (products, batches); `stock_movements` is insert-only.
- Historical stock records cannot be deleted by managers — audit trail preserved.

## 5. Notification Flow (Stage 6)

1. Supabase cron Edge Function runs daily.
2. Queries `product_batches` for expiry within 180/90/30/7 days and expired batches.
3. Inserts rows into `notifications` table (per user, per batch).
4. Sends push notification (via Push API / Firebase or Supabase Realtime to the installed PWA).
5. Frontend `Notifications` page reads the `notifications` table and marks items read.

## 6. Remaining Roadmap

| Stage | Focus | Status |
|-------|-------|--------|
| 1 | Project setup (Vite, Supabase, env) | Done |
| 2 | Authentication (manager/staff login, roles) | Done |
| 3 | Drug management (add/edit/search) | Done |
| 4 | Batch & expiry tracking (FEFO, warnings) | Done |
| 5 | Stock-in/out, low-stock alerts | Partially done (core in place; needs edit product, batch edit, damaged/expired/return movement types) |
| 6 | Notifications / PWA / push | Not started |
| 7 | Reports & analytics | Not started |
| 8 | Deployment (build, host, install on phone) | Not started |

## 7. Suggested Next Step

Complete Stage 5 before notifications:
- Edit product and edit batch forms.
- Additional `movement_type` values: `damaged`, `expired`, `return`, `transfer`.
- Low-stack alert badge on the dashboard / dedicated alerts view.
- Suppliers module (CRUD).

Then move to Stage 6: Tailwind installation, PWA manifest + service worker, push notifications.
