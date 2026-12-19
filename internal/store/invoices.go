package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
)

// CreateInvoice inserts the invoice header. Totals are written later by
// SetInvoiceTotals once items exist.
func CreateInvoice(ctx context.Context, q db.Q, inv Invoice) (Invoice, error) {
	return one[Invoice](ctx, q, `INSERT INTO invoices (client_id, number, status, currency, issued_on, due_on, gateway, notes,
		tax1_name, tax2_name, tax1_rate, tax2_rate, tax_compound, tax_inclusive)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
		inv.ClientID, inv.Number, inv.Status, inv.Currency, inv.IssuedOn, inv.DueOn, inv.Gateway, inv.Notes,
		inv.Tax1Name, inv.Tax2Name, inv.Tax1Rate, inv.Tax2Rate, inv.TaxCompound, inv.TaxInclusive)
}

// NextInvoiceNumber takes the next sequential invoice number. Because the
// counter row stays locked until the caller's transaction ends, numbers are
// gap-free: a rolled-back transaction gives its number back.
func NextInvoiceNumber(ctx context.Context, q db.Q) (int64, error) {
	return scalar[int64](ctx, q, `UPDATE invoice_numbers SET next = next + 1 RETURNING next - 1`)
}

// SetInvoiceNumber assigns a number to a draft.
func SetInvoiceNumber(ctx context.Context, q db.Q, id int64, number string) error {
	return exec(ctx, q, `UPDATE invoices SET number=$2 WHERE id=$1 AND number IS NULL`, id, number)
}

// GetInvoice loads an invoice.
func GetInvoice(ctx context.Context, q db.Q, id int64) (Invoice, error) {
	return one[Invoice](ctx, q, `SELECT * FROM invoices WHERE id=$1`, id)
}

// LockInvoice loads and locks an invoice.
func LockInvoice(ctx context.Context, q db.Q, id int64) (Invoice, error) {
	return one[Invoice](ctx, q, `SELECT * FROM invoices WHERE id=$1 FOR UPDATE`, id)
}

// UpdateInvoice writes the mutable header columns.
func UpdateInvoice(ctx context.Context, q db.Q, inv Invoice) error {
	return exec(ctx, q, `UPDATE invoices SET status=$2, issued_on=$3, due_on=$4, paid_at=$5, subtotal=$6, tax1=$7, tax2=$8,
		tax1_name=$9, tax2_name=$10, tax1_rate=$11, tax2_rate=$12, tax_compound=$13, tax_inclusive=$14, total=$15,
		credit=$16, paid=$17, gateway=$18, notes=$19, reminders_sent=$20, late_fee_added=$21, updated_at=now() WHERE id=$1`,
		inv.ID, inv.Status, inv.IssuedOn, inv.DueOn, inv.PaidAt, inv.Subtotal, inv.Tax1, inv.Tax2, inv.Tax1Name,
		inv.Tax2Name, inv.Tax1Rate, inv.Tax2Rate, inv.TaxCompound, inv.TaxInclusive, inv.Total, inv.Credit, inv.Paid,
		inv.Gateway, inv.Notes, inv.RemindersSent, inv.LateFeeAdded)
}

// AddInvoiceItems inserts items in one round trip.
func AddInvoiceItems(ctx context.Context, q db.Q, invoiceID int64, items []InvoiceItem) error {
	b := &pgx.Batch{}
	for i, it := range items {
		b.Queue(`INSERT INTO invoice_items (invoice_id, kind, rel_id, description, amount, taxable, period_start, period_end, sort)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, invoiceID, it.Kind, it.RelID, it.Description, it.Amount, it.Taxable,
			it.PeriodStart, it.PeriodEnd, int32(i)+it.Sort)
	}
	return sendBatch(ctx, q, b)
}

// InvoiceItems returns an invoice's items in order.
func InvoiceItems(ctx context.Context, q db.Q, invoiceID int64) ([]InvoiceItem, error) {
	return all[InvoiceItem](ctx, q, `SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY sort, id`, invoiceID)
}

