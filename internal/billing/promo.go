package billing

import (
	"slices"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

// PromoKind selects how a promotion changes a price.
type PromoKind string

const (
	PromoPercent   PromoKind = "percent"  // Value is a rate in 1/RateScale
	PromoFixed     PromoKind = "fixed"    // Value is an amount off
	PromoOverride  PromoKind = "override" // Value replaces the price
	PromoFreeSetup PromoKind = "freesetup"
)

// Promo is the subset of a promotion that affects arithmetic and eligibility.
type Promo struct {
	Kind       PromoKind
	Value      int64
	Recurring  bool // discount repeats on renewals
	RecurFor   int  // number of renewals discounted; 0 = forever
	Products   []int64
	Cycles     []Cycle
	Start, End date.Date
	MaxUses    int
	Uses       int
}

// Discount returns the amount to subtract from price and setup fee.
func (p Promo) Discount(price, setup money.Amount) (offPrice, offSetup money.Amount) {
	switch p.Kind {
	case PromoPercent:
		offPrice = price.MulDiv(p.Value, RateScale)
		offSetup = setup.MulDiv(p.Value, RateScale)
	case PromoFixed:
		offPrice = money.Min(price, money.Amount(p.Value))
	case PromoOverride:
		offPrice = money.Max(0, price-money.Amount(p.Value))
	case PromoFreeSetup:
		offSetup = setup
	}
	return money.Max(0, money.Min(offPrice, price)), money.Max(0, money.Min(offSetup, setup))
}

// Applies reports whether p can be used on productID/cycle on day today.
func (p Promo) Applies(productID int64, cycle Cycle, today date.Date) bool {
	if !p.Start.IsZero() && today.Before(p.Start) {
		return false
	}
	if !p.End.IsZero() && today.After(p.End) {
		return false
	}
	if p.MaxUses > 0 && p.Uses >= p.MaxUses {
		return false
	}
	return p.Covers(productID, cycle)
}

// Covers reports whether p is meant for productID billed every cycle.
func (p Promo) Covers(productID int64, cycle Cycle) bool {
	return (len(p.Products) == 0 || slices.Contains(p.Products, productID)) &&
		(len(p.Cycles) == 0 || slices.Contains(p.Cycles, cycle))
}

// AppliesToRenewal reports whether the discount still applies on the nth
// renewal (1 = first renewal after the initial order).
func (p Promo) AppliesToRenewal(n int) bool {
	return p.Recurring && (p.RecurFor == 0 || n <= p.RecurFor)
}
