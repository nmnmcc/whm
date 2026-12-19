package billing

import "github.com/nmnmcc/whm/internal/money"

// RateScale is the denominator of tax rates: a rate of 20000 is 20.000%.
// Three decimal places cover every jurisdiction we know of (e.g. 7.125%).
const RateScale = 100000

// TaxConfig describes how up to two levels of tax apply to taxable lines.
type TaxConfig struct {
	Rate1, Rate2 int64 // in units of 1/RateScale
	Name1, Name2 string
	// Compound applies Rate2 to (net + tax1) instead of net.
	Compound bool
	// Inclusive means taxable amounts already include tax and the tax is
	// carved out of them; otherwise tax is added on top.
	Inclusive bool
}

// Line is one priced row of an invoice.
type Line struct {
	Amount  money.Amount
	Taxable bool
}

// Totals is the summary of an invoice.
type Totals struct {
	Subtotal money.Amount `json:"subtotal"` // sum of lines, excluding any tax added on top
	Tax1     money.Amount `json:"tax1"`
	Tax2     money.Amount `json:"tax2"`
	Total    money.Amount `json:"total"` // what the customer owes before credit
}

// Tax is the sum of both tax levels.
func (t Totals) Tax() money.Amount { return t.Tax1 + t.Tax2 }

// Compute sums lines and applies tax once, on the taxable subtotal. Taxing the
// subtotal rather than each line means the tax on an invoice never depends on
// how its lines happen to be split, and rounding happens exactly once per
// level.
func (tc TaxConfig) Compute(lines []Line) Totals {
	var sub, taxable money.Amount
	for _, l := range lines {
		sub += l.Amount
		if l.Taxable {
			taxable += l.Amount
		}
	}
	t := Totals{Subtotal: sub}
	if taxable <= 0 || tc.Rate1 == 0 && tc.Rate2 == 0 {
		t.Total = sub
		return t
	}
	if !tc.Inclusive {
		t.Tax1 = taxable.MulDiv(tc.Rate1, RateScale)
		base := taxable
		if tc.Compound {
			base += t.Tax1
		}
		t.Tax2 = base.MulDiv(tc.Rate2, RateScale)
		t.Total = sub + t.Tax1 + t.Tax2
		return t
	}
	// Inclusive: gross = net * factor, where factor is (1+r1)(1+r2) when
	// compounding and 1+r1+r2 otherwise. Round net once, then split the tax
	// (gross - net) between the levels in proportion to their contribution
	// with an exact allocation, so net + tax1 + tax2 == gross always holds and
	// neither tax can be pushed negative by rounding.
	r1, r2 := tc.Rate1, tc.Rate2
	var net money.Amount
	w := []int64{r1, r2}
	if tc.Compound {
		// net = gross * S^2 / ((S+r1)(S+r2)); two steps keep this in int64
		// and lose at most a unit, which the allocation absorbs.
		net = taxable.MulDiv(RateScale, RateScale+r1).MulDiv(RateScale, RateScale+r2)
		w = []int64{r1 * RateScale, r2 * (RateScale + r1)}
	} else {
		net = taxable.MulDiv(RateScale, RateScale+r1+r2)
	}
	parts := (taxable - net).Allocate(w)
	t.Tax1, t.Tax2 = parts[0], parts[1]
	t.Subtotal = sub - t.Tax1 - t.Tax2
	t.Total = sub
	return t
}
