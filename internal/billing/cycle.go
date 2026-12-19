// Package billing holds the pure arithmetic of recurring billing: cycles,
// due dates, proration, discounts and tax. Nothing here performs I/O, so
// every rule that decides how much a customer pays can be tested exhaustively.
package billing

import (
	"fmt"

	"github.com/nmnmcc/whm/internal/date"
)

// Cycle is how often a service is billed.
type Cycle string

const (
	Free         Cycle = "free"
	OneTime      Cycle = "onetime"
	Monthly      Cycle = "monthly"
	Quarterly    Cycle = "quarterly"
	SemiAnnually Cycle = "semiannually"
	Annually     Cycle = "annually"
	Biennially   Cycle = "biennially"
	Triennially  Cycle = "triennially"
)

// RecurringCycles lists the recurring cycles in ascending length.
var RecurringCycles = []Cycle{Monthly, Quarterly, SemiAnnually, Annually, Biennially, Triennially}

// AllCycles lists every cycle, recurring ones last.
var AllCycles = append([]Cycle{Free, OneTime}, RecurringCycles...)

// Months returns the length of c in months, or 0 for non-recurring cycles.
func (c Cycle) Months() int {
	switch c {
	case Monthly:
		return 1
	case Quarterly:
		return 3
	case SemiAnnually:
		return 6
	case Annually:
		return 12
	case Biennially:
		return 24
	case Triennially:
		return 36
	}
	return 0
}

// Recurring reports whether c repeats.
func (c Cycle) Recurring() bool { return c.Months() > 0 }

// Valid reports whether c is a known cycle.
func (c Cycle) Valid() bool { return c == Free || c == OneTime || c.Recurring() }

// Label is a human-readable name.
func (c Cycle) Label() string {
	switch c {
	case Free:
		return "Free"
	case OneTime:
		return "One Time"
	case Monthly:
		return "Monthly"
	case Quarterly:
		return "Quarterly"
	case SemiAnnually:
		return "Semi-Annually"
	case Annually:
		return "Annually"
	case Biennially:
		return "Biennially"
	case Triennially:
		return "Triennially"
	}
	return string(c)
}

// ParseCycle validates s as a Cycle.
func ParseCycle(s string) (Cycle, error) {
	c := Cycle(s)
	if !c.Valid() {
		return "", fmt.Errorf("billing: unknown cycle %q", s)
	}
	return c, nil
}

// Next returns the due date one cycle after due, keeping the subscription's
// anniversary day (anchorDay) across short months. Non-recurring cycles have
// no next due date and return the zero Date.
func (c Cycle) Next(due date.Date, anchorDay int) date.Date {
	if !c.Recurring() {
		return date.Date{}
	}
	return due.AddMonths(c.Months(), anchorDay)
}

// Period is a half-open range of days [Start, End).
type Period struct {
	Start, End date.Date
}

// Days returns the number of days in p.
func (p Period) Days() int { return p.Start.DaysUntil(p.End) }

// String renders the inclusive range as invoices show it.
func (p Period) String() string {
	if p.Start.IsZero() {
		return ""
	}
	return p.Start.String() + " - " + p.End.AddDays(-1).String()
}
