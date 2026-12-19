package core

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// Invoice item kinds.
const (
	ItemService        = "service"
	ItemAddon          = "addon"
	ItemDomainRegister = "domain_register"
	ItemDomainTransfer = "domain_transfer"
	ItemDomainRenew    = "domain_renew"
	ItemSetup          = "setup"
	ItemUpgrade        = "upgrade"
	ItemLateFee        = "latefee"
	ItemPromo          = "promo"
	ItemManual         = "manual"
	ItemAddFunds       = "addfunds"
)

// Invoice statuses.
const (
	InvoiceDraft     = "draft"
	InvoiceUnpaid    = "unpaid"
	InvoicePaid      = "paid"
	InvoiceCancelled = "cancelled"
	InvoiceRefunded  = "refunded"
)

// taxFor returns the tax configuration that applies to a client.
// For each level the most specific rule wins: country and state, then
// country, then the catch-all rule.
func (c *Core) taxFor(ctx context.Context, q db.Q, cl store.Client) (billing.TaxConfig, error) {
	s := c.Settings()
	tc := billing.TaxConfig{Compound: s.TaxCompound, Inclusive: s.TaxInclusive}
	if !s.TaxEnabled || cl.TaxExempt {
		return tc, nil
	}
	rules, err := store.ListTaxRules(ctx, q)
	if err != nil {
		return tc, err
	}
	best := [3]int{-1, -1, -1} // specificity per level
	for _, r := range rules {
		spec := -1
		switch {
		case r.Country == "" && r.State == "":
			spec = 0
		case r.Country == cl.Country && r.State == "":
			spec = 1
		case r.Country == cl.Country && equalFold(r.State, cl.State):
			spec = 2
		}
		if spec <= best[r.Level] {
			continue
		}
		best[r.Level] = spec
		if r.Level == 1 {
			tc.Rate1, tc.Name1 = int64(r.Rate), r.Name
		} else {
			tc.Rate2, tc.Name2 = int64(r.Rate), r.Name
		}
	}
	return tc, nil
}

// newInvoice inserts an invoice with items for a locked client, computes
// its totals, applies available credit and announces it. A zero-total
// invoice is marked paid at once. status is InvoiceUnpaid or InvoiceDraft.
func (c *Core) newInvoice(ctx context.Context, tx db.Tx, a Actor, cl store.Client, items []store.InvoiceItem,
	due date.Date, gateway, status string, notify bool) (store.Invoice, error) {
	tc, err := c.taxFor(ctx, tx, cl)
	if err != nil {
		return store.Invoice{}, err
	}
	inv := store.Invoice{ClientID: cl.ID, Status: status, Currency: cl.Currency, IssuedOn: c.Today(), DueOn: due,
		Gateway: gateway, Tax1Name: tc.Name1, Tax2Name: tc.Name2, Tax1Rate: int32(tc.Rate1), Tax2Rate: int32(tc.Rate2),
		TaxCompound: tc.Compound, TaxInclusive: tc.Inclusive}
	if due.Before(inv.IssuedOn) {
		inv.DueOn = inv.IssuedOn
	}
	if status != InvoiceDraft {
		n, err := c.invoiceNumber(ctx, tx)
		if err != nil {
			return inv, err
		}
		inv.Number = &n
	}
	if inv, err = store.CreateInvoice(ctx, tx, inv); err != nil {
		return inv, err
	}
	if err := store.AddInvoiceItems(ctx, tx, inv.ID, items); err != nil {
		return inv, err
	}
	if inv, err = c.recompute(ctx, tx, inv); err != nil {
		return inv, err
	}
	if err := c.audit(ctx, tx, a, cl.ID, "Created invoice %s for %s", inv.Ref(), c.format(ctx, tx, inv.Currency, inv.Total)); err != nil {
		return inv, err
	}
	if status == InvoiceDraft {
		return inv, nil
	}
	return c.settleNewInvoice(ctx, tx, a, cl, inv, notify)
}

