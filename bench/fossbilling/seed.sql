-- The records of the benchmark. `Side.ts` says how they are numbered. Customer n is client n + 100.
set unique_checks = 0;
set foreign_key_checks = 0;
set @now = now();

update product set active = 0, status = 'disabled', hidden = 1 where id = 1;
update product_category set title = 'Web hosting', description = 'Fast and reliable web hosting';
insert into product_payment (id, type, m_price, w_enabled, q_enabled, b_enabled, a_enabled, bia_enabled, tria_enabled)
select seq + 100, 'recurrent', 5 * seq, 0, 0, 0, 0, 0, 0 from seq_1_to_4;
insert into product (id, product_category_id, product_payment_id, title, slug, description, active, status, hidden, is_addon,
  setup, priority, config, created_at, updated_at, type) values
  (2, 1, 101, 'Starter', 'starter', '10 GB of space, one website', 1, 'enabled', 0, 0, 'after_payment', 1, '[]', @now, @now,
    'custom'),
  (3, 1, 102, 'Business', 'business', '50 GB of space, ten websites', 1, 'enabled', 0, 0, 'after_payment', 2, '[]', @now, @now,
    'custom'),
  (4, 1, 103, 'Agency', 'agency', '200 GB of space, any number of websites', 1, 'enabled', 0, 0, 'after_payment', 3, '[]', @now,
    @now, 'custom'),
  (5, 1, 104, 'VPS S', 'vps-s', '2 cores, 4 GB of memory', 1, 'enabled', 0, 0, 'after_payment', 4, '[]', @now, @now, 'custom');

insert into client (id, client_group_id, role, email, pass, status, email_approved, type, first_name, last_name, phone_cc, phone,
  company, address_1, city, postcode, country, currency, lang, created_at, updated_at)
select seq + 100, 1, 'client', concat('customer', seq, '@example.com'), admin.pass, 'active', 1, 'individual', 'Customer', seq,
  '49', '30123456', concat('Company ', seq), 'Street 1', 'Berlin', '10115', 'DE', 'EUR', 'en_US', @now - interval seq hour, @now
from seq_1_to_10000, admin;

insert into service_custom (id, client_id, config, created_at, updated_at)
select seq, (seq - 1) div 2 + 101, '[]', @now, @now from seq_1_to_20000;
insert into client_order (id, client_id, product_id, group_id, group_master, title, currency, service_id, service_type, period,
  quantity, unit, price, discount, status, config, expires_at, activated_at, created_at, updated_at)
select seq, (seq - 1) div 2 + 101, 2, seq, 1, 'Starter', 'EUR', seq, 'custom', '1M', 1, 'product', 5, 0, 'active', '[]',
  @now + interval 20 day, @now - interval 300 day, @now - interval 300 day, @now
from seq_1_to_20000;

-- Five months of each service, of which the last one is not paid.
insert into invoice (id, client_id, serie, nr, hash, currency, currency_rate, credit, base_income, base_refund, refund, status,
  seller_company, seller_address, seller_email, buyer_first_name, buyer_last_name, buyer_company, buyer_address, buyer_city,
  buyer_country, buyer_zip, buyer_phone, buyer_phone_cc, buyer_email, approved, taxname, taxrate, due_at, paid_at, created_at,
  updated_at)
select number, client_id, 'INV-', 100000 + number, lpad(number, 32, '0'), 'EUR', 1, 0, if(paid, 5.95, 0), 0, 0,
  if(paid, 'paid', 'unpaid'), 'Example Hosting', 'Street 1, Berlin', 'billing@example.com', 'Customer', client_id - 100,
  concat('Company ', client_id - 100), 'Street 1', 'Berlin', 'DE', '10115', '30123456', '49',
  concat('customer', client_id - 100, '@example.com'), 1, 'VAT', '19', issued_at + interval 44 day, if(paid, issued_at, null),
  issued_at, @now
from (
  select (service.id - 1) * 5 + month.seq as number, service.client_id, month.seq < 5 as paid,
    @now - interval 30 * (6 - cast(month.seq as signed)) day as issued_at
  from client_order service, seq_1_to_5 month
) bills;
insert into invoice_item (invoice_id, type, rel_id, task, status, title, period, quantity, unit, price, charged, taxed,
  created_at, updated_at)
select id, 'order', (id - 1) div 5 + 1, 'renew', if(status = 'paid', 'executed', 'pending_payment'), 'Starter', '1M', 1,
  'product', 5, status = 'paid', 1, @now, @now
from invoice;
insert into transaction (invoice_id, gateway_id, txn_id, txn_status, amount, currency, type, status, created_at, updated_at)
select id, 1, concat('bulk ', id), 'complete', '5.95', 'EUR', 'payment', 'processed', created_at, created_at from invoice
where status = 'paid';

insert into support_ticket (id, support_helpdesk_id, client_id, priority, subject, status, created_at, updated_at)
select seq, 1, seq + 100, 100, concat('A question ', seq), if(seq % 10 = 0, 'open', 'closed'), @now, @now from seq_1_to_10000;
insert into support_ticket_message (support_ticket_id, client_id, content, ip, created_at, updated_at)
select id, client_id, 'How do I do this?', '127.0.0.1', @now, @now from support_ticket;

-- Everyone is signed in, as the sign-in of FOSSBilling would store it, and a program has a key.
insert into session (id, modified_at, created_at, content)
select lpad(seq, 32, '0'), unix_timestamp(), unix_timestamp(), to_base64(concat('client_id|i:', seq + 100, ';'))
from seq_1_to_10000;
insert into session (id, modified_at, created_at, content)
values (lpad('staff', 32, '0'), unix_timestamp(), unix_timestamp(),
  to_base64('admin|a:3:{s:2:"id";i:1;s:5:"email";s:15:"ada@example.com";s:4:"name";s:3:"Ada";}'));
update admin set api_token = 'benchbenchbenchbenchbenchbenchbe';

analyze table client, client_order, service_custom, invoice, invoice_item, transaction, support_ticket, support_ticket_message,
  session;
