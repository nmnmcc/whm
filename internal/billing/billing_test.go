package billing

import (
	"testing"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

var d = date.MustParse

func TestCycleNext(t *testing.T) {
	cases := []struct {
		c      Cycle
		due    string
		anchor int
		want   string
	}{
		{Monthly, "2024-01-31", 31, "2024-02-29"},
		{Monthly, "2024-02-29", 31, "2024-03-31"},
		{Quarterly, "2024-11-30", 30, "2025-02-28"},
		{Annually, "2024-02-29", 29, "2025-02-28"},
		{Triennially, "2024-05-15", 15, "2027-05-15"},
		{OneTime, "2024-05-15", 15, ""},
	}
	for _, c := range cases {
		if got := c.c.Next(d(c.due), c.anchor).String(); got != c.want {
			t.Errorf("%s.Next(%s) = %q want %q", c.c, c.due, got, c.want)
		}
	}
	for _, c := range AllCycles {
		if p, err := ParseCycle(string(c)); err != nil || p != c {
			t.Errorf("ParseCycle(%s) failed", c)
		}
	}
	if _, err := ParseCycle("weekly"); err == nil {
		t.Error("weekly accepted")
	}
}

func TestTaxExclusive(t *testing.T) {
	tc := TaxConfig{Rate1: 20000} // 20%
	got := tc.Compute([]Line{{1000, true}, {500, false}, {999, true}})
	// taxable 19.99 * 20% = 3.998 -> 4.00
	want := Totals{Subtotal: 2499, Tax1: 400, Total: 2899}
	if got != want {
		t.Errorf("got %+v want %+v", got, want)
	}
}

func TestTaxCompound(t *testing.T) {
	// Quebec-style: 5% then 9.975% on (net + tax1).
	tc := TaxConfig{Rate1: 5000, Rate2: 9975, Compound: true}
	got := tc.Compute([]Line{{10000, true}})
	// tax1 = 5.00; tax2 = 105.00 * 9.975% = 10.47375 -> 10.47
	want := Totals{Subtotal: 10000, Tax1: 500, Tax2: 1047, Total: 11547}
	if got != want {
		t.Errorf("got %+v want %+v", got, want)
	}
	tc.Compound = false
	got = tc.Compute([]Line{{10000, true}})
	want = Totals{Subtotal: 10000, Tax1: 500, Tax2: 998, Total: 11498}
	if got != want {
		t.Errorf("non-compound got %+v want %+v", got, want)
	}
}

func TestTaxInclusiveConserves(t *testing.T) {
	for _, tc := range []TaxConfig{
		{Rate1: 20000, Inclusive: true},
		{Rate1: 19000, Rate2: 7000, Inclusive: true},
		{Rate1: 5000, Rate2: 9975, Inclusive: true, Compound: true},
	} {
		for gross := money.Amount(1); gross < 5000; gross += 37 {
			got := tc.Compute([]Line{{gross, true}, {100, false}})
			if got.Subtotal+got.Tax1+got.Tax2 != got.Total || got.Total != gross+100 {
				t.Fatalf("%+v gross %d: %+v does not add up", tc, gross, got)
			}
			if got.Tax1 < 0 || got.Tax2 < 0 {
				t.Fatalf("negative tax %+v", got)
			}
		}
	}
	got := TaxConfig{Rate1: 20000, Inclusive: true}.Compute([]Line{{1200, true}})
	if got.Subtotal != 1000 || got.Tax1 != 200 {
		t.Errorf("inclusive 12.00 @20%%: %+v", got)
	}
}

func TestProrate(t *testing.T) {
	p := Period{d("2024-01-01"), d("2024-01-31")} // 30 days
	if got := Prorate(3000, p, d("2024-01-16")); got != 1500 {
		t.Errorf("half: %d", got)
	}
	if got := Prorate(3000, p, d("2023-12-01")); got != 3000 {
		t.Errorf("before start: %d", got)
	}
	if got := Prorate(3000, p, d("2024-02-01")); got != 0 {
		t.Errorf("after end: %d", got)
	}
}

func TestRemaining(t *testing.T) {
	// Due on Feb 1 and bought by the month: January has 31 days.
	for _, c := range []struct {
		today string
		want  money.Amount
	}{
		{"2024-01-01", 3100},        // a whole month
		{"2024-01-21", 1100},        // 11 days
		{"2023-12-21", 1100 + 3100}, // the rest of December and January
		{"2024-02-01", 0},
		{"2024-03-01", 0},
	} {
		if got := Remaining(3100, Monthly, d("2024-02-01"), 1, d(c.today)); got != c.want {
			t.Errorf("on %s: %d, want %d", c.today, got, c.want)
		}
	}
	if got := Remaining(3100, OneTime, d("2024-02-01"), 1, d("2024-01-01")); got != 0 {
		t.Errorf("bought once: %d", got)
	}
}

func TestProrataFirstPeriod(t *testing.T) {
	// Order on Jan 21, bill on the 1st: 11 of 31 days of January's period.
	amt, per := ProrataFirstPeriod(3100, Monthly, d("2024-01-21"), 1, 5)
	if amt != 1100 || per.End != d("2024-02-01") {
		t.Errorf("got %d %v", amt, per)
	}
	// Only 3 days left: add the next full month.
	amt, per = ProrataFirstPeriod(3100, Monthly, d("2024-01-29"), 1, 5)
	if amt != 300+3100 || per.End != d("2024-03-01") {
		t.Errorf("got %d %v", amt, per)
	}
	// Ordering on the billing day itself bills a full cycle.
	amt, per = ProrataFirstPeriod(12000, Annually, d("2024-03-01"), 1, 5)
	if amt != 12000 || per.End != d("2025-03-01") {
		t.Errorf("got %d %v", amt, per)
	}
}

func TestPromo(t *testing.T) {
	pct := Promo{Kind: PromoPercent, Value: 25000}
	if p, s := pct.Discount(1000, 400); p != 250 || s != 100 {
		t.Errorf("percent %d %d", p, s)
	}
	fixed := Promo{Kind: PromoFixed, Value: 1500}
	if p, _ := fixed.Discount(1000, 0); p != 1000 {
		t.Errorf("fixed should cap at price: %d", p)
	}
	ov := Promo{Kind: PromoOverride, Value: 199}
	if p, _ := ov.Discount(1000, 0); p != 801 {
		t.Errorf("override %d", p)
	}
	if p, _ := ov.Discount(100, 0); p != 0 {
		t.Errorf("override above price must not charge more: %d", p)
	}
	lim := Promo{Products: []int64{1}, Cycles: []Cycle{Annually}, Start: d("2024-01-01"), End: d("2024-12-31"), MaxUses: 2, Uses: 1}
	if !lim.Applies(1, Annually, d("2024-06-01")) {
		t.Error("should apply")
	}
	for _, bad := range []bool{
		lim.Applies(2, Annually, d("2024-06-01")),
		lim.Applies(1, Monthly, d("2024-06-01")),
		lim.Applies(1, Annually, d("2025-01-01")),
		lim.Applies(1, Annually, d("2023-12-31")),
	} {
		if bad {
			t.Error("applied outside constraints")
		}
	}
	lim.Uses = 2
	if lim.Applies(1, Annually, d("2024-06-01")) {
		t.Error("max uses ignored")
	}
	r := Promo{Recurring: true, RecurFor: 2}
	if !r.AppliesToRenewal(2) || r.AppliesToRenewal(3) {
		t.Error("recur-for broken")
	}
}