// settleNewInvoice pays a fresh invoice from credit where possible and
// sends the "invoice created" mail.
func (c *Core) settleNewInvoice(ctx context.Context, tx db.Tx, a Actor, cl store.Client, inv store.Invoice, notify bool) (store.Invoice, error) {
	var err error
	if inv.Balance() == 0 {
		return c.markPaid(ctx, tx, a, inv)
	}
	if c.Settings().AutoApplyCredit && cl.Credit > 0 {
		amt := money.Min(cl.Credit, inv.Balance())
		if inv, err = c.applyCredit(ctx, tx, a, inv, amt); err != nil || inv.Status == InvoicePaid {
			return inv, err
		}
	}
	if notify {
		err = c.email(ctx, tx, EmailArgs{Template: "invoice_created", ClientID: cl.ID, Refs: refs("invoice", inv.ID)})
	}
	return inv, err
}

func (c *Core) invoiceNumber(ctx context.Context, q db.Q) (string, error) {
	n, err := store.NextInvoiceNumber(ctx, q)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s%d", c.Settings().InvoicePrefix, n), nil
}

// recompute recalculates an invoice's totals from its items and stored tax
// configuration.
func (c *Core) recompute(ctx context.Context, q db.Q, inv store.Invoice) (store.Invoice, error) {
	items, err := store.InvoiceItems(ctx, q, inv.ID)
	if err != nil {
		return inv, err
	}
	lines := make([]billing.Line, len(items))
	for i, it := range items {
		lines[i] = billing.Line{Amount: it.Amount, Taxable: it.Taxable}
	}
	tc := billing.TaxConfig{Rate1: int64(inv.Tax1Rate), Rate2: int64(inv.Tax2Rate), Compound: inv.TaxCompound, Inclusive: inv.TaxInclusive}
	t := tc.Compute(lines)
	if t.Total < 0 {
		return inv, Userf("invoice total cannot be negative")
	}
	inv.Subtotal, inv.Tax1, inv.Tax2, inv.Total = t.Subtotal, t.Tax1, t.Tax2, t.Total
	return inv, store.UpdateInvoice(ctx, q, inv)
}

// PaymentInput describes money received for an invoice.
type PaymentInput struct {
	InvoiceID   int64        `json:"-"`
	Gateway     string       `json:"gateway"`
	Ref         string       `json:"ref"` // unique per gateway; replays are ignored
	Amount      money.Amount `json:"amount"`
	Fee         money.Amount `json:"fee"`
	Currency    string       `json:"currency"` // must match the invoice
	Description string       `json:"description"`
}

// ApplyPayment records a payment and applies it to its invoice. Money is
// never lost: whatever exceeds the balance, or arrives for an invoice that
// is no longer payable, becomes account credit. It reports false when the
// payment was already recorded (a replayed notification).
func (c *Core) ApplyPayment(ctx context.Context, a Actor, p PaymentInput) (bool, error) {
	if p.Amount <= 0 {
		return false, Userf("payment amount must be positive")
	}
	if p.Ref == "" || p.Gateway == "" {
		return false, Userf("payment needs a gateway and reference")
	}
	applied := false
	err := c.tx(ctx, func(tx db.Tx) error {
		inv0, err := store.GetInvoice(ctx, tx, p.InvoiceID)
		if err != nil {
			return err
		}
		// Lock order: client, then invoice. Every money path follows it.
		cl, err := store.LockClient(ctx, tx, inv0.ClientID)
		if err != nil {
			return err
		}
		inv, err := store.LockInvoice(ctx, tx, p.InvoiceID)
		if err != nil {
			return err
		}
		if p.Currency != "" && p.Currency != inv.Currency {
			return fmt.Errorf("core: payment in %s for invoice in %s", p.Currency, inv.Currency)
		}
		_, ok, err := store.InsertTransaction(ctx, tx, store.Transaction{ClientID: cl.ID, InvoiceID: &inv.ID,
			Gateway: p.Gateway, GatewayRef: p.Ref, Currency: inv.Currency, AmountIn: p.Amount, Fees: p.Fee,
			Description: p.Description})
		if err != nil || !ok {
			return err
		}
		applied = true
		if err := c.audit(ctx, tx, a, cl.ID, "Received %s via %s (ref %s) for invoice %s",
			c.format(ctx, tx, inv.Currency, p.Amount), p.Gateway, p.Ref, inv.Ref()); err != nil {
			return err
		}
		toCredit := p.Amount
		if inv.Status == InvoiceUnpaid {
			use := money.Min(p.Amount, inv.Balance())
			inv.Paid += use
			toCredit -= use
			if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
				return err
			}
			if inv.Balance() == 0 {
				if _, err := c.markPaid(ctx, tx, a, inv); err != nil {
					return err
				}
			}
		}
		if toCredit > 0 {
			return store.AddCredit(ctx, tx, cl.ID, toCredit,
				fmt.Sprintf("Overpayment of invoice %s (%s %s)", inv.Ref(), p.Gateway, p.Ref), &inv.ID, nil)
		}
		return nil
	})
	return applied, err
}

