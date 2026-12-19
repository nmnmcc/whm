-- +goose Up
-- Conventions: money is BIGINT minor units, rates are 1/100000, dates that
-- matter to billing are DATE (civil days), events are TIMESTAMPTZ. Enumerated
-- states are TEXT with CHECK constraints so adding a state is one migration.

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE currencies (
    code       TEXT PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
    prefix     TEXT NOT NULL DEFAULT '',
    suffix     TEXT NOT NULL DEFAULT '',
    decimals   SMALLINT NOT NULL DEFAULT 2 CHECK (decimals BETWEEN 0 AND 4),
    rate       NUMERIC(18,8) NOT NULL DEFAULT 1 CHECK (rate > 0),
    is_default BOOLEAN NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX currencies_one_default ON currencies (is_default) WHERE is_default;

-- Administrators and their roles.
CREATE TABLE admin_roles (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    permissions TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE admins (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_id       BIGINT NOT NULL REFERENCES admin_roles(id),
    email         TEXT NOT NULL,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    totp_secret   TEXT NOT NULL DEFAULT '',
    disabled      BOOLEAN NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX admins_email ON admins (lower(email));

CREATE TABLE api_keys (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id    BIGINT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    identifier  TEXT NOT NULL UNIQUE,
    secret_hash BYTEA NOT NULL,           -- SHA-256 of a 256-bit random secret
    description TEXT NOT NULL DEFAULT '',
    allowed_ips CIDR[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ
);

-- Clients.
CREATE TABLE client_groups (
    id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE,
    colour   TEXT NOT NULL DEFAULT '',
    discount INTEGER NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 100000)
);

CREATE TABLE clients (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id          BIGINT REFERENCES client_groups(id) ON DELETE SET NULL,
    email             TEXT NOT NULL,
    password_hash     TEXT NOT NULL DEFAULT '',
    first_name        TEXT NOT NULL,
    last_name         TEXT NOT NULL,
    company           TEXT NOT NULL DEFAULT '',
    address1          TEXT NOT NULL DEFAULT '',
    address2          TEXT NOT NULL DEFAULT '',
    city              TEXT NOT NULL DEFAULT '',
    state             TEXT NOT NULL DEFAULT '',
    postcode          TEXT NOT NULL DEFAULT '',
    country           TEXT NOT NULL DEFAULT '' CHECK (country = '' OR country ~ '^[A-Z]{2}$'),
    phone             TEXT NOT NULL DEFAULT '',
    tax_id            TEXT NOT NULL DEFAULT '',
    currency          TEXT NOT NULL REFERENCES currencies(code),
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','closed')),
    credit            BIGINT NOT NULL DEFAULT 0 CHECK (credit >= 0),
    tax_exempt        BOOLEAN NOT NULL DEFAULT false,
    late_fee_exempt   BOOLEAN NOT NULL DEFAULT false,
    overdue_exempt    BOOLEAN NOT NULL DEFAULT false,  -- never auto-suspend
    totp_secret       TEXT NOT NULL DEFAULT '',
    notes             TEXT NOT NULL DEFAULT '',
    language          TEXT NOT NULL DEFAULT '',
    email_verified_at TIMESTAMPTZ,
    marketing_opt_in  BOOLEAN NOT NULL DEFAULT false,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at     TIMESTAMPTZ
);
CREATE UNIQUE INDEX clients_email ON clients (lower(email));
CREATE INDEX clients_name ON clients (lower(last_name), lower(first_name));

-- Contacts may log in to the client area with a subset of permissions.
CREATE TABLE contacts (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id     BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    email         TEXT NOT NULL,
    first_name    TEXT NOT NULL,
    last_name     TEXT NOT NULL,
    phone         TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    permissions   TEXT[] NOT NULL DEFAULT '{}',
    email_prefs   TEXT[] NOT NULL DEFAULT '{}',  -- general, invoice, support, product, domain
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX contacts_email ON contacts (lower(email));
CREATE INDEX contacts_client ON contacts (client_id);

CREATE TABLE credit_log (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    amount      BIGINT NOT NULL,          -- positive adds credit, negative spends it
    description TEXT NOT NULL,
    invoice_id  BIGINT,
    admin_id    BIGINT REFERENCES admins(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX credit_log_client ON credit_log (client_id, id);

-- Catalogue.
CREATE TABLE product_groups (
    id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     TEXT NOT NULL,
    slug     TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
    headline TEXT NOT NULL DEFAULT '',
    hidden   BOOLEAN NOT NULL DEFAULT false,
    sort     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE servers (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name         TEXT NOT NULL,
    module       TEXT NOT NULL,
    hostname     TEXT NOT NULL,
    ip           TEXT NOT NULL DEFAULT '',
    port         INTEGER NOT NULL DEFAULT 0,
    secure       BOOLEAN NOT NULL DEFAULT true,
    username     TEXT NOT NULL DEFAULT '',
    secret       BYTEA,                    -- AES-GCM sealed password / token
    nameservers  TEXT[] NOT NULL DEFAULT '{}',
    max_accounts INTEGER NOT NULL DEFAULT 0, -- 0 = unlimited
    disabled     BOOLEAN NOT NULL DEFAULT false,
    group_name   TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id         BIGINT NOT NULL REFERENCES product_groups(id),
    name             TEXT NOT NULL,
    slug             TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
    description      TEXT NOT NULL DEFAULT '',
    kind             TEXT NOT NULL DEFAULT 'hosting' CHECK (kind IN ('hosting','reseller','server','other')),
    module           TEXT NOT NULL DEFAULT '',
    module_config    JSONB NOT NULL DEFAULT '{}',
    server_group     TEXT NOT NULL DEFAULT '',
    pay_type         TEXT NOT NULL DEFAULT 'recurring' CHECK (pay_type IN ('free','onetime','recurring')),
    auto_setup       TEXT NOT NULL DEFAULT 'payment' CHECK (auto_setup IN ('order','payment','accept','never')),
    require_domain   BOOLEAN NOT NULL DEFAULT false,
    stock            INTEGER,                -- NULL = unlimited
    taxable          BOOLEAN NOT NULL DEFAULT true,
    hidden           BOOLEAN NOT NULL DEFAULT false,
    retired          BOOLEAN NOT NULL DEFAULT false,
    prorata          BOOLEAN NOT NULL DEFAULT false,
    prorata_day      SMALLINT NOT NULL DEFAULT 1 CHECK (prorata_day BETWEEN 1 AND 31),
    prorata_charge_next SMALLINT NOT NULL DEFAULT 0,
    welcome_email    TEXT NOT NULL DEFAULT '',
    upgrades         BIGINT[] NOT NULL DEFAULT '{}', -- products this one may move to
    sort             INTEGER NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE product_prices (
    product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    currency   TEXT NOT NULL REFERENCES currencies(code) ON UPDATE CASCADE,
    cycle      TEXT NOT NULL CHECK (cycle IN ('onetime','monthly','quarterly','semiannually','annually','biennially','triennially')),
    price      BIGINT NOT NULL CHECK (price >= 0),
    setup_fee  BIGINT NOT NULL DEFAULT 0 CHECK (setup_fee >= 0),
    PRIMARY KEY (product_id, currency, cycle)
);

-- Configurable options: a group of options attached to products; each option
-- is a dropdown/radio (sub-options), a yes/no toggle or a quantity.
CREATE TABLE option_groups (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    products    BIGINT[] NOT NULL DEFAULT '{}'
);
CREATE TABLE options (
    id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_id  BIGINT NOT NULL REFERENCES option_groups(id) ON DELETE CASCADE,
    name      TEXT NOT NULL,
    kind      TEXT NOT NULL CHECK (kind IN ('select','toggle','quantity')),
    min_qty   INTEGER NOT NULL DEFAULT 0,
    max_qty   INTEGER NOT NULL DEFAULT 0,
    module_key TEXT NOT NULL DEFAULT '',     -- passed to the provisioning module
    hidden    BOOLEAN NOT NULL DEFAULT false,
    sort      INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE option_values (
    id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    option_id BIGINT NOT NULL REFERENCES options(id) ON DELETE CASCADE,
    name      TEXT NOT NULL,
    module_value TEXT NOT NULL DEFAULT '',
    hidden    BOOLEAN NOT NULL DEFAULT false,
    sort      INTEGER NOT NULL DEFAULT 0
);
-- Price of one unit (quantity) or of selecting the value, per cycle.
CREATE TABLE option_prices (
    value_id  BIGINT NOT NULL REFERENCES option_values(id) ON DELETE CASCADE,
    currency  TEXT NOT NULL REFERENCES currencies(code) ON UPDATE CASCADE,
    cycle     TEXT NOT NULL,
    price     BIGINT NOT NULL CHECK (price >= 0),
    setup_fee BIGINT NOT NULL DEFAULT 0 CHECK (setup_fee >= 0),
    PRIMARY KEY (value_id, currency, cycle)
);

CREATE TABLE addons (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    products    BIGINT[] NOT NULL DEFAULT '{}',
    module      TEXT NOT NULL DEFAULT '',
    taxable     BOOLEAN NOT NULL DEFAULT true,
    auto_setup  TEXT NOT NULL DEFAULT 'payment' CHECK (auto_setup IN ('order','payment','accept','never')),
    hidden      BOOLEAN NOT NULL DEFAULT false,
    retired     BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE addon_prices (
    addon_id  BIGINT NOT NULL REFERENCES addons(id) ON DELETE CASCADE,
    currency  TEXT NOT NULL REFERENCES currencies(code) ON UPDATE CASCADE,
    cycle     TEXT NOT NULL,
    price     BIGINT NOT NULL CHECK (price >= 0),
    setup_fee BIGINT NOT NULL DEFAULT 0 CHECK (setup_fee >= 0),
    PRIMARY KEY (addon_id, currency, cycle)
);

CREATE TABLE tlds (
    tld          TEXT PRIMARY KEY CHECK (tld ~ '^\.[a-z0-9.-]+$'),
    registrar    TEXT NOT NULL DEFAULT '',
    epp_required BOOLEAN NOT NULL DEFAULT true,
    id_protection BOOLEAN NOT NULL DEFAULT false,
    dns_management BOOLEAN NOT NULL DEFAULT false,
    grace_days   INTEGER NOT NULL DEFAULT 0,
    sort         INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE tld_prices (
    tld      TEXT NOT NULL REFERENCES tlds(tld) ON DELETE CASCADE,
    currency TEXT NOT NULL REFERENCES currencies(code) ON UPDATE CASCADE,
    years    SMALLINT NOT NULL CHECK (years BETWEEN 1 AND 10),
    register BIGINT,          -- NULL = not offered for this period
    transfer BIGINT,
    renew    BIGINT,
    PRIMARY KEY (tld, currency, years)
);

CREATE TABLE promotions (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code          TEXT NOT NULL,
    kind          TEXT NOT NULL CHECK (kind IN ('percent','fixed','override','freesetup')),
    value         BIGINT NOT NULL DEFAULT 0,
    currency      TEXT REFERENCES currencies(code),  -- required for fixed/override
    recurring     BOOLEAN NOT NULL DEFAULT false,
    recur_for     INTEGER NOT NULL DEFAULT 0,
    products      BIGINT[] NOT NULL DEFAULT '{}',
    cycles        TEXT[] NOT NULL DEFAULT '{}',
    start_date    DATE,
    end_date      DATE,
    max_uses      INTEGER NOT NULL DEFAULT 0,
    uses          INTEGER NOT NULL DEFAULT 0,
    once_per_client BOOLEAN NOT NULL DEFAULT false,
    new_clients_only BOOLEAN NOT NULL DEFAULT false,
    notes         TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX promotions_code ON promotions (lower(code));

CREATE TABLE tax_rules (
    id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    level   SMALLINT NOT NULL CHECK (level IN (1,2)),
    name    TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT '',   -- '' = all countries
    state   TEXT NOT NULL DEFAULT '',   -- '' = all states
    rate    INTEGER NOT NULL CHECK (rate >= 0) -- 1/100000
);

-- Orders and what they create.
CREATE TABLE orders (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id),
    number      TEXT NOT NULL UNIQUE,
    status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','fraud','cancelled')),
    invoice_id  BIGINT,
    promo_code  TEXT NOT NULL DEFAULT '',
    currency    TEXT NOT NULL,
    total       BIGINT NOT NULL,
    ip          TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX orders_client ON orders (client_id);
CREATE INDEX orders_status ON orders (status) WHERE status = 'pending';

CREATE TABLE services (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id        BIGINT NOT NULL REFERENCES clients(id),
    order_id         BIGINT REFERENCES orders(id),
    product_id       BIGINT NOT NULL REFERENCES products(id),
    server_id        BIGINT REFERENCES servers(id),
    domain           TEXT NOT NULL DEFAULT '',
    username         TEXT NOT NULL DEFAULT '',
    password         BYTEA,                  -- sealed
    dedicated_ip     TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','terminated','cancelled','fraud')),
    cycle            TEXT NOT NULL,
    currency         TEXT NOT NULL,
    first_amount     BIGINT NOT NULL DEFAULT 0,
    recurring_amount BIGINT NOT NULL DEFAULT 0,
    promo_id         BIGINT REFERENCES promotions(id) ON DELETE SET NULL,
    promo_renewals   INTEGER NOT NULL DEFAULT 0, -- renewals billed with promo so far
    anchor_day       SMALLINT NOT NULL DEFAULT 1,
    registered_on    DATE NOT NULL,
    next_due         DATE,                    -- first unpaid day
    next_invoice     DATE,                    -- period start of next invoice to raise
    terminated_on    DATE,
    suspend_reason   TEXT NOT NULL DEFAULT '',
    overdue_exempt   BOOLEAN NOT NULL DEFAULT false,
    config           JSONB NOT NULL DEFAULT '{}', -- chosen configurable options {option_id: value_id|qty}
    module_data      JSONB NOT NULL DEFAULT '{}', -- opaque module state
    notes            TEXT NOT NULL DEFAULT '',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX services_client ON services (client_id);
CREATE INDEX services_due ON services (next_invoice) WHERE status IN ('active','suspended');
CREATE INDEX services_overdue ON services (next_due) WHERE status IN ('active','suspended');

CREATE TABLE service_addons (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id       BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    addon_id         BIGINT REFERENCES addons(id) ON DELETE SET NULL,
    order_id         BIGINT REFERENCES orders(id),
    name             TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','terminated','cancelled','fraud')),
    cycle            TEXT NOT NULL,
    currency         TEXT NOT NULL,
    first_amount     BIGINT NOT NULL DEFAULT 0,
    recurring_amount BIGINT NOT NULL DEFAULT 0,
    taxable          BOOLEAN NOT NULL DEFAULT true,
    anchor_day       SMALLINT NOT NULL DEFAULT 1,
    registered_on    DATE NOT NULL,
    next_due         DATE,
    next_invoice     DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX service_addons_due ON service_addons (next_invoice) WHERE status IN ('active','suspended');

CREATE TABLE domains (
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id        BIGINT NOT NULL REFERENCES clients(id),
    order_id         BIGINT REFERENCES orders(id),
    name             TEXT NOT NULL CHECK (name = lower(name)),
    registrar        TEXT NOT NULL DEFAULT '',
    kind             TEXT NOT NULL DEFAULT 'register' CHECK (kind IN ('register','transfer')),
    status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','pending_transfer','active','grace','redemption','expired','cancelled','transferred_away','fraud')),
    years            SMALLINT NOT NULL DEFAULT 1,
    currency         TEXT NOT NULL,
    first_amount     BIGINT NOT NULL DEFAULT 0,
    recurring_amount BIGINT NOT NULL DEFAULT 0,
    registered_on    DATE NOT NULL,
    expires_on       DATE,
    next_due         DATE,
    next_invoice     DATE,
    auto_renew       BOOLEAN NOT NULL DEFAULT true,
    id_protection    BOOLEAN NOT NULL DEFAULT false,
    dns_management   BOOLEAN NOT NULL DEFAULT false,
    epp_code         BYTEA,                    -- sealed
    nameservers      TEXT[] NOT NULL DEFAULT '{}',
    notes            TEXT NOT NULL DEFAULT '',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    synced_at        TIMESTAMPTZ
);
CREATE UNIQUE INDEX domains_live_name ON domains (name)
    WHERE status NOT IN ('cancelled','expired','transferred_away','fraud');
CREATE INDEX domains_client ON domains (client_id);
CREATE INDEX domains_due ON domains (next_invoice) WHERE status IN ('active','grace');

-- Invoices. An invoice is immutable once paid except for refunds.
CREATE TABLE invoices (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id      BIGINT NOT NULL REFERENCES clients(id),
    number         TEXT UNIQUE,              -- assigned when issued (sequential, gap-free)
    status         TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('draft','unpaid','paid','cancelled','refunded','collections')),
    currency       TEXT NOT NULL,
    issued_on      DATE NOT NULL,
    due_on         DATE NOT NULL,
    paid_at        TIMESTAMPTZ,
    subtotal       BIGINT NOT NULL DEFAULT 0,
    tax1           BIGINT NOT NULL DEFAULT 0,
    tax2           BIGINT NOT NULL DEFAULT 0,
    tax1_name      TEXT NOT NULL DEFAULT '',
    tax2_name      TEXT NOT NULL DEFAULT '',
    tax1_rate      INTEGER NOT NULL DEFAULT 0,
    tax2_rate      INTEGER NOT NULL DEFAULT 0,
    tax_compound   BOOLEAN NOT NULL DEFAULT false,
    tax_inclusive  BOOLEAN NOT NULL DEFAULT false,
    total          BIGINT NOT NULL DEFAULT 0,
    credit         BIGINT NOT NULL DEFAULT 0 CHECK (credit >= 0), -- credit applied
    paid           BIGINT NOT NULL DEFAULT 0,  -- sum of gateway payments net of refunds
    gateway        TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    reminders_sent SMALLINT NOT NULL DEFAULT 0,
    late_fee_added BOOLEAN NOT NULL DEFAULT false,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX invoices_client ON invoices (client_id, id DESC);
CREATE INDEX invoices_unpaid ON invoices (due_on) WHERE status = 'unpaid';

CREATE TABLE invoice_items (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_id  BIGINT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('service','addon','domain_register','domain_transfer','domain_renew','setup','upgrade','latefee','promo','credit','manual','addfunds')),
    rel_id      BIGINT,                  -- service/addon/domain id for kinds that renew something
    description TEXT NOT NULL,
    amount      BIGINT NOT NULL,
    taxable     BOOLEAN NOT NULL DEFAULT false,
    period_start DATE,
    period_end   DATE,
    sort        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX invoice_items_invoice ON invoice_items (invoice_id);
CREATE INDEX invoice_items_rel ON invoice_items (kind, rel_id);

CREATE TABLE invoice_numbers (
    -- Single-row counter; UPDATE ... RETURNING under the row lock makes
    -- numbers sequential and gap-free across concurrent transactions.
    id   BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
    next BIGINT NOT NULL
);
INSERT INTO invoice_numbers VALUES (true, 1);

CREATE TABLE transactions (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id),
    invoice_id  BIGINT REFERENCES invoices(id),
    gateway     TEXT NOT NULL,
    gateway_ref TEXT NOT NULL,
    currency    TEXT NOT NULL,
    amount_in   BIGINT NOT NULL DEFAULT 0 CHECK (amount_in >= 0),
    amount_out  BIGINT NOT NULL DEFAULT 0 CHECK (amount_out >= 0),
    fees        BIGINT NOT NULL DEFAULT 0,
    refund_of   BIGINT REFERENCES transactions(id),
    description TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (gateway, gateway_ref)          -- makes webhook replays harmless
);
CREATE INDEX transactions_invoice ON transactions (invoice_id);
CREATE INDEX transactions_client ON transactions (client_id, id DESC);

-- Stored payment methods (tokens only; card data never touches us).
CREATE TABLE pay_methods (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    gateway     TEXT NOT NULL,
    token       TEXT NOT NULL,
    label       TEXT NOT NULL DEFAULT '',  -- e.g. "Visa •••• 4242"
    expires     TEXT NOT NULL DEFAULT '',  -- MM/YY
    is_default  BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX pay_methods_client ON pay_methods (client_id);

CREATE TABLE quotes (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id),
    subject     TEXT NOT NULL,
    stage       TEXT NOT NULL DEFAULT 'draft' CHECK (stage IN ('draft','delivered','on_hold','accepted','lost','dead')),
    currency    TEXT NOT NULL,
    valid_until DATE NOT NULL,
    notes       TEXT NOT NULL DEFAULT '',
    invoice_id  BIGINT REFERENCES invoices(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE quote_items (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    quote_id    BIGINT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    quantity    INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    unit_price  BIGINT NOT NULL,
    discount    INTEGER NOT NULL DEFAULT 0 CHECK (discount BETWEEN 0 AND 100000),
    taxable     BOOLEAN NOT NULL DEFAULT true,
    sort        INTEGER NOT NULL DEFAULT 0
);

-- A paid-for change of plan, applied when its invoice is paid.
CREATE TABLE upgrades (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id     BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    new_product_id BIGINT NOT NULL REFERENCES products(id),
    new_cycle      TEXT NOT NULL,
    new_config     JSONB NOT NULL DEFAULT '{}',
    new_recurring  BIGINT NOT NULL,
    amount         BIGINT NOT NULL,
    applied        BOOLEAN NOT NULL DEFAULT false,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cancel_requests (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id  BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL CHECK (kind IN ('immediate','end_of_period')),
    reason      TEXT NOT NULL DEFAULT '',
    done        BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cancel_requests_open ON cancel_requests (service_id) WHERE NOT done;

-- Affiliates.
CREATE TABLE affiliates (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id       BIGINT NOT NULL UNIQUE REFERENCES clients(id) ON DELETE CASCADE,
    code            TEXT NOT NULL UNIQUE,
    commission_kind TEXT NOT NULL DEFAULT 'percent' CHECK (commission_kind IN ('percent','fixed')),
    commission      BIGINT NOT NULL DEFAULT 0,
    recurring       BOOLEAN NOT NULL DEFAULT false,
    balance         BIGINT NOT NULL DEFAULT 0,  -- in client's currency, payable
    pending         BIGINT NOT NULL DEFAULT 0,  -- maturing commissions
    withdrawn       BIGINT NOT NULL DEFAULT 0,
    visitors        BIGINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE affiliate_referrals (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    affiliate_id BIGINT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
    service_id   BIGINT NOT NULL UNIQUE REFERENCES services(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE affiliate_commissions (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    affiliate_id BIGINT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
    referral_id  BIGINT REFERENCES affiliate_referrals(id) ON DELETE SET NULL,
    invoice_id   BIGINT REFERENCES invoices(id),
    amount       BIGINT NOT NULL,
    matures_on   DATE NOT NULL,
    cleared      BOOLEAN NOT NULL DEFAULT false,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (referral_id, invoice_id)
);
CREATE TABLE affiliate_payouts (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    affiliate_id BIGINT NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
    amount       BIGINT NOT NULL CHECK (amount > 0),
    method       TEXT NOT NULL DEFAULT 'credit',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Support.
CREATE TABLE departments (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    clients_only BOOLEAN NOT NULL DEFAULT true,
    hidden      BOOLEAN NOT NULL DEFAULT false,
    sort        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE admin_departments (
    admin_id      BIGINT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    PRIMARY KEY (admin_id, department_id)
);

CREATE TABLE tickets (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mask          TEXT NOT NULL UNIQUE,        -- public ticket id
    access_key    TEXT NOT NULL,               -- lets guests view their ticket
    department_id BIGINT NOT NULL REFERENCES departments(id),
    client_id     BIGINT REFERENCES clients(id) ON DELETE SET NULL,
    contact_id    BIGINT REFERENCES contacts(id) ON DELETE SET NULL,
    service_id    BIGINT REFERENCES services(id) ON DELETE SET NULL,
    name          TEXT NOT NULL DEFAULT '',    -- guest submitter
    email         TEXT NOT NULL DEFAULT '',
    cc            TEXT[] NOT NULL DEFAULT '{}',
    subject       TEXT NOT NULL,
    status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','customer_reply','on_hold','in_progress','closed')),
    priority      TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
    assigned_to   BIGINT REFERENCES admins(id) ON DELETE SET NULL,
    flagged       BOOLEAN NOT NULL DEFAULT false,
    last_reply_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX tickets_client ON tickets (client_id, last_reply_at DESC);
CREATE INDEX tickets_active ON tickets (status, last_reply_at) WHERE status <> 'closed';

CREATE TABLE ticket_replies (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id  BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    admin_id   BIGINT REFERENCES admins(id) ON DELETE SET NULL,
    client_id  BIGINT REFERENCES clients(id) ON DELETE SET NULL,
    contact_id BIGINT REFERENCES contacts(id) ON DELETE SET NULL,
    name       TEXT NOT NULL DEFAULT '',
    email      TEXT NOT NULL DEFAULT '',
    message    TEXT NOT NULL,
    internal   BOOLEAN NOT NULL DEFAULT false,  -- staff note, never shown to client
    rating     SMALLINT CHECK (rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ticket_replies_ticket ON ticket_replies (ticket_id, id);

CREATE TABLE attachments (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ticket_id  BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
    reply_id   BIGINT REFERENCES ticket_replies(id) ON DELETE CASCADE,
    filename   TEXT NOT NULL,
    mime       TEXT NOT NULL,
    size       BIGINT NOT NULL,
    sha256     BYTEA NOT NULL,
    stored_as  TEXT NOT NULL,     -- random name inside the attachments directory
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE predefined_replies (
    id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name    TEXT NOT NULL,
    message TEXT NOT NULL
);

-- Content.
CREATE TABLE announcements (
    id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title        TEXT NOT NULL,
    body         TEXT NOT NULL,
    published    BOOLEAN NOT NULL DEFAULT false,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE kb_categories (
    id     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    parent BIGINT REFERENCES kb_categories(id) ON DELETE CASCADE,
    name   TEXT NOT NULL,
    hidden BOOLEAN NOT NULL DEFAULT false,
    sort   INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE kb_articles (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id BIGINT NOT NULL REFERENCES kb_categories(id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL,
    tags        TEXT[] NOT NULL DEFAULT '{}',
    views       BIGINT NOT NULL DEFAULT 0,
    useful      BIGINT NOT NULL DEFAULT 0,
    hidden      BOOLEAN NOT NULL DEFAULT false,
    search      TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', title || ' ' || body)) STORED,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX kb_articles_search ON kb_articles USING GIN (search);

CREATE TABLE network_issues (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'outage' CHECK (kind IN ('outage','maintenance','other')),
    server_id  BIGINT REFERENCES servers(id) ON DELETE SET NULL,
    priority   TEXT NOT NULL DEFAULT 'medium',
    status     TEXT NOT NULL DEFAULT 'reported' CHECK (status IN ('reported','investigating','in_progress','scheduled','resolved')),
    starts_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    ends_at    TIMESTAMPTZ
);

-- Mail.
CREATE TABLE email_templates (
    name     TEXT PRIMARY KEY,
    kind     TEXT NOT NULL CHECK (kind IN ('general','invoice','product','domain','support','admin','affiliate')),
    subject  TEXT NOT NULL,
    body     TEXT NOT NULL,              -- text/template source
    disabled BOOLEAN NOT NULL DEFAULT false,
    custom   BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE email_log (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client_id  BIGINT REFERENCES clients(id) ON DELETE CASCADE,
    recipient  TEXT NOT NULL,
    subject    TEXT NOT NULL,
    body       TEXT NOT NULL,
    error      TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX email_log_client ON email_log (client_id, id DESC);

-- Audit.
CREATE TABLE activity_log (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor      TEXT NOT NULL,              -- 'system', 'admin:3', 'client:9', 'api:key'
    client_id  BIGINT REFERENCES clients(id) ON DELETE SET NULL,
    message    TEXT NOT NULL,
    ip         TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_client ON activity_log (client_id, id DESC);
CREATE INDEX activity_log_time ON activity_log (created_at DESC);

CREATE TABLE module_log (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    module     TEXT NOT NULL,
    action     TEXT NOT NULL,
    request    TEXT NOT NULL,
    response   TEXT NOT NULL,
    error      TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Login throttling and one-time tokens (password reset, email verification).
CREATE TABLE tokens (
    hash       BYTEA PRIMARY KEY,         -- SHA-256 of the token sent to the user
    purpose    TEXT NOT NULL,
    subject    TEXT NOT NULL,             -- 'client:9', 'admin:3', 'contact:4'
    expires_at TIMESTAMPTZ NOT NULL
);

-- scs session store.
CREATE TABLE sessions (
    token  TEXT PRIMARY KEY,
    data   BYTEA NOT NULL,
    expiry TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_expiry_idx ON sessions (expiry);

-- +goose Down
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