// UpdateInvoiceItem changes an item's text and amount.
func UpdateInvoiceItem(ctx context.Context, q db.Q, it InvoiceItem) error {
	return exec(ctx, q, `UPDATE invoice_items SET description=$3, amount=$4, taxable=$5 WHERE id=$1 AND invoice_id=$2`,
		it.ID, it.InvoiceID, it.Description, it.Amount, it.Taxable)
}

// DeleteInvoiceItem removes an item.
func DeleteInvoiceItem(ctx context.Context, q db.Q, invoiceID, itemID int64) error {
	return exec(ctx, q, `DELETE FROM invoice_items WHERE id=$1 AND invoice_id=$2`, itemID, invoiceID)
}

// InvoiceFilter narrows ListInvoices.
type InvoiceFilter struct {
	ClientID int64
	Status   string
	Issued   bool // leave out drafts
	Overdue  bool // unpaid and past due as of Today
	Today    date.Date
	Search   string // number, or part of the client's name
}

// InvoiceRow is an invoice with its client's name.
type InvoiceRow struct {
	Invoice
	ClientName string `json:"client_name"`
}

// ListInvoices lists invoices, newest first.
func ListInvoices(ctx context.Context, q db.Q, f InvoiceFilter, p Page) ([]InvoiceRow, int64, error) {
	var w where
	if f.ClientID != 0 {
		w.add(`i.client_id = ?`, f.ClientID)
	}
	if f.Status != "" {
		w.add(`i.status = ?`, f.Status)
	}
	if f.Issued {
		w.add(`i.status <> 'draft'`)
	}
	if f.Overdue {
		w.add(`i.status = 'unpaid' AND i.due_on < ?`, f.Today)
	}
	if f.Search != "" {
		w.add(`(i.number ILIKE ? OR c.first_name || ' ' || c.last_name ILIKE ?)`, like(f.Search), like(f.Search))
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM invoices i JOIN clients c ON c.id=i.client_id`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[InvoiceRow](ctx, q, `SELECT i.*, c.first_name || ' ' || c.last_name AS client_name
		FROM invoices i JOIN clients c ON c.id=i.client_id`+w.sql()+` ORDER BY i.id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// UnpaidInvoices returns unpaid invoices due on or before until, oldest
// first.
func UnpaidInvoices(ctx context.Context, q db.Q, until date.Date) ([]Invoice, error) {
	return all[Invoice](ctx, q, `SELECT * FROM invoices WHERE status='unpaid' AND due_on <= $1 ORDER BY due_on, id`, until)
}

// ClientUnpaidInvoices returns a client's unpaid invoices, oldest first.
func ClientUnpaidInvoices(ctx context.Context, q db.Q, clientID int64) ([]Invoice, error) {
	return all[Invoice](ctx, q, `SELECT * FROM invoices WHERE client_id=$1 AND status='unpaid' ORDER BY due_on, id`, clientID)
}

// UnpaidItemsFor returns open (unpaid-invoice) items that bill rel of kind.
func UnpaidItemsFor(ctx context.Context, q db.Q, kinds []string, relID int64) ([]InvoiceItem, error) {
	return all[InvoiceItem](ctx, q, `SELECT it.* FROM invoice_items it JOIN invoices i ON i.id=it.invoice_id
		WHERE i.status='unpaid' AND it.kind = ANY($1) AND it.rel_id=$2`, kinds, relID)
}

// UnpaidForService returns every unpaid invoice line about a service: its
// own, those of its add-ons and those of upgrades waiting to be paid.
func UnpaidForService(ctx context.Context, q db.Q, serviceID int64) ([]InvoiceItem, error) {
	return all[InvoiceItem](ctx, q, `SELECT it.* FROM invoice_items it JOIN invoices i ON i.id=it.invoice_id
		WHERE i.status='unpaid' AND (it.kind IN ('service','setup','promo') AND it.rel_id=$1
			OR it.kind='addon' AND it.rel_id IN (SELECT id FROM service_addons WHERE service_id=$1)
			OR it.kind='upgrade' AND it.rel_id IN (SELECT id FROM upgrades WHERE service_id=$1))
		ORDER BY it.id`, serviceID)
}

// PaidForService returns the paid invoice lines for a service, upgrades
// included, whose period reaches beyond today.
func PaidForService(ctx context.Context, q db.Q, serviceID int64, today date.Date) ([]InvoiceItem, error) {
	return all[InvoiceItem](ctx, q, `SELECT it.* FROM invoice_items it JOIN invoices i ON i.id=it.invoice_id
		WHERE i.status='paid' AND it.period_end > $2 AND (it.kind IN ('service','promo') AND it.rel_id=$1
			OR it.kind='upgrade' AND it.rel_id IN (SELECT id FROM upgrades WHERE service_id=$1))`, serviceID, today)
}

// Transactions.

// InsertTransaction records a money movement. It reports false, without
// error, when a transaction with the same gateway reference already exists:
// that is a replayed notification and must not be counted twice.
func InsertTransaction(ctx context.Context, q db.Q, t Transaction) (Transaction, bool, error) {
	t2, err := one[Transaction](ctx, q, `INSERT INTO transactions (client_id, invoice_id, gateway, gateway_ref, currency,
		amount_in, amount_out, fees, refund_of, description) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
		ON CONFLICT (gateway, gateway_ref) DO NOTHING RETURNING *`,
		t.ClientID, t.InvoiceID, t.Gateway, t.GatewayRef, t.Currency, t.AmountIn, t.AmountOut, t.Fees, t.RefundOf, t.Description)
	if errors.Is(err, ErrNotFound) {
		return t, false, nil
	}
	return t2, err == nil, err
}

// GetTransaction loads a transaction.
func GetTransaction(ctx context.Context, q db.Q, id int64) (Transaction, error) {
	return one[Transaction](ctx, q, `SELECT * FROM transactions WHERE id=$1`, id)
}

// GetTransactionByRef finds a transaction by gateway reference.
func GetTransactionByRef(ctx context.Context, q db.Q, gateway, ref string) (Transaction, error) {
	return one[Transaction](ctx, q, `SELECT * FROM transactions WHERE gateway=$1 AND gateway_ref=$2`, gateway, ref)
}

// InvoiceTransactions returns an invoice's transactions.
func InvoiceTransactions(ctx context.Context, q db.Q, invoiceID int64) ([]Transaction, error) {
	return all[Transaction](ctx, q, `SELECT * FROM transactions WHERE invoice_id=$1 ORDER BY id`, invoiceID)
}

// RefundedAmount returns how much of a transaction was already refunded.
func RefundedAmount(ctx context.Context, q db.Q, txnID int64) (money.Amount, error) {
	return scalar[money.Amount](ctx, q, `SELECT COALESCE(sum(amount_out),0)::bigint FROM transactions WHERE refund_of=$1`, txnID)
}

// ListTransactions lists transactions, newest first.
func ListTransactions(ctx context.Context, q db.Q, clientID int64, p Page) ([]Transaction, int64, error) {
	var w where
	if clientID != 0 {
		w.add(`client_id = ?`, clientID)
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM transactions`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[Transaction](ctx, q, `SELECT * FROM transactions`+w.sql()+` ORDER BY id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// Pay methods.

// ListPayMethods returns a client's stored payment methods.
func ListPayMethods(ctx context.Context, q db.Q, clientID int64) ([]PayMethod, error) {
	return all[PayMethod](ctx, q, `SELECT * FROM pay_methods WHERE client_id=$1 ORDER BY is_default DESC, id`, clientID)
}

// DefaultPayMethod returns the client's default payment method.
func DefaultPayMethod(ctx context.Context, q db.Q, clientID int64) (PayMethod, error) {
	return one[PayMethod](ctx, q, `SELECT * FROM pay_methods WHERE client_id=$1 ORDER BY is_default DESC, id DESC LIMIT 1`, clientID)
}

// SavePayMethod stores a token, making it the default.
func SavePayMethod(ctx context.Context, q db.Q, pm PayMethod) (PayMethod, error) {
	if _, err := q.Exec(ctx, `UPDATE pay_methods SET is_default=false WHERE client_id=$1`, pm.ClientID); err != nil {
		return pm, err
	}
	return one[PayMethod](ctx, q, `INSERT INTO pay_methods (client_id, gateway, token, label, expires, is_default)
		VALUES ($1,$2,$3,$4,$5,true) RETURNING *`, pm.ClientID, pm.Gateway, pm.Token, pm.Label, pm.Expires)
}

// DeletePayMethod removes a stored method of the client.
func DeletePayMethod(ctx context.Context, q db.Q, clientID, id int64) error {
	return exec(ctx, q, `DELETE FROM pay_methods WHERE id=$1 AND client_id=$2`, id, clientID)
}

// Quotes.

// SaveQuote inserts or updates a quote header.
func SaveQuote(ctx context.Context, q db.Q, qt Quote) (Quote, error) {
	if qt.ID == 0 {
		return one[Quote](ctx, q, `INSERT INTO quotes (client_id, subject, stage, currency, valid_until, notes)
			VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, qt.ClientID, qt.Subject, qt.Stage, qt.Currency, qt.ValidUntil, qt.Notes)
	}
	return one[Quote](ctx, q, `UPDATE quotes SET subject=$2, stage=$3, valid_until=$4, notes=$5, invoice_id=$6
		WHERE id=$1 RETURNING *`, qt.ID, qt.Subject, qt.Stage, qt.ValidUntil, qt.Notes, qt.InvoiceID)
}

// GetQuote loads a quote.
func GetQuote(ctx context.Context, q db.Q, id int64) (Quote, error) {
	return one[Quote](ctx, q, `SELECT * FROM quotes WHERE id=$1`, id)
}

// LockQuote loads and locks a quote.
func LockQuote(ctx context.Context, q db.Q, id int64) (Quote, error) {
	return one[Quote](ctx, q, `SELECT * FROM quotes WHERE id=$1 FOR UPDATE`, id)
}

// ListQuotes lists quotes, optionally for one client.
func ListQuotes(ctx context.Context, q db.Q, clientID int64) ([]Quote, error) {
	return all[Quote](ctx, q, `SELECT * FROM quotes WHERE $1 = 0 OR client_id=$1 ORDER BY id DESC LIMIT 500`, clientID)
}

// QuoteItems returns a quote's items.
func QuoteItems(ctx context.Context, q db.Q, quoteID int64) ([]QuoteItem, error) {
	return all[QuoteItem](ctx, q, `SELECT * FROM quote_items WHERE quote_id=$1 ORDER BY sort, id`, quoteID)
}

// SetQuoteItems replaces a quote's items.
func SetQuoteItems(ctx context.Context, q db.Q, quoteID int64, items []QuoteItem) error {
	if _, err := q.Exec(ctx, `DELETE FROM quote_items WHERE quote_id=$1`, quoteID); err != nil {
		return err
	}
	b := &pgx.Batch{}
	for i, it := range items {
		b.Queue(`INSERT INTO quote_items (quote_id, description, quantity, unit_price, discount, taxable, sort)
			VALUES ($1,$2,$3,$4,$5,$6,$7)`, quoteID, it.Description, it.Quantity, it.UnitPrice, it.Discount, it.Taxable, i)
	}
	return sendBatch(ctx, q, b)
}

// DeleteQuote removes a quote.
func DeleteQuote(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM quotes WHERE id=$1`, id)
}