// ApplyCredit pays (part of) an invoice from the client's credit balance.
func (c *Core) ApplyCredit(ctx context.Context, a Actor, invoiceID int64, amount money.Amount) error {
	return c.tx(ctx, func(tx db.Tx) error {
		inv0, err := store.GetInvoice(ctx, tx, invoiceID)
		if err != nil {
			return err
		}
		cl, err := store.LockClient(ctx, tx, inv0.ClientID)
		if err != nil {
			return err
		}
		inv, err := store.LockInvoice(ctx, tx, invoiceID)
		if err != nil {
			return err
		}
		if inv.Status != InvoiceUnpaid {
			return Userf("only unpaid invoices can be paid with credit")
		}
		if amount <= 0 || amount > cl.Credit || amount > inv.Balance() {
			return Userf("amount must be positive and at most the credit balance and the invoice balance")
		}
		_, err = c.applyCredit(ctx, tx, a, inv, amount)
		return err
	})
}

// applyCredit moves amount from the (locked) client's credit to the
// (locked) invoice.
func (c *Core) applyCredit(ctx context.Context, tx db.Tx, a Actor, inv store.Invoice, amount money.Amount) (store.Invoice, error) {
	if err := store.AddCredit(ctx, tx, inv.ClientID, -amount, "Credit applied to invoice "+inv.Ref(), &inv.ID, nil); err != nil {
		return inv, err
	}
	inv.Credit += amount
	if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
		return inv, err
	}
	if inv.Balance() == 0 {
		return c.markPaid(ctx, tx, a, inv)
	}
	return inv, nil
}

// markPaid closes an invoice and delivers what it paid for.
func (c *Core) markPaid(ctx context.Context, tx db.Tx, a Actor, inv store.Invoice) (store.Invoice, error) {
	inv.Status = InvoicePaid
	inv.PaidAt = ptr(c.Now())
	if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
		return inv, err
	}
	items, err := store.InvoiceItems(ctx, tx, inv.ID)
	if err != nil {
		return inv, err
	}
	services := map[int64]bool{}
	for _, it := range items {
		if it.RelID == nil {
			if it.Kind == ItemAddFunds {
				if err := store.AddCredit(ctx, tx, inv.ClientID, it.Amount, "Funds added by invoice "+inv.Ref(), &inv.ID, nil); err != nil {
					return inv, err
				}
			}
			continue
		}
		id := *it.RelID
		switch it.Kind {
		case ItemService:
			services[id] = true
			if err := c.affiliateCommission(ctx, tx, inv, id, it.Amount); err != nil {
				return inv, err
			}
		case ItemAddon:
			if err := c.settleAddon(ctx, tx, id); err != nil {
				return inv, err
			}
		case ItemDomainRegister, ItemDomainTransfer, ItemDomainRenew:
			if err := c.settleDomain(ctx, tx, id, it.Kind); err != nil {
				return inv, err
			}
		case ItemUpgrade:
			if err := c.applyUpgrade(ctx, tx, a, id, billing.Period{Start: it.PeriodStart, End: it.PeriodEnd}); err != nil {
				return inv, err
			}
		}
	}
	for id := range services {
		if err := c.settleService(ctx, tx, a, id); err != nil {
			return inv, err
		}
	}
	if err := c.orderPaid(ctx, tx, a, inv.ID); err != nil {
		return inv, err
	}
	if err := c.audit(ctx, tx, a, inv.ClientID, "Invoice %s paid", inv.Ref()); err != nil {
		return inv, err
	}
	return inv, c.email(ctx, tx, EmailArgs{Template: "invoice_paid", ClientID: inv.ClientID, Refs: refs("invoice", inv.ID)})
}

