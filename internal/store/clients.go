package store

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
)

// GetSetting returns the value stored under key, or ErrNotFound.
func GetSetting(ctx context.Context, q db.Q, key string) (string, error) {
	return scalar[string](ctx, q, `SELECT value FROM settings WHERE key = $1`, key)
}

// PutSetting stores value under key.
func PutSetting(ctx context.Context, q db.Q, key, value string) error {
	_, err := q.Exec(ctx, `INSERT INTO settings (key, value) VALUES ($1, $2)
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, key, value)
	return err
}

const clientCols = `id, group_id, email, password_hash, first_name, last_name, company, address1, address2,
	city, state, postcode, country, phone, tax_id, currency, status, credit, tax_exempt, late_fee_exempt,
	overdue_exempt, totp_secret, notes, language, email_verified_at, marketing_opt_in, created_at, updated_at, last_login_at`

// CreateClient inserts c and returns it with its ID.
func CreateClient(ctx context.Context, q db.Q, c Client) (Client, error) {
	return one[Client](ctx, q, `INSERT INTO clients (group_id, email, password_hash, first_name, last_name, company,
		address1, address2, city, state, postcode, country, phone, tax_id, currency, status, tax_exempt,
		late_fee_exempt, overdue_exempt, notes, language, marketing_opt_in)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
		RETURNING `+clientCols,
		c.GroupID, strings.TrimSpace(c.Email), c.PasswordHash, c.FirstName, c.LastName, c.Company,
		c.Address1, c.Address2, c.City, c.State, c.Postcode, c.Country, c.Phone, c.TaxID, c.Currency,
		c.Status, c.TaxExempt, c.LateFeeExempt, c.OverdueExempt, c.Notes, c.Language, c.MarketingOptIn)
}

// UpdateClient writes the editable profile fields of c.
func UpdateClient(ctx context.Context, q db.Q, c Client) error {
	return exec(ctx, q, `UPDATE clients SET group_id=$2, email=$3, first_name=$4, last_name=$5, company=$6,
		address1=$7, address2=$8, city=$9, state=$10, postcode=$11, country=$12, phone=$13, tax_id=$14,
		currency=$15, status=$16, tax_exempt=$17, late_fee_exempt=$18, overdue_exempt=$19, notes=$20,
		language=$21, marketing_opt_in=$22, updated_at=now() WHERE id=$1`,
		c.ID, c.GroupID, strings.TrimSpace(c.Email), c.FirstName, c.LastName, c.Company, c.Address1, c.Address2,
		c.City, c.State, c.Postcode, c.Country, c.Phone, c.TaxID, c.Currency, c.Status, c.TaxExempt,
		c.LateFeeExempt, c.OverdueExempt, c.Notes, c.Language, c.MarketingOptIn)
}

// GetClient loads a client by ID.
func GetClient(ctx context.Context, q db.Q, id int64) (Client, error) {
	return one[Client](ctx, q, `SELECT `+clientCols+` FROM clients WHERE id = $1`, id)
}

// LockClient loads a client by ID and locks the row until the transaction
// ends. Every operation that changes a client's money takes this lock first,
// which serialises them per client without a global lock.
func LockClient(ctx context.Context, q db.Q, id int64) (Client, error) {
	return one[Client](ctx, q, `SELECT `+clientCols+` FROM clients WHERE id = $1 FOR UPDATE`, id)
}

// GetClientByEmail loads a client by e-mail, case-insensitively.
func GetClientByEmail(ctx context.Context, q db.Q, email string) (Client, error) {
	return one[Client](ctx, q, `SELECT `+clientCols+` FROM clients WHERE lower(email) = lower($1)`, strings.TrimSpace(email))
}

// SetClientPassword replaces a client's password hash.
func SetClientPassword(ctx context.Context, q db.Q, id int64, hash string) error {
	return exec(ctx, q, `UPDATE clients SET password_hash=$2, updated_at=now() WHERE id=$1`, id, hash)
}

// SetClientLanguage records a client's preferred interface language.
func SetClientLanguage(ctx context.Context, q db.Q, id int64, lang string) error {
	return exec(ctx, q, `UPDATE clients SET language=$2 WHERE id=$1`, id, lang)
}

// SetClientTOTP sets or clears (empty) a client's TOTP secret.
func SetClientTOTP(ctx context.Context, q db.Q, id int64, secret string) error {
	return exec(ctx, q, `UPDATE clients SET totp_secret=$2 WHERE id=$1`, id, secret)
}

// TouchClientLogin records a successful login.
func TouchClientLogin(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE clients SET last_login_at=now() WHERE id=$1`, id)
}

