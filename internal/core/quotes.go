package core

import (
	"context"
	"fmt"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// Quote stages.
const (
	QuoteDraft     = "draft"
	QuoteDelivered = "delivered"
	QuoteAccepted  = "accepted"
	QuoteLost      = "lost"
)

// QuoteInput creates or edits a quote.
type QuoteInput struct {
	ID         int64             `json:"-"`
	ClientID   int64             `json:"client_id"`
	Subject    string            `json:"subject"`
	ValidUntil date.Date         `json:"valid_until"`
	Notes      string            `json:"notes"`
	Items      []store.QuoteItem `json:"items"`
}

// QuoteItemTotal is the price of a quote line after its discount.
func QuoteItemTotal(it store.QuoteItem) money.Amount {
	gross := it.UnitPrice * money.Amount(it.Quantity)
	return gross - gross.MulDiv(int64(it.Discount), billing.RateScale)
}

// SaveQuote creates or edits a quote that has not been accepted yet.
func (c *Core) SaveQuote(ctx context.Context, a Actor, in QuoteInput) (store.Quote, error) {
	var out store.Quote
	in.Subject = cleanLine(in.Subject)
	if in.Subject == "" || len(in.Items) == 0 {
		return out, Userf("a quote needs a subject and at least one line")
	}
	for _, it := range in.Items {
		if it.Description == "" || it.Quantity <= 0 || it.Discount < 0 || it.Discount > billing.RateScale {
			return out, Userf("every line needs a description, a quantity and a discount of 0-100%%")
		}
	}
	if in.ValidUntil.IsZero() {
		in.ValidUntil = c.Today().AddDays(30)
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.GetClient(ctx, tx, in.ClientID)
		if err != nil {
			return err
		}
		q := store.Quote{ClientID: cl.ID, Currency: cl.Currency, Stage: QuoteDraft}
		if in.ID != 0 {
			if q, err = store.LockQuote(ctx, tx, in.ID); err != nil {
				return err
			}
			if q.Stage == QuoteAccepted {
				return Userf("an accepted quote cannot change")
			}
		}
		q.Subject, q.ValidUntil, q.Notes = in.Subject, in.ValidUntil, in.Notes
		if out, err = store.SaveQuote(ctx, tx, q); err != nil {
			return err
		}
		if err := store.SetQuoteItems(ctx, tx, out.ID, in.Items); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cl.ID, "Saved quote %d", out.ID)
	})
	return out, err
}

// SendQuote delivers a quote to its client.
func (c *Core) SendQuote(ctx context.Context, a Actor, id int64) error {
	return c.tx(ctx, func(tx db.Tx) error {
		q, err := store.LockQuote(ctx, tx, id)
		if err != nil {
			return err
		}
		if q.Stage == QuoteAccepted {
			return Userf("the quote is already accepted")
		}
		q.Stage = QuoteDelivered
		if _, err := store.SaveQuote(ctx, tx, q); err != nil {
			return err
		}
		if err := c.email(ctx, tx, EmailArgs{Template: "quote_sent", ClientID: q.ClientID, Refs: refs("quote", q.ID)}); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, q.ClientID, "Sent quote %d", q.ID)
	})
}

// AcceptQuote turns a delivered quote into an invoice, once.
func (c *Core) AcceptQuote(ctx context.Context, a Actor, id int64) (store.Invoice, error) {
	var inv store.Invoice
	err := c.tx(ctx, func(tx db.Tx) error {
		q, err := store.GetQuote(ctx, tx, id)
		if err != nil {
			return err
		}
		cl, err := store.LockClient(ctx, tx, q.ClientID)
		if err != nil {
			return err
		}
		if q, err = store.LockQuote(ctx, tx, id); err != nil {
			return err
		}
		if q.Stage != QuoteDelivered && a.Kind != "admin" || q.Stage == QuoteAccepted {
			return Userf("this quote is not open for acceptance")
		}
		if q.ValidUntil.Before(c.Today()) && a.Kind != "admin" {
			return Userf("this quote expired on %s", q.ValidUntil)
		}
		if q.Currency != cl.Currency {
			return Userf("the quote is in %s but the account uses %s", q.Currency, cl.Currency)
		}
		lines, err := store.QuoteItems(ctx, tx, id)
		if err != nil {
			return err
		}
		items := make([]store.InvoiceItem, len(lines))
		for i, l := range lines {
			desc := l.Description
			if l.Quantity > 1 {
				desc = fmt.Sprintf("%d × %s", l.Quantity, desc)
			}
			items[i] = store.InvoiceItem{Kind: ItemManual, Description: desc, Amount: QuoteItemTotal(l), Taxable: l.Taxable}
		}
		if inv, err = c.newInvoice(ctx, tx, a, cl, items, c.Today(), "", InvoiceUnpaid, true); err != nil {
			return err
		}
		q.Stage, q.InvoiceID = QuoteAccepted, &inv.ID
		if _, err := store.SaveQuote(ctx, tx, q); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cl.ID, "Accepted quote %d", q.ID)
	})
	return inv, err
}

// DeclineQuote records that the client does not want a quote.
func (c *Core) DeclineQuote(ctx context.Context, a Actor, id int64) error {
	return c.tx(ctx, func(tx db.Tx) error {
		q, err := store.LockQuote(ctx, tx, id)
		if err != nil {
			return err
		}
		if q.Stage == QuoteAccepted {
			return Userf("the quote is already accepted")
		}
		q.Stage = QuoteLost
		if _, err := store.SaveQuote(ctx, tx, q); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, q.ClientID, "Declined quote %d", q.ID)
	})
}