// paidThrough advances a due date across consecutive paid periods. Paying
// invoices out of order is therefore harmless: a later period paid first
// is counted as soon as the gap before it is paid.
func paidThrough(ctx context.Context, q db.Q, kinds []string, relID int64, due date.Date) (date.Date, error) {
	for {
		end, err := scalarDate(ctx, q, `SELECT max(it.period_end) FROM invoice_items it JOIN invoices i ON i.id=it.invoice_id
			WHERE i.status='paid' AND it.kind = ANY($1) AND it.rel_id=$2 AND it.period_start=$3`, kinds, relID, due)
		if err != nil {
			return due, err
		}
		if end.IsZero() || !end.After(due) {
			return due, nil
		}
		due = end
	}
}

func scalarDate(ctx context.Context, q db.Q, sql string, args ...any) (date.Date, error) {
	var d date.Date
	err := q.QueryRow(ctx, sql, args...).Scan(&d)
	return d, err
}

// settleService brings a service's due date up to date after a payment and
// starts whatever the payment unlocks: first-time provisioning or lifting
// an overdue suspension.
func (c *Core) settleService(ctx context.Context, tx db.Tx, a Actor, id int64) error {
	svc, err := store.LockService(ctx, tx, id)
	if err != nil {
		return err
	}
	if !svc.NextDue.IsZero() {
		due, err := paidThrough(ctx, tx, []string{ItemService}, id, svc.NextDue)
		if err != nil {
			return err
		}
		if due != svc.NextDue {
			if svc.PromoID != nil && svc.RegisteredOn != svc.NextDue {
				svc.PromoRenewals++
			}
			svc.NextDue = due
			if svc.NextInvoice.Before(due) {
				svc.NextInvoice = due
			}
		}
	}
	if err := store.UpdateService(ctx, tx, svc); err != nil {
		return err
	}
	today := c.Today()
	switch svc.Status {
	case StatusPending:
		p, err := store.GetProduct(ctx, tx, svc.ProductID)
		if err != nil {
			return err
		}
		if p.AutoSetup == "payment" || p.AutoSetup == "order" && svc.ServerID == nil && svc.Username == "" {
			return c.enqueueProvision(ctx, tx, svc.ID, ActCreate, "")
		}
	case StatusSuspended:
		overdue := svc.NextDue.Before(today) && svc.Cycle.Recurring()
		if svc.SuspendReason == ReasonOverdue && !overdue && c.Settings().AutoUnsuspend {
			return c.enqueueProvision(ctx, tx, svc.ID, ActUnsuspend, "")
		}
	}
	return nil
}

func (c *Core) settleAddon(ctx context.Context, tx db.Tx, id int64) error {
	ad, err := store.GetServiceAddon(ctx, tx, id)
	if err != nil {
		return err
	}
	if !ad.NextDue.IsZero() {
		if ad.NextDue, err = paidThrough(ctx, tx, []string{ItemAddon}, id, ad.NextDue); err != nil {
			return err
		}
		if ad.NextInvoice.Before(ad.NextDue) {
			ad.NextInvoice = ad.NextDue
		}
	}
	if ad.Status == StatusPending {
		ad.Status = StatusActive
	}
	return store.UpdateServiceAddon(ctx, tx, ad)
}

