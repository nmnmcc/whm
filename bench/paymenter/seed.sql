-- The records of the benchmark. `Side.ts` says how they are numbered. The administrator is user 1, so customer n is user
-- n + 100.
set unique_checks = 0;
set foreign_key_checks = 0;
set @now = now();

insert into currencies (code, name, prefix, suffix, format) values ('EUR', 'Euro', '€', '', '1,000.00');
update settings set value = 'EUR' where `key` = 'default_currency';

insert into categories (id, slug, name, description, full_slug, sort, created_at, updated_at) values
  (1, 'web-hosting', 'Web hosting', 'Fast and reliable web hosting', 'web-hosting', 1, @now, @now),
  (2, 'servers', 'Servers', 'Virtual servers', 'servers', 2, @now, @now);
insert into products (id, category_id, name, slug, description, sort, created_at, updated_at) values
  (1, 1, 'Starter', 'starter', '10 GB of space, one website', 1, @now, @now),
  (2, 1, 'Business', 'business', '50 GB of space, ten websites', 2, @now, @now),
  (3, 1, 'Agency', 'agency', '200 GB of space, any number of websites', 3, @now, @now),
  (4, 2, 'VPS S', 'vps-s', '2 cores, 4 GB of memory', 1, @now, @now);
insert into plans (id, name, priceable_type, priceable_id, type, billing_period, billing_unit, sort)
select id, 'Monthly', 'App\\Models\\Product', id, 'recurring', 1, 'month', 1 from products;
insert into prices (price, setup_fee, currency_code, plan_id) select 5 * id, 0, 'EUR', id from plans;

insert into users (id, first_name, last_name, email, email_verified_at, password, created_at, updated_at)
select seq + 100, 'Customer', seq, concat('customer', seq, '@example.com'), @now, administrator.password,
  @now - interval seq hour, @now
from seq_1_to_10000, (select password from users where id = 1) administrator;

insert into orders (id, user_id, currency_code, created_at, updated_at)
select seq + 100, seq + 100, 'EUR', @now, @now from seq_1_to_10000;

insert into services (id, status, order_id, product_id, user_id, currency_code, quantity, price, plan_id, expires_at, created_at,
  updated_at)
select (customer.seq - 1) * 2 + k.seq, 'active', customer.seq + 100, 1, customer.seq + 100, 'EUR', 1, 5, 1,
  @now + interval 20 day, @now - interval 300 day, @now
from seq_1_to_10000 customer, seq_1_to_2 k;

-- Five months of each service, of which the last one is not paid.
insert into invoices (id, number, status, due_at, currency_code, user_id, created_at, updated_at)
select (services.id - 1) * 5 + month.seq, concat('INV-', 100000 + (services.id - 1) * 5 + month.seq),
  if(month.seq < 5, 'paid', 'pending'), curdate() - interval 30 * (6 - cast(month.seq as signed)) day + interval 44 day, 'EUR',
  services.user_id, @now - interval 30 * (6 - cast(month.seq as signed)) day, @now
from services, seq_1_to_5 month;
insert into invoice_items (invoice_id, price, quantity, description, reference_type, reference_id, created_at, updated_at)
select id, 5, 1, 'Starter - site', 'App\\Models\\Service', (id - 1) div 5 + 1, @now, @now from invoices;
insert into invoice_transactions (invoice_id, amount, transaction_id, status, created_at, updated_at)
select id, 5, concat('bulk ', id), 'succeeded', created_at, created_at from invoices where status = 'paid';
insert into invoice_snapshots (name, properties, tax_name, tax_rate, tax_country, bill_to, invoice_id, created_at, updated_at)
select concat('Customer ', user_id - 100), '[]', 'VAT', 19, 'all', 'Example Hosting', id, @now, @now from invoices;

insert into tickets (id, subject, status, priority, department, user_id, created_at, updated_at)
select seq, concat('A question ', seq), if(seq % 10 = 0, 'open', 'closed'), 'normal', 'Support', seq + 100, @now, @now
from seq_1_to_10000;
insert into ticket_messages (ticket_id, user_id, message, created_at, updated_at)
select id, user_id, 'How do I do this?', @now, @now from tickets;

insert into api_keys (name, permissions, token, user_id, type, enabled, created_at, updated_at)
values ('bench', '["admin.users.view"]', sha2('bench', 256), 1, 'admin', 1, @now, @now);

analyze table users, orders, services, invoices, invoice_items, invoice_transactions, invoice_snapshots, tickets,
  ticket_messages;
