package core

import (
	"context"
	"errors"
	"fmt"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// JoinAffiliates enrols a client in the affiliate programme.
func (c *Core) JoinAffiliates(ctx context.Context, a Actor, clientID int64) (store.Affiliate, error) {
	s := c.Settings()
	if !s.AffiliatesEnabled {
		return store.Affiliate{}, Userf("the affiliate programme is closed")
	}
	if af, err := store.GetAffiliateByClient(ctx, c.DB, clientID); !errors.Is(err, store.ErrNotFound) {
		return af, err
	}
	kind := "fixed"
	if s.AffiliatePercent {
		kind = "percent"
	}
	af, err := store.CreateAffiliate(ctx, c.DB, store.Affiliate{ClientID: clientID,
		Code: auth.RandomString(10, "abcdefghijkmnpqrstuvwxyz23456789"), CommissionKind: kind, Commission: s.AffiliateCommission})
	if err == nil {
		c.Audit(ctx, a, clientID, "Joined the affiliate programme")
	}
	return af, err
}

// affiliateCommission credits a referral's affiliate for a paid service
// line. The first payment always earns; renewals earn if the affiliate's
// commission is recurring.
func (c *Core) affiliateCommission(ctx context.Context, tx db.Tx, inv store.Invoice, serviceID int64, amount money.Amount) error {
	if !c.Settings().AffiliatesEnabled || amount <= 0 {
		return nil
	}
	ref, err := store.ReferralForService(ctx, tx, serviceID)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	af, err := store.GetAffiliate(ctx, tx, ref.AffiliateID)
	if err != nil {
		return err
	}
	if ref.PaidBefore && !af.Recurring {
		return nil
	}
	comm := money.Amount(af.Commission)
	if af.CommissionKind == "percent" {
		comm = amount.MulDiv(af.Commission, billing.RateScale)
	}
	if comm <= 0 {
		return nil
	}
	matures := c.Today().AddDays(c.Settings().AffiliateMaturityDays)
	return store.AddCommission(ctx, tx, af.ID, ref.ID, inv.ID, comm, matures)
}

// AffiliatePayout moves an affiliate's balance into their account credit.
func (c *Core) AffiliatePayout(ctx context.Context, a Actor, affiliateID int64) error {
	return c.tx(ctx, func(tx db.Tx) error {
		af, err := store.GetAffiliate(ctx, tx, affiliateID)
		if err != nil {
			return err
		}
		cl, err := store.LockClient(ctx, tx, af.ClientID)
		if err != nil {
			return err
		}
		if af.Balance <= 0 || af.Balance < c.Settings().AffiliatePayoutMin && a.Kind != "admin" {
			return Userf("the balance has not reached the payout minimum of %s", c.format(ctx, tx, cl.Currency, c.Settings().AffiliatePayoutMin))
		}
		if err := store.Payout(ctx, tx, af.ID, af.Balance, "credit"); err != nil {
			return err
		}
		if err := store.AddCredit(ctx, tx, cl.ID, af.Balance, "Affiliate commission payout", nil, nil); err != nil {
			return err
		}
		if err := c.email(ctx, tx, EmailArgs{Template: "affiliate_payout", ClientID: cl.ID,
			Vars: map[string]string{"amount": c.format(ctx, tx, cl.Currency, af.Balance)}}); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cl.ID, "Paid out %s of affiliate commission", fmt.Sprint(af.Balance))
	})
}