// CreateInvoiceInput is a manual invoice.
type CreateInvoiceInput struct {
	ClientID int64               `json:"client_id"`
	DueOn    date.Date           `json:"due_on"`
	Items    []store.InvoiceItem `json:"items"` // Kind defaults to manual
	Notes    string              `json:"notes"`
	Draft    bool                `json:"draft"`
	Notify   bool                `json:"notify"`
}

// CreateInvoice raises a manual invoice.
func (c *Core) CreateInvoice(ctx context.Context, a Actor, in CreateInvoiceInput) (store.Invoice, error) {
	var inv store.Invoice
	if len(in.Items) == 0 {
		return inv, Userf("an invoice needs at least one line")
	}
	for i := range in.Items {
		if in.Items[i].Kind == "" {
			in.Items[i].Kind = ItemManual
		}
		if in.Items[i].Description == "" {
			return inv, Userf("every line needs a description")
		}
	}
	if in.DueOn.IsZero() {
		in.DueOn = c.Today()
	}
	status := InvoiceUnpaid
	if in.Draft {
		status = InvoiceDraft
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, in.ClientID)
		if err != nil {
			return err
		}
		inv, err = c.newInvoice(ctx, tx, a, cl, in.Items, in.DueOn, "", status, in.Notify)
		if err != nil {
			return err
		}
		if in.Notes != "" {
			inv.Notes = in.Notes
			return store.UpdateInvoice(ctx, tx, inv)
		}
		return nil
	})
	return inv, err
}

// PublishInvoice turns a draft into an unpaid invoice with a number.
func (c *Core) PublishInvoice(ctx context.Context, a Actor, id int64, notify bool) error {
	return c.tx(ctx, func(tx db.Tx) error {
		inv0, err := store.GetInvoice(ctx, tx, id)
		if err != nil {
			return err
		}
		cl, err := store.LockClient(ctx, tx, inv0.ClientID)
		if err != nil {
			return err
		}
		inv, err := store.LockInvoice(ctx, tx, id)
		if err != nil {
			return err
		}
		if inv.Status != InvoiceDraft {
			return Userf("only drafts can be published")
		}
		n, err := c.invoiceNumber(ctx, tx)
		if err != nil {
			return err
		}
		if err := store.SetInvoiceNumber(ctx, tx, id, n); err != nil {
			return err
		}
		inv.Number, inv.Status, inv.IssuedOn = &n, InvoiceUnpaid, c.Today()
		if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
			return err
		}
		_, err = c.settleNewInvoice(ctx, tx, a, cl, inv, notify)
		return err
	})
}

// EditInvoiceInput changes an unpaid or draft invoice.
type EditInvoiceInput struct {
	ID     int64               `json:"-"`
	DueOn  date.Date           `json:"due_on"`
	Notes  string              `json:"notes"`
	Update []store.InvoiceItem `json:"update"` // existing items to change (by ID)
	Add    []store.InvoiceItem `json:"add"`
	Delete []int64             `json:"delete"`
}