// MarkClientEmailVerified records e-mail verification.
func MarkClientEmailVerified(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE clients SET email_verified_at=now() WHERE id=$1 AND email_verified_at IS NULL`, id)
}

// ClientFilter narrows ListClients.
type ClientFilter struct {
	Search  string // name, company or e-mail substring
	Status  string
	GroupID int64
}

// Audience selects clients to write to; zero fields do not restrict it.
type Audience struct {
	GroupID   int64
	ProductID int64 // with an active or suspended service of this product
	ServerID  int64 // with such a service on this server
	OptedIn   bool  // agreed to receive news and offers
}

// AudienceIDs returns the active clients of an audience.
func AudienceIDs(ctx context.Context, q db.Q, a Audience) ([]int64, error) {
	var w where
	w.add(`c.status = 'active'`)
	if a.GroupID != 0 {
		w.add(`c.group_id = ?`, a.GroupID)
	}
	if a.OptedIn {
		w.add(`c.marketing_opt_in`)
	}
	if a.ProductID != 0 {
		w.add(`EXISTS (SELECT 1 FROM services s WHERE s.client_id=c.id AND s.product_id=? AND s.status IN ('active','suspended'))`, a.ProductID)
	}
	if a.ServerID != 0 {
		w.add(`EXISTS (SELECT 1 FROM services s WHERE s.client_id=c.id AND s.server_id=? AND s.status IN ('active','suspended'))`, a.ServerID)
	}
	rows, err := q.Query(ctx, `SELECT c.id FROM clients c`+w.sql()+` ORDER BY c.id`, w.args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

// ClientRow is a client with summary figures for lists.
type ClientRow struct {
	Client
	Services int64 `json:"services"`
}

// ListClients returns clients matching f, newest first, and the total count.
func ListClients(ctx context.Context, q db.Q, f ClientFilter, p Page) ([]ClientRow, int64, error) {
	var w where
	if f.Search != "" {
		w.add(`(first_name || ' ' || last_name ILIKE ? OR company ILIKE ? OR email ILIKE ?)`, like(f.Search), like(f.Search), like(f.Search))
	}
	if f.Status != "" {
		w.add(`status = ?`, f.Status)
	}
	if f.GroupID != 0 {
		w.add(`group_id = ?`, f.GroupID)
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM clients`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[ClientRow](ctx, q, `SELECT `+clientCols+`,
		(SELECT count(*) FROM services s WHERE s.client_id = clients.id AND s.status IN ('active','suspended')) AS services
		FROM clients`+w.sql()+` ORDER BY id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// AddCredit changes a client's credit balance by amount (which may be
// negative) and records why. The CHECK constraint on clients.credit makes
// overspending fail rather than go negative.
func AddCredit(ctx context.Context, q db.Q, clientID int64, amount money.Amount, desc string, invoiceID, adminID *int64) error {
	if amount == 0 {
		return nil
	}
	if err := exec(ctx, q, `UPDATE clients SET credit = credit + $2 WHERE id = $1`, clientID, amount); err != nil {
		return err
	}
	_, err := q.Exec(ctx, `INSERT INTO credit_log (client_id, amount, description, invoice_id, admin_id)
		VALUES ($1,$2,$3,$4,$5)`, clientID, amount, desc, invoiceID, adminID)
	return err
}

// ListCredit returns a client's credit history, newest first.
func ListCredit(ctx context.Context, q db.Q, clientID int64) ([]CreditEntry, error) {
	return all[CreditEntry](ctx, q, `SELECT * FROM credit_log WHERE client_id=$1 ORDER BY id DESC LIMIT 500`, clientID)
}

// Contacts.

// ListContacts returns a client's contacts.
func ListContacts(ctx context.Context, q db.Q, clientID int64) ([]Contact, error) {
	return all[Contact](ctx, q, `SELECT * FROM contacts WHERE client_id=$1 ORDER BY id`, clientID)
}

// GetContact loads a contact.
func GetContact(ctx context.Context, q db.Q, id int64) (Contact, error) {
	return one[Contact](ctx, q, `SELECT * FROM contacts WHERE id=$1`, id)
}

// GetContactByEmail loads a contact by e-mail.
func GetContactByEmail(ctx context.Context, q db.Q, email string) (Contact, error) {
	return one[Contact](ctx, q, `SELECT * FROM contacts WHERE lower(email)=lower($1)`, strings.TrimSpace(email))
}

// SaveContact inserts (ID 0) or updates a contact.
func SaveContact(ctx context.Context, q db.Q, c Contact) (Contact, error) {
	if c.ID == 0 {
		return one[Contact](ctx, q, `INSERT INTO contacts (client_id, email, first_name, last_name, phone, password_hash, permissions, email_prefs)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, c.ClientID, c.Email, c.FirstName, c.LastName, c.Phone, c.PasswordHash, c.Permissions, c.EmailPrefs)
	}
	return one[Contact](ctx, q, `UPDATE contacts SET email=$3, first_name=$4, last_name=$5, phone=$6, permissions=$7, email_prefs=$8,
		password_hash = CASE WHEN $9 <> '' THEN $9 ELSE password_hash END
		WHERE id=$1 AND client_id=$2 RETURNING *`, c.ID, c.ClientID, c.Email, c.FirstName, c.LastName, c.Phone, c.Permissions, c.EmailPrefs, c.PasswordHash)
}

// DeleteContact removes a contact belonging to clientID.
func DeleteContact(ctx context.Context, q db.Q, clientID, id int64) error {
	return exec(ctx, q, `DELETE FROM contacts WHERE id=$1 AND client_id=$2`, id, clientID)
}

// Client groups.

// ListClientGroups returns all groups.
func ListClientGroups(ctx context.Context, q db.Q) ([]ClientGroup, error) {
	return all[ClientGroup](ctx, q, `SELECT * FROM client_groups ORDER BY name`)
}

// GetClientGroup loads a group.
func GetClientGroup(ctx context.Context, q db.Q, id int64) (ClientGroup, error) {
	return one[ClientGroup](ctx, q, `SELECT * FROM client_groups WHERE id=$1`, id)
}

// SaveClientGroup inserts or updates a group.
func SaveClientGroup(ctx context.Context, q db.Q, g ClientGroup) (ClientGroup, error) {
	if g.ID == 0 {
		return one[ClientGroup](ctx, q, `INSERT INTO client_groups (name, colour, discount) VALUES ($1,$2,$3) RETURNING *`, g.Name, g.Colour, g.Discount)
	}
	return one[ClientGroup](ctx, q, `UPDATE client_groups SET name=$2, colour=$3, discount=$4 WHERE id=$1 RETURNING *`, g.ID, g.Name, g.Colour, g.Discount)
}

// DeleteClientGroup removes a group; members become ungrouped.
func DeleteClientGroup(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM client_groups WHERE id=$1`, id)
}
