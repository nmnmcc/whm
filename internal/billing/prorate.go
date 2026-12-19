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

// Remaining is what the time already paid for, from today to due, costs at
// price per cycle. It may span several cycles when renewals were paid ahead.
func Remaining(price money.Amount, cycle Cycle, due date.Date, anchorDay int, today date.Date) money.Amount {
	if !cycle.Recurring() {
		return 0
	}
	var sum money.Amount
	for end := due; end.After(today); {
		start := end.AddMonths(-cycle.Months(), anchorDay)
		sum += Prorate(price, Period{Start: start, End: end}, today)
		end = start
	}
	return sum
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