// EditInvoice edits a draft or unpaid invoice and recomputes it.
func (c *Core) EditInvoice(ctx context.Context, a Actor, in EditInvoiceInput) error {
	return c.tx(ctx, func(tx db.Tx) error {
		inv0, err := store.GetInvoice(ctx, tx, in.ID)
		if err != nil {
			return err
		}
		cl, err := store.LockClient(ctx, tx, inv0.ClientID)
		if err != nil {
			return err
		}
		inv, err := store.LockInvoice(ctx, tx, in.ID)
		if err != nil {
			return err
		}
		if inv.Status != InvoiceUnpaid && inv.Status != InvoiceDraft {
			return Userf("only draft and unpaid invoices can be edited")
		}
		for _, id := range in.Delete {
			if err := store.DeleteInvoiceItem(ctx, tx, inv.ID, id); err != nil {
				return err
			}
		}
		for _, it := range in.Update {
			it.InvoiceID = inv.ID
			if err := store.UpdateInvoiceItem(ctx, tx, it); err != nil {
				return err
			}
		}
		for i := range in.Add {
			if in.Add[i].Kind == "" {
				in.Add[i].Kind = ItemManual
			}
			in.Add[i].Sort = 1000
		}
		if err := store.AddInvoiceItems(ctx, tx, inv.ID, in.Add); err != nil {
			return err
		}
		if !in.DueOn.IsZero() {
			inv.DueOn = in.DueOn
		}
		inv.Notes = in.Notes
		if inv, err = c.recompute(ctx, tx, inv); err != nil {
			return err
		}
		if err := c.rebalance(ctx, tx, a, inv); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cl.ID, "Edited invoice %s", inv.Ref())
	})
}

// rebalance settles an unpaid invoice whose total has changed. Anything
// paid beyond the new total goes back to the client's credit.
func (c *Core) rebalance(ctx context.Context, tx db.Tx, a Actor, inv store.Invoice) error {
	if inv.Status != InvoiceUnpaid || inv.Balance() > 0 {
		return nil
	}
	if over := inv.Credit + inv.Paid - inv.Total; over > 0 {
		credit := money.Min(over, inv.Credit)
		inv.Credit -= credit
		inv.Paid -= over - credit
		if err := store.AddCredit(ctx, tx, inv.ClientID, over, "Returned from reduced invoice "+inv.Ref(), &inv.ID, nil); err != nil {
			return err
		}
	}
	_, err := c.markPaid(ctx, tx, a, inv)
	return err
}

// unbill takes lines off the unpaid invoices they are on. An invoice with
// nothing else on it is cancelled whole, which keeps it readable; any
// other shrinks. The client must be locked.
func (c *Core) unbill(ctx context.Context, tx db.Tx, a Actor, lines []store.InvoiceItem) error {
	byInvoice := map[int64][]int64{}
	for _, it := range lines {
		byInvoice[it.InvoiceID] = append(byInvoice[it.InvoiceID], it.ID)
	}
	for _, id := range slices.Sorted(maps.Keys(byInvoice)) {
		inv, err := store.LockInvoice(ctx, tx, id)
		if err != nil {
			return err
		}
		items, err := store.InvoiceItems(ctx, tx, id)
		if err != nil {
			return err
		}
		// A fee for paying late falls with the debt it was raised on.
		rest := slices.ContainsFunc(items, func(it store.InvoiceItem) bool {
			return it.Kind != ItemLateFee && !slices.Contains(byInvoice[id], it.ID)
		})
		if !rest {
			if err := c.cancelInvoice(ctx, tx, a, inv); err != nil {
				return err
			}
			continue
		}
		for _, item := range byInvoice[id] {
			if err := store.DeleteInvoiceItem(ctx, tx, id, item); err != nil {
				return err
			}
		}
		if inv, err = c.recompute(ctx, tx, inv); err != nil {
			return err
		}
		if err := c.audit(ctx, tx, a, inv.ClientID, "Removed %d lines from invoice %s", len(byInvoice[id]), inv.Ref()); err != nil {
			return err
		}
		if err := c.rebalance(ctx, tx, a, inv); err != nil {
			return err
		}
	}
	return nil
}

// CancelInvoice cancels an unpaid invoice. Credit and partial payments
// already applied are returned to the client's credit balance.
func (c *Core) CancelInvoice(ctx context.Context, a Actor, id int64) error {
	return c.tx(ctx, func(tx db.Tx) error {
		inv0, err := store.GetInvoice(ctx, tx, id)
		if err != nil {
			return err
		}
		if _, err := store.LockClient(ctx, tx, inv0.ClientID); err != nil {
			return err
		}
		inv, err := store.LockInvoice(ctx, tx, id)
		if err != nil {
			return err
		}
		return c.cancelInvoice(ctx, tx, a, inv)
	})
}

