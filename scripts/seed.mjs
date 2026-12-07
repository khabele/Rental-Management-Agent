// Fills the database with realistic demo data: 1,000 properties, ~60 owners, ~870 tenants with leases,
// payment history, some arrears, maintenance requests, move-out notices and owner payouts.
//
//   npm run seed            (only if the database is empty)
//   npm run seed -- --reset (DELETES all existing data first)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
const dbFile = path.join(DATA_DIR, 'rental.db');
const reset = process.argv.includes('--reset');
const PROPERTIES = Number(process.env.SEED_PROPERTIES || 1000);

const db = new DatabaseSync(dbFile);
db.exec(fs.readFileSync(path.join(process.cwd(), 'lib', 'schema.sql'), 'utf8'));

const existing = db.prepare('SELECT COUNT(*) AS n FROM properties').get().n;
if (existing > 0 && !reset) {
  console.log(`Database already has ${existing} properties. Run "npm run seed -- --reset" to wipe it and reseed.`);
  process.exit(0);
}
if (reset) {
  db.exec(`DELETE FROM conversations; DELETE FROM owner_payouts; DELETE FROM move_out_notices; DELETE FROM maintenance_requests;
           DELETE FROM payments; DELETE FROM leases; DELETE FROM tenants; DELETE FROM properties; DELETE FROM owners;
           DELETE FROM sqlite_sequence;`);
}

// Deterministic random numbers so every seed looks the same.
let s = 42;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (x) => { const [y, m, d] = x.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (x, n) => { const d = parse(x); d.setDate(d.getDate() + n); return iso(d); };
const addMonths = (x, n) => { const d = parse(x); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d); };
const today = iso(new Date());

const FIRST = ['James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer', 'Michael', 'Linda', 'David', 'Elizabeth', 'Thabo', 'Lerato', 'Sipho', 'Naledi', 'Kagiso', 'Amara', 'Chinedu', 'Fatima', 'Ahmed', 'Grace', 'Peter', 'Ruth', 'Samuel', 'Esther', 'Daniel', 'Joy', 'Moses', 'Zanele', 'Tumelo', 'Ayesha', 'Lindiwe', 'Kwame', 'Nomsa', 'Brian', 'Sarah', 'Kevin', 'Faith', 'Victor', 'Hope', 'Isaac'];
const LAST = ['Smith', 'Johnson', 'Mokoena', 'Dlamini', 'Nkosi', 'Okafor', 'Mensah', 'Khumalo', 'Brown', 'Williams', 'Ndlovu', 'Molefe', 'Adeyemi', 'Mahlangu', 'Botha', 'van der Merwe', 'Naidoo', 'Pillay', 'Banda', 'Phiri', 'Mwangi', 'Otieno', 'Kamau', 'Achieng', 'Taylor', 'Wilson', 'Davies', 'Sithole', 'Zulu', 'Mabaso'];
const STREETS = ['Oak', 'Maple', 'Church', 'Main', 'Station', 'Park', 'Victoria', 'Mandela', 'Jacaranda', 'Protea', 'Hill', 'River', 'Market', 'Long', 'Beach', 'Garden', 'Kings', 'Queens', 'Mountain', 'Lake'];
const CITIES = ['Downtown', 'Northside', 'Riverside', 'Hillcrest', 'Westgate', 'Eastwood', 'Southview', 'Lakeside', 'Parkview', 'Greenfield'];
const BUILDINGS = ['Sunset', 'Palm Court', 'Riverview', 'Greenhill', 'Harbour', 'Ivy', 'Cedar', 'Willow', 'Summit', 'Meadow', 'Skyline', 'Orchard'];
const ISSUES = [['Leaking kitchen tap', 'normal'], ['No hot water', 'urgent'], ['Broken window latch', 'low'], ['Blocked toilet', 'urgent'], ['Electrical socket not working', 'normal'], ['Mould in bathroom', 'normal'], ['Front door lock jammed', 'urgent'], ['Geyser leaking', 'urgent'], ['Cracked floor tile', 'low'], ['Stove plate not heating', 'normal'], ['Roof leak in bedroom', 'urgent'], ['Garage door stuck', 'low']];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;
const phone = () => `0${int(60, 84)} ${int(100, 999)} ${int(1000, 9999)}`;

