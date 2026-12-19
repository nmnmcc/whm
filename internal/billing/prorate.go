package billing

import (
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

// Prorate returns the share of price that covers [from, period.End) out of
// the whole period. Days outside the period are clamped away.
func Prorate(price money.Amount, period Period, from date.Date) money.Amount {
	total := period.Days()
	if total <= 0 {
		return 0
	}
	if from.Before(period.Start) {
		from = period.Start
	}
	left := from.DaysUntil(period.End)
	if left <= 0 {
		return 0
	}
	return price.MulDiv(int64(left), int64(total))
}

// Upgrade is the result of changing a service's price mid-cycle.
type Upgrade struct {
	Credit money.Amount // unused value of the old plan
	Charge money.Amount // cost of the new plan for the rest of the period
	Due    money.Amount // Charge - Credit; negative means the client is owed
}

// QuoteUpgrade prices moving from oldPrice to newPrice on day today within
// the paid period. Both prices are per full period.
func QuoteUpgrade(oldPrice, newPrice money.Amount, period Period, today date.Date) Upgrade {
	u := Upgrade{
		Credit: Prorate(oldPrice, period, today),
		Charge: Prorate(newPrice, period, today),
	}
	u.Due = u.Charge - u.Credit
	return u
}

// ProrataFirstPeriod prices the first invoice of a product that bills every
// client on the same day of the month (e.g. the 1st). The client pays for the
// days from start until the next billing day, priced against the full cycle
// that ends on that day. If fewer than chargeNextDays remain, the following
// full cycle is added so nobody receives two invoices in one week. The
// returned period is what the payment covers; its End is the next due date.
func ProrataFirstPeriod(price money.Amount, cycle Cycle, start date.Date, billingDay, chargeNextDays int) (money.Amount, Period) {
	if !cycle.Recurring() {
		return price, Period{}
	}
	next := date.New(start.Year, start.Month, min(billingDay, date.DaysIn(start.Year, start.Month)))
	if next == start {
		return price, Period{Start: start, End: cycle.Next(start, billingDay)}
	}
	if next.Before(start) {
		next = next.AddMonths(1, billingDay)
	}
	full := Period{Start: next.AddMonths(-cycle.Months(), billingDay), End: next}
	amt := Prorate(price, full, start)
	end := next
	if start.DaysUntil(next) < chargeNextDays {
		amt += price
		end = cycle.Next(next, billingDay)
	}
	return amt, Period{Start: start, End: end}
}