func (c *Core) cancelInvoice(ctx context.Context, tx db.Tx, a Actor, inv store.Invoice) error {
	if inv.Status != InvoiceUnpaid && inv.Status != InvoiceDraft {
		return Userf("only draft and unpaid invoices can be cancelled")
	}
	back := inv.Credit + inv.Paid
	if err := store.AddCredit(ctx, tx, inv.ClientID, back, "Returned from cancelled invoice "+inv.Ref(), &inv.ID, nil); err != nil {
		return err
	}
	inv.Credit, inv.Paid, inv.Status = 0, 0, InvoiceCancelled
	if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
		return err
	}
	return c.audit(ctx, tx, a, inv.ClientID, "Cancelled invoice %s", inv.Ref())
}

// AddFunds raises an invoice that tops up the client's credit when paid.
func (c *Core) AddFunds(ctx context.Context, a Actor, clientID int64, amount money.Amount) (store.Invoice, error) {
	if amount <= 0 {
		return store.Invoice{}, Userf("amount must be positive")
	}
	return c.CreateInvoice(ctx, a, CreateInvoiceInput{ClientID: clientID, Notify: false,
		Items: []store.InvoiceItem{{Kind: ItemAddFunds, Description: "Add funds to account", Amount: amount}}})
}

// AdjustCredit adds (or, if negative, removes) account credit by hand.
func (c *Core) AdjustCredit(ctx context.Context, a Actor, clientID int64, amount money.Amount, desc string) error {
	if desc == "" {
		return Userf("a description is required")
	}
	return c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, clientID)
		if err != nil {
			return err
		}
		if cl.Credit+amount < 0 {
			return Userf("credit balance cannot go below zero")
		}
		var admin *int64
		if a.Kind == "admin" {
			admin = &a.ID
		}
		if err := store.AddCredit(ctx, tx, clientID, amount, desc, nil, admin); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, clientID, "Adjusted credit by %s: %s", c.format(ctx, tx, cl.Currency, amount), desc)
	})
}

// RefundInput describes a refund of a received payment.
type RefundInput struct {
	TransactionID int64        `json:"-"`
	Amount        money.Amount `json:"amount"`
	// ToCredit refunds into the client's account credit instead of
	// returning money through the gateway.
	ToCredit bool `json:"to_credit"`
	// Ref, for refunds made outside the system (e.g. a bank transfer back),
	// records the external reference; the gateway is not called.
	Ref string `json:"ref"`
}

// Refund returns (part of) a payment. When the gateway supports it and
// neither ToCredit nor Ref is set, money goes back through the gateway
// first; only a confirmed refund is recorded.
func (c *Core) Refund(ctx context.Context, a Actor, in RefundInput) error {
	t, err := store.GetTransaction(ctx, c.DB, in.TransactionID)
	if err != nil {
		return err
	}
	if t.AmountIn <= 0 {
		return Userf("only payments can be refunded")
	}
	done, err := store.RefundedAmount(ctx, c.DB, t.ID)
	if err != nil {
		return err
	}
	if in.Amount <= 0 || in.Amount > t.AmountIn-done {
		return Userf("refund must be positive and at most %s", c.format(ctx, c.DB, t.Currency, t.AmountIn-done))
	}
	gw, ref := t.Gateway, in.Ref
	switch {
	case in.ToCredit:
		gw, ref = "credit", fmt.Sprintf("refund-%d-%d", t.ID, c.Now().UnixNano())
	case ref == "":
		ev, err := c.gatewayRefund(ctx, t, in.Amount)
		if err != nil {
			return err
		}
		ref = ev
	}
	return c.recordRefund(ctx, a, t, in.Amount, gw, ref, in.ToCredit)
}

