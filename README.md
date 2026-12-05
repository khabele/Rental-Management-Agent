# Rental Manager — property management with an AI assistant

A web app for running a rental portfolio of 1,000+ properties, built so that **non-programmers** can do everything from forms and a chat assistant.

![Dashboard](docs/screenshots/dashboard.png)

## What it does

**Office dashboard (staff)**
- **Dashboard** – all listed / available / occupied / unavailable properties, current tenants, owners and what they're owed, rent collected this month, overdue rent, and a "needs attention" list.
- **Properties** – search and filter all properties; each shows its status, the tenant staying in it and its owner. Add newly listed properties.
- **Tenants** – contact info, attached lease agreement, rent balance, payments, maintenance history and portal access code.
- **Leases** – create a lease (with the signed agreement uploaded as PDF/Word/photo), renew it, or end it. Filters for "expiring in 60 days" and "agreement missing".
- **Rent payments** – record payments, confirm payments that tenants submitted, and see who hasn't paid (5-day grace period).
- **Owners** – properties per owner, rent collected minus management fee, and unpaid owner payouts with a "Mark paid" button.
- **Maintenance** and **Move-out notices** – everything logged by tenants or staff, with one-click status updates.
- **🔔 Reminder pop-up** – appears when staff sign in (and from the bell at any time), listing leases to renew, open maintenance, rent not received, owners not yet paid, tenant payments to confirm, and move-out notices.
- **🤖 AI assistant** – ask in plain language: *"What needs my attention today?"*, *"Who is behind on rent?"*, *"Record 8,500 from Thabo Nkosi paid by mobile money ref QX12"*, *"Renew the lease on P-0042 for 12 months at 9,000"*, *"Add a 2-bedroom apartment at 12 Oak St for owner Naidoo Investments"*. It reads and updates the same database as the dashboard.

**Tenant portal** (tenants sign in with their email and the 6-digit access code shown on their tenant page)
- See their lease, download the agreement, and check their rent balance.
- **Pay rent**: submit a payment they made (bank transfer, mobile money or card) with its reference. Staff confirm it, then the balance updates.
- **Log maintenance requests**, **give notice to move out**, or do any of these by chatting with the assistant. The tenant's assistant can only see and act on that tenant's own account.

![Tenant portal](docs/screenshots/tenant-portal.png)

## Getting started

Requires **Node.js 22.13 or newer** (the database is Node's built-in SQLite, so there is nothing else to install).

```bash
npm install
cp .env.example .env.local      # then edit: set ADMIN_PASSWORD and ANTHROPIC_API_KEY
npm run seed                    # optional: load demo data (1,000 properties)
npm run build && npm start      # or: npm run dev
```

Open http://localhost:3000.
- **Staff:** sign in with `ADMIN_PASSWORD` (default `admin123` if you haven't set one; change it before real use).
- **Tenant:** `npm run seed` prints a demo tenant email and access code.

To start with an empty system, skip the seed step and add owners → properties → tenants → leases from the dashboard.
`npm run seed -- --reset` **deletes all data** and reloads the demo.

### AI assistant setup
The assistant uses Claude (model `claude-opus-5-5`) through the Anthropic API. Create a key at https://console.anthropic.com and put it in `.env.local` as `ANTHROPIC_API_KEY`. Without a key, everything else works and the chat shows a setup message.

## How the numbers work
- **Rent** is billed monthly on the lease's due day, starting from the lease start date. *Balance* = rent billed so far − confirmed payments. Rent is **overdue** once it is more than 5 days past its due date.
- **Tenant-submitted payments** are *pending* until staff confirm them, so they don't count until verified.
- **Owner payouts**: for each owner and month, confirmed rent collected on their properties minus their management fee %. A month stays "unpaid" until staff click *Mark paid*; past months appear as reminders.
- **Lease renewal reminders** start 60 days before the end date.

## Data & backups
Everything is stored in `data/` (`rental.db` plus the uploaded agreements in `data/uploads/`). **Back up this folder regularly.** It is not committed to git. Run the app on a server or VM with a persistent disk; serverless hosts with temporary file systems (e.g. Vercel) will lose the data.

## Project layout
```
app/(staff)/…        office dashboard pages        app/portal/          tenant portal
app/actions.ts       form handlers                 app/api/assistant    chat endpoint
lib/ops.ts           business rules + validation   lib/assistant.ts     AI assistant (tools + Claude loop)
lib/finance.ts       balances, arrears, owner dues lib/reminders.ts     reminder rules
lib/schema.sql       database tables               scripts/seed.mjs     demo data
```

## Not included yet (good next steps)
- **Online card / mobile-money checkout** (e.g. Stripe, M-Pesa, Paystack): tenants currently pay through their usual channel and submit the reference. A payment gateway needs merchant credentials for your business.
- **Email/SMS reminders** to tenants and owners. Reminders currently appear in the dashboard and portal.
- **Individual staff accounts and roles.** There is one shared staff password today.
