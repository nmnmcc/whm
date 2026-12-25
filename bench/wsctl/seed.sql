-- The records of the benchmark, beside those of the sample (`test/browser/sample.ts`), whose customer and invoice are
-- their patterns. `Side.ts` says how they are numbered.
begin;
-- The checks of each row would take minutes, and the rows are right.
set local session_replication_role = replica;

-- IDs can be worked out from numbers, so that the benchmark knows the addresses of pages.
create function pg_temp.id(number bigint) returns uuid language sql immutable as
$$ select ('01900000-0000-7000-8000-' || lpad(to_hex(number), 12, '0'))::uuid $$;

-- Each customer is an account and the person who owns it, who have the same number.
insert into users (id, email, name, language, password_hash, password_since, verified_at)
select pg_temp.id(n), 'customer' || n || '@example.com', 'Customer ' || n, 'en', password_hash, password_since, now()
from generate_series(1, 10000) n, users pattern where pattern.email = 'lena@example.com';

insert into customers (id, owner_id, currency, email, name, company, address, phone, language, marketing, created_at)
select pg_temp.id(n), pg_temp.id(n), currency, 'customer' || n || '@example.com', 'Customer ' || n, 'Company ' || n, address,
  phone, 'en', marketing, now() - n * interval '1 hour'
from generate_series(1, 10000) n, customers pattern where pattern.email = 'lena@example.com';

insert into services (id, customer_id, product_id, status, domain, cycle, first_amount, recurring_amount, anchor_day,
  registered_on, next_due, next_invoice, choices)
select pg_temp.id(2 * (n - 1) + k), pg_temp.id(n), products.id, 'active', 'site' || n || '-' || k || '.example', 'monthly', 500,
  500, 20, current_date - 300, current_date + 20, current_date + 20, '[]'
from generate_series(1, 10000) n, generate_series(1, 2) k, products where products.slug = 'starter';

-- Five months of each service, of which the last one is not paid.
create temp table bills on commit drop as
select 5 * (service - 1) + month as number, (service + 1) / 2 as customer, service, month, month < 5 as paid,
  current_date - 30 * (6 - month) as issued_on, now() - 30 * (6 - month) * interval '1 day' as issued_at
from generate_series(1, 20000) service, generate_series(1, 5) month;

insert into invoices (id, customer_id, owed, number, status, issued_on, due_on, due_as_issued, paid_on, language, seller, buyer, subtotal,
  tax1, tax2, total, tax1_name, tax2_name, tax1_rate, tax2_rate, tax_compound, tax_inclusive,
  groups_lines, tax_per_line, reverse_charge, paid, gateway, created_at)
select pg_temp.id(bills.number), pg_temp.id(customer), true, 'INV-' || (100000 + bills.number),
  case when bills.paid then 'paid'::invoice_status else 'unpaid' end, bills.issued_on, bills.issued_on + 44, bills.issued_on + 44,
  case when bills.paid then bills.issued_on end, 'en', pattern.seller, pattern.buyer, 500, 95, 0, 595, pattern.tax1_name,
  pattern.tax2_name, 19000, 0, false, false, true, false, false,
  case when bills.paid then 595 else 0 end, 'banktransfer', issued_at
from bills, invoices pattern where pattern.number = 'INV-1';

insert into invoice_items (invoice_id, kind, service_id, description, amount, taxable, period_start, period_end)
select pg_temp.id(number), 'service', pg_temp.id(service), 'Starter – site', 500, true, issued_on, issued_on + 30 from bills;

insert into transactions (id, customer_id, gateway, reference, amount, paid_on, created_at)
select pg_temp.id(number), pg_temp.id(customer), 'banktransfer', 'bulk ' || number, 595, issued_on, issued_at from bills where paid;

insert into allocations (transaction_id, invoice_id, amount)
select pg_temp.id(number), pg_temp.id(number), 595 from bills where paid;

update counters set last = 200000 where name = 'invoice';

insert into tickets (id, number, department_id, customer_id, copies, language, subject, status, source, last_reply_at, created_at)
select pg_temp.id(n), translate('B' || lpad(n::text, 7, '0'), '0123456789B', 'ACDEFGHJKMN'), department.id, pg_temp.id(n), '[]',
  'en', 'A question ' || n, case when n % 10 = 0 then 'open' else 'closed' end, 'web', now() - n * interval '1 hour',
  now() - n * interval '1 hour'
from generate_series(1, 10000) n, (select id from departments limit 1) department;

-- Everyone is signed in, and a program has a key. Only digests of the secrets are stored.
insert into sessions (digest, user_id, customer_id, ip, device, created_at, seen_at, expires_at)
select sha256(convert_to('bench-' || n, 'UTF8')), pg_temp.id(n), pg_temp.id(n), '127.0.0.1', '{"browser":null,"system":null}',
  now(), now(), now() + interval '1 day'
from generate_series(1, 10000) n;
insert into session_accounts (digest, customer_id)
select sha256(convert_to('bench-' || n, 'UTF8')), pg_temp.id(n) from generate_series(1, 10000) n;
insert into sessions (digest, admin_id, ip, device, created_at, seen_at, expires_at)
select sha256('bench-staff'), id, '127.0.0.1', '{"browser":null,"system":null}', now(), now(), now() + interval '1 day'
from admins where email = 'ada@example.com';
insert into api_keys (admin_id, digest, description, permissions, networks, ending)
select admins.id, sha256('wsctl_benchmarkbenchmarkbenchmarkbenchmarkbenchma0dTpbc'), 'Benchmark', roles.permissions, '[]', 'Tpbc'
from admins join roles on roles.id = admins.role_id where admins.email = 'ada@example.com';
commit;

vacuum analyze;