// recordRefund books a refund of t. It is idempotent on (gateway, ref) so a
// refund we initiated and its later webhook are counted once.
func (c *Core) recordRefund(ctx context.Context, a Actor, t store.Transaction, amount money.Amount, gw, ref string, toCredit bool) error {
	return c.tx(ctx, func(tx db.Tx) error {
		if _, err := store.LockClient(ctx, tx, t.ClientID); err != nil {
			return err
		}
		done, err := store.RefundedAmount(ctx, tx, t.ID)
		if err != nil {
			return err
		}
		if amount > t.AmountIn-done {
			return Userf("refund exceeds the refundable amount")
		}
		_, ok, err := store.InsertTransaction(ctx, tx, store.Transaction{ClientID: t.ClientID, InvoiceID: t.InvoiceID,
			Gateway: gw, GatewayRef: ref, Currency: t.Currency, AmountOut: amount, RefundOf: &t.ID,
			Description: fmt.Sprintf("Refund of %s %s", t.Gateway, t.GatewayRef)})
		if err != nil || !ok {
			return err
		}
		if toCredit {
			if err := store.AddCredit(ctx, tx, t.ClientID, amount, "Refund to credit of "+t.GatewayRef, t.InvoiceID, nil); err != nil {
				return err
			}
		}
		if t.InvoiceID != nil {
			inv, err := store.LockInvoice(ctx, tx, *t.InvoiceID)
			if err != nil {
				return err
			}
			inv.Paid = money.Max(0, inv.Paid-amount)
			if inv.Status == InvoicePaid && inv.Paid == 0 && inv.Credit == 0 {
				inv.Status = InvoiceRefunded
			}
			if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, t.ClientID, "Refunded %s of transaction %s", c.format(ctx, tx, t.Currency, amount), t.GatewayRef)
	})
}

// AddLateFee adds the configured late fee to an overdue invoice.
func (c *Core) addLateFee(ctx context.Context, tx db.Tx, inv store.Invoice) error {
	s := c.Settings()
	fee := money.Amount(s.LateFee)
	if s.LateFeePercent {
		fee = inv.Total.MulDiv(s.LateFee, billing.RateScale)
	}
	inv.LateFeeAdded = true
	if fee > 0 {
		if err := store.AddInvoiceItems(ctx, tx, inv.ID, []store.InvoiceItem{{Kind: ItemLateFee,
			Description: "Late payment fee", Amount: fee, Taxable: s.TaxLateFees, Sort: 1000}}); err != nil {
			return err
		}
	}
	if err := store.UpdateInvoice(ctx, tx, inv); err != nil {
		return err
	}
	_, err := c.recompute(ctx, tx, inv)
	return err
}

// format renders an amount in a currency, falling back to the code.
// It reads through q so that callers inside a transaction never borrow a
// second pool connection (which can starve the pool under load).
func (c *Core) format(ctx context.Context, q db.Q, code string, a money.Amount) string {
	cs, err := store.ListCurrencies(ctx, q)
	if err != nil {
		c.Log.Error("list currencies", "err", err)
	}
	for _, cur := range cs {
		if cur.Code == code {
			return cur.Format(a)
		}
	}
	return a.String() + " " + code
}

// currencies returns all currencies; small, so read each time.
func (c *Core) currencies(ctx context.Context) []store.Currency {
	cs, err := store.ListCurrencies(ctx, c.DB)
	if err != nil {
		c.Log.Error("list currencies", "err", err)
	}
	return cs
}

// Currency returns a currency by code.
func (c *Core) Currency(ctx context.Context, code string) (store.Currency, error) {
	cs := c.currencies(ctx)
	i := slices.IndexFunc(cs, func(x store.Currency) bool { return x.Code == code })
	if i < 0 {
		return store.Currency{}, fmt.Errorf("core: unknown currency %s", code)
	}
	return cs[i], nil
}