const ins = (sql) => db.prepare(sql);
const insOwner = ins('INSERT INTO owners (name, email, phone, bank_details, fee_percent) VALUES (?,?,?,?,?)');
const insProp = ins('INSERT INTO properties (code, name, address, city, type, bedrooms, monthly_rent, deposit, status, owner_id) VALUES (?,?,?,?,?,?,?,?,?,?)');
const insTenant = ins('INSERT INTO tenants (full_name, email, phone, id_number, emergency_contact, access_code) VALUES (?,?,?,?,?,?)');
const insLease = ins('INSERT INTO leases (property_id, tenant_id, start_date, end_date, monthly_rent, deposit, due_day, status) VALUES (?,?,?,?,?,?,?,?)');
const insPay = ins('INSERT INTO payments (lease_id, amount, paid_on, method, reference, source, status) VALUES (?,?,?,?,?,?,?)');
const insMaint = ins('INSERT INTO maintenance_requests (property_id, tenant_id, title, description, priority, status, created_at, resolved_at) VALUES (?,?,?,?,?,?,?,?)');
const insNotice = ins('INSERT INTO move_out_notices (lease_id, move_out_date, reason, status, created_at) VALUES (?,?,?,?,?)');

db.exec('BEGIN');

// Owners
const ownerCount = Math.max(5, Math.round(PROPERTIES / 16));
const owners = [];
for (let i = 0; i < ownerCount; i++) {
  const company = rnd() < 0.3;
  const name = company ? `${pick(LAST)} ${pick(['Holdings', 'Properties', 'Investments', 'Trust'])}` : person();
  const r = insOwner.run(name, `${name.toLowerCase().replace(/[^a-z]+/g, '.')}${i}@owners.example`, phone(),
    `Bank: ${pick(['First Bank', 'Capital Bank', 'Standard Bank', 'Equity Bank'])} · Acc ${int(10000000, 99999999)}`, pick([8, 10, 10, 12]));
  owners.push(Number(r.lastInsertRowid));
}

// Properties, tenants, leases, payments
let tenantNo = 0;
for (let i = 1; i <= PROPERTIES; i++) {
  const type = pick(['Apartment', 'Apartment', 'Apartment', 'House', 'Townhouse', 'Studio']);
  const beds = type === 'Studio' ? 0 : int(1, type === 'House' ? 4 : 3);
  const rent = Math.round((3500 + beds * 2500 + int(0, 3000)) / 50) * 50;
  const roll = rnd();
  const status = roll < 0.87 ? 'occupied' : roll < 0.97 ? 'available' : 'unavailable';
  const code = `P-${String(i).padStart(4, '0')}`;
  const name = type === 'House' || type === 'Townhouse' ? `${int(1, 250)} ${pick(STREETS)} ${type}` : `${pick(BUILDINGS)} ${type === 'Studio' ? 'Studios' : 'Apartments'} ${int(1, 12)}${pick('ABCDEF'.split(''))}`;
  const prop = Number(insProp.run(code, name, `${int(1, 300)} ${pick(STREETS)} Street`, pick(CITIES), type, beds, rent, rent, status, pick(owners)).lastInsertRowid);

  // Past tenant on some properties
  if (rnd() < 0.25) {
    tenantNo++;
    const t = Number(insTenant.run(person(), `tenant${tenantNo}@mail.example`, phone(), String(int(1e9, 9e9)), `${person()} ${phone()}`, String(int(100000, 999999))).lastInsertRowid);
    const start = addMonths(today, -int(26, 40));
    insLease.run(prop, t, start, addDays(addMonths(start, 12), -1), Math.round(rent * 0.92), rent, 1, 'ended');
  }

  if (status !== 'occupied') continue;
  tenantNo++;
  const tname = person();
  const tenant = Number(insTenant.run(tname, `tenant${tenantNo}@mail.example`, phone(), String(int(1e9, 9e9)), `${person()} ${phone()}`, String(int(100000, 999999))).lastInsertRowid);
  // Lease started 1–23 months ago, 12-month term (renewed ones run 24). Some end soon, a few already lapsed.
  const monthsAgo = int(1, 23);
  const start = addMonths(today.slice(0, 8) + '01', -monthsAgo);
  // Most leases that reached their end were renewed for another year; ~5% have lapsed and need attention.
  let end = addDays(addMonths(start, 12), -1);
  while (end < today && rnd() < 0.95) end = addMonths(end, 12);
  const dueDay = pick([1, 1, 1, 5, 7, 15, 25]);
  const lease = Number(insLease.run(prop, tenant, start, end, rent, rent, dueDay, 'active').lastInsertRowid);

  const behaviour = rnd(); // ~83% on time, ~10% behind 1 month, ~5% behind 2–3 months, ~2% partial payers
  const missLast = behaviour < 0.83 ? 0 : behaviour < 0.93 ? 1 : behaviour < 0.98 ? int(2, 3) : 0;
  const partial = behaviour >= 0.98;
  const dues = [];
  for (let m = 0; m < 60; m++) {
    const base = addMonths(start, m);
    const d = new Date(parse(base).getFullYear(), parse(base).getMonth(), Math.min(dueDay, 28));
    let due = iso(d); if (due < start) due = start;
    if (due > today || due > end) break;
    dues.push(due);
  }
  dues.forEach((due, idx) => {
    if (idx >= dues.length - missLast) return;
    const paidOn = addDays(due, int(-3, 4));
    if (paidOn > today) return;
    const isLatest = idx === dues.length - 1;
    // A few recent payments were submitted by tenants and wait for staff confirmation.
    const pending = isLatest && rnd() < 0.03;
    insPay.run(lease, partial ? Math.round(rent * 0.6) : rent, paidOn, pick(['Bank transfer', 'Bank transfer', 'Mobile money', 'Cash', 'Card']),
      `TX${int(100000, 999999)}`, pending ? 'tenant' : 'staff', pending ? 'pending' : 'confirmed');
  });

  // Maintenance
  if (rnd() < 0.12) {
    const [title, prio] = pick(ISSUES);
    const age = int(0, 20);
    const st = rnd() < 0.55 ? 'open' : rnd() < 0.5 ? 'in_progress' : 'resolved';
    const created = `${addDays(today, -age)} ${String(int(7, 18)).padStart(2, '0')}:15:00`;
    insMaint.run(prop, tenant, title, `Reported by ${tname}.`, prio, st, created, st === 'resolved' ? created : null);
  }
  // Move-out notices
  if (end > today && rnd() < 0.025) {
    insNotice.run(lease, end, pick(['Relocating for work', 'Buying a house', 'Need a bigger place', null]), rnd() < 0.5 ? 'pending' : 'acknowledged', `${addDays(today, -int(1, 10))} 10:00:00`);
  }
}

