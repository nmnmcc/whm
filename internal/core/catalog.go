package core

import (
	"context"
	"errors"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

// Change runs a staff edit in a transaction and writes it to the audit log.
// Database constraints are the last word on what may be stored; the ones a
// person can run into are explained rather than reported as failures.
func (c *Core) Change(ctx context.Context, a Actor, edit func(q db.Q) error, format string, args ...any) error {
	err := c.tx(ctx, func(tx db.Tx) error {
		if err := edit(tx); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, 0, format, args...)
	})
	switch {
	case db.IsUniqueViolation(err, ""):
		return Userf("another record with this name or code already exists")
	case db.IsInUse(err):
		return Userf("this is still in use and cannot be deleted")
	case db.IsInvalid(err):
		return Userf("one of the values is not allowed")
	}
	return err
}

// SaveCurrency adds or edits a currency. Amounts are stored in minor units,
// so the number of decimals is fixed once any exist.
func SaveCurrency(ctx context.Context, q db.Q, cur store.Currency) error {
	all, err := store.ListCurrencies(ctx, q)
	if err != nil {
		return err
	}
	for _, old := range all {
		if old.Code != cur.Code {
			continue
		}
		if old.IsDefault && !cur.IsDefault {
			return Userf("to change the default currency, edit the currency that should become it")
		}
		if old.Decimals == cur.Decimals {
			continue
		}
		var used bool
		if err := q.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM clients WHERE currency=$1) OR EXISTS (SELECT 1 FROM product_prices WHERE currency=$1)
			OR EXISTS (SELECT 1 FROM tld_prices WHERE currency=$1)`, cur.Code).Scan(&used); err != nil {
			return err
		}
		if used {
			return Userf("the number of decimals cannot change while the currency is in use")
		}
	}
	return store.SaveCurrency(ctx, q, cur)
}

// SaveProduct adds or edits a product together with its prices.
func SaveProduct(ctx context.Context, q db.Q, p store.Product, prices []store.Price) (store.Product, error) {
	for _, pr := range prices {
		if pr.Cycle.Recurring() != (p.PayType == "recurring") {
			return p, Userf("recurring products need prices for recurring cycles, one-time products a one-time price")
		}
	}
	if p.PayType == "free" && len(prices) > 0 {
		return p, Userf("a free product has no prices")
	}
	p, err := store.SaveProduct(ctx, q, p)
	if err != nil {
		return p, err
	}
	return p, store.SetProductPrices(ctx, q, p.ID, prices)
}

// SaveEmailTemplate validates and stores a template. New ones are custom:
// they can be chosen as a product's welcome message, and deleted.
func SaveEmailTemplate(ctx context.Context, q db.Q, t store.EmailTemplate) error {
	if err := ValidateTemplate(t.Subject, t.Body); err != nil {
		return err
	}
	old, err := store.GetEmailTemplate(ctx, q, t.Name)
	switch {
	case errors.Is(err, store.ErrNotFound):
		t.Custom, t.Kind = true, "product"
	case err != nil:
		return err
	default:
		t.Custom, t.Kind = old.Custom, old.Kind
	}
	return store.SaveEmailTemplate(ctx, q, t)
}

// SaveAddon adds or edits an add-on together with its prices.
func SaveAddon(ctx context.Context, q db.Q, a store.Addon, prices []store.Price) (store.Addon, error) {
	a, err := store.SaveAddon(ctx, q, a)
	if err != nil {
		return a, err
	}
	return a, store.SetAddonPrices(ctx, q, a.ID, prices)
}

// SaveTLD adds or edits a domain extension together with its prices.
func SaveTLD(ctx context.Context, q db.Q, t store.TLD, prices []store.TLDPrice) error {
	if err := store.SaveTLD(ctx, q, t); err != nil {
		return err
	}
	return store.SetTLDPrices(ctx, q, t.TLD, prices)
}

// SavePromotion checks that a discount makes sense and stores it.
func SavePromotion(ctx context.Context, q db.Q, p store.Promotion) (store.Promotion, error) {
	p.Code = cleanLine(p.Code)
	if p.Code == "" {
		return p, Userf("a promotion needs a code")
	}
	switch p.Kind {
	case billing.PromoPercent:
		if p.Value <= 0 || p.Value > billing.RateScale {
			return p, Userf("a percentage must lie between 0 and 100")
		}
		p.Currency = nil
	case billing.PromoFixed, billing.PromoOverride:
		if p.Currency == nil || p.Value < 0 {
			return p, Userf("an amount of money needs a currency")
		}
	case billing.PromoFreeSetup:
		p.Value, p.Currency = 0, nil
	}
	if !p.StartDate.IsZero() && !p.EndDate.IsZero() && p.EndDate.Before(p.StartDate) {
		return p, Userf("the promotion would end before it starts")
	}
	return store.SavePromotion(ctx, q, p)
}

// SaveOption adds or edits a configurable option. Toggles and quantities
// have exactly one value, which carries the price; it is created with them.
func SaveOption(ctx context.Context, q db.Q, o store.Option) (store.Option, error) {
	if o.Kind == "quantity" && (o.MinQty < 0 || o.MaxQty < o.MinQty) {
		return o, Userf("the largest quantity must not be below the smallest")
	}
	fresh := o.ID == 0
	o, err := store.SaveOption(ctx, q, o)
	if err != nil || !fresh || o.Kind == "select" {
		return o, err
	}
	_, err = store.SaveOptionValue(ctx, q, store.OptionValue{OptionID: o.ID, Name: o.Name})
	return o, err
}
