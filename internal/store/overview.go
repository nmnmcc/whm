package store

import (
	"context"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
)

// Overview counts what needs the staff's attention.
type Overview struct {
	PendingOrders   int64 `json:"pending_orders"`
	WaitingTickets  int64 `json:"waiting_tickets"` // the next word is ours
	OverdueInvoices int64 `json:"overdue_invoices"`
	CancelRequests  int64 `json:"cancel_requests"`
	PendingServices int64 `json:"pending_services"`
	ActiveServices  int64 `json:"active_services"`
	ActiveDomains   int64 `json:"active_domains"`
	ActiveClients   int64 `json:"active_clients"`
	FailedJobs      int64 `json:"failed_jobs"`
}

// GetOverview computes the overview as of today.
func GetOverview(ctx context.Context, q db.Q, today date.Date) (Overview, error) {
	return one[Overview](ctx, q, `SELECT
		(SELECT count(*) FROM orders WHERE status='pending') AS pending_orders,
		(SELECT count(*) FROM tickets WHERE status IN ('open','customer_reply')) AS waiting_tickets,
		(SELECT count(*) FROM invoices WHERE status='unpaid' AND due_on < $1) AS overdue_invoices,
		(SELECT count(*) FROM cancel_requests WHERE NOT done) AS cancel_requests,
		(SELECT count(*) FROM services WHERE status='pending') AS pending_services,
		(SELECT count(*) FROM services WHERE status='active') AS active_services,
		(SELECT count(*) FROM domains WHERE status='active') AS active_domains,
		(SELECT count(*) FROM clients WHERE status='active') AS active_clients,
		(SELECT count(*) FROM river_job WHERE state IN ('retryable','discarded')) AS failed_jobs`, today)
}

// Income is money received less refunds, in one currency.
type Income struct {
	Currency string       `json:"currency"`
	Today    money.Amount `json:"today"`
	Month    money.Amount `json:"month"`
}

// IncomeSince sums income today and since the first of the month, counting
// days in time zone tz.
func IncomeSince(ctx context.Context, q db.Q, today date.Date, tz string) ([]Income, error) {
	first := today
	first.Day = 1
	return all[Income](ctx, q, `SELECT currency,
		COALESCE(sum(amount_in - amount_out) FILTER (WHERE (created_at AT TIME ZONE $3)::date = $1), 0)::bigint AS today,
		sum(amount_in - amount_out)::bigint AS month
		FROM transactions WHERE (created_at AT TIME ZONE $3)::date >= $2 GROUP BY currency ORDER BY currency`, today, first, tz)
}