// Owner payouts: everything before last month has been paid; last month is paid for ~60% of owners.
const thisMonth = today.slice(0, 7);
const lastMonth = addMonths(today.slice(0, 8) + '01', -1).slice(0, 7);
const rows = db.prepare(
  `SELECT p.owner_id, o.fee_percent, substr(pay.paid_on,1,7) AS period, SUM(pay.amount) AS gross
     FROM payments pay JOIN leases l ON l.id=pay.lease_id JOIN properties p ON p.id=l.property_id JOIN owners o ON o.id=p.owner_id
    WHERE pay.status='confirmed' AND substr(pay.paid_on,1,7) < ? GROUP BY p.owner_id, period`).all(thisMonth);
const insPayout = ins('INSERT INTO owner_payouts (owner_id, period, gross, fee, net, paid_on, reference) VALUES (?,?,?,?,?,?,?)');
for (const r of rows) {
  if (r.period === lastMonth && rnd() < 0.4) continue;
  const fee = Math.round(r.gross * r.fee_percent) / 100;
  insPayout.run(r.owner_id, r.period, r.gross, fee, Math.round((r.gross - fee) * 100) / 100, `${r.period}-${pick(['05', '06', '07'])}`, `EFT${int(10000, 99999)}`);
}

db.exec('COMMIT');

const count = (t, w = '') => db.prepare(`SELECT COUNT(*) AS n FROM ${t} ${w}`).get().n;
console.log(`Seeded: ${count('owners')} owners, ${count('properties')} properties (${count('properties', "WHERE status='occupied'")} occupied), ` +
  `${count('tenants')} tenants, ${count('leases', "WHERE status='active'")} active leases, ${count('payments')} payments, ` +
  `${count('maintenance_requests')} maintenance requests, ${count('move_out_notices')} move-out notices.`);
const sample = db.prepare("SELECT t.email, t.access_code FROM tenants t JOIN leases l ON l.tenant_id=t.id AND l.status='active' LIMIT 1").get();
if (sample) console.log(`Try the tenant portal with email ${sample.email} and access code ${sample.access_code}`);
