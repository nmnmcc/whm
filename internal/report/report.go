// Package report answers the operator's standing questions about the
// business. A report is one SQL query and a description of its columns;
// everything else (running, formatting, CSV) is shared.
package report

import (
	"context"
	"encoding/csv"
	"fmt"
	"io"
	"slices"
	"strconv"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// Report describes one report.
type Report struct {
	Name  string
	Title string
	About string
	// Dated reports cover a period; the others describe the present.
	Dated bool
	Cols  []string
	// Money lists the columns holding minor units of the currency named in
	// the "Currency" column.
	Money []string
	// sql selects Cols in order. $1 and $2 are the first day of the period
	// and the day after its last; $3 is the operator's time zone.
	sql string
}

// monthly normalises a recurring amount to one month.
const monthly = `round(recurring_amount / CASE cycle WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'semiannually' THEN 6
	WHEN 'annually' THEN 12 WHEN 'biennially' THEN 24 WHEN 'triennially' THEN 36 END::numeric)::bigint`

// period restricts a timestamp column to the report's days.
func period(col string) string {
	return fmt.Sprintf(`(%s AT TIME ZONE $3)::date >= $1 AND (%[1]s AT TIME ZONE $3)::date < $2`, col)
}

// All lists every report in display order.
var All = []Report{
	{Name: "income", Title: "Income by month", Dated: true,
		About: "Payments received, refunds and processor fees.",
		Cols:  []string{"Month", "Currency", "Payments", "Received", "Refunded", "Fees", "Net"},
		Money: []string{"Received", "Refunded", "Fees", "Net"},
		sql: `SELECT to_char(created_at AT TIME ZONE $3, 'YYYY-MM') AS m, currency, count(*) FILTER (WHERE amount_in > 0),
			sum(amount_in)::bigint, sum(amount_out)::bigint, sum(fees)::bigint, sum(amount_in - amount_out - fees)::bigint
			FROM transactions WHERE ` + period("created_at") + ` GROUP BY m, currency ORDER BY m, currency`},
	{Name: "gateways", Title: "Income by payment method", Dated: true,
		Cols:  []string{"Payment method", "Currency", "Payments", "Received", "Refunded", "Fees"},
		Money: []string{"Received", "Refunded", "Fees"},
		sql: `SELECT gateway, currency, count(*) FILTER (WHERE amount_in > 0), sum(amount_in)::bigint, sum(amount_out)::bigint, sum(fees)::bigint
			FROM transactions WHERE ` + period("created_at") + ` GROUP BY gateway, currency ORDER BY 4 DESC`},
	{Name: "tax", Title: "Tax on paid invoices", Dated: true,
		About: "By the day each invoice was paid.",
		Cols:  []string{"Month", "Tax", "Rate %", "Currency", "Invoices", "Net sales", "Tax due"},
		Money: []string{"Net sales", "Tax due"},
		sql: `SELECT to_char(paid_at AT TIME ZONE $3, 'YYYY-MM') AS m, t.name, trim_scale(t.rate / 1000.0)::text, currency, count(*),
			sum(total - tax1 - tax2)::bigint, sum(t.tax)::bigint
			FROM invoices, LATERAL (VALUES (tax1_name, tax1_rate, tax1), (tax2_name, tax2_rate, tax2)) AS t(name, rate, tax)
			WHERE status = 'paid' AND t.tax <> 0 AND ` + period("paid_at") + ` GROUP BY m, t.name, t.rate, currency ORDER BY m, t.name`},
	{Name: "aging", Title: "Unpaid invoices by age",
		Cols:  []string{"Days overdue", "Currency", "Invoices", "Outstanding"},
		Money: []string{"Outstanding"},
		sql: `SELECT CASE WHEN d <= 0 THEN 'not due' WHEN d <= 30 THEN '1-30' WHEN d <= 60 THEN '31-60' WHEN d <= 90 THEN '61-90' ELSE 'over 90' END AS bucket,
			currency, count(*), sum(total - credit - paid)::bigint
			FROM (SELECT *, (now() AT TIME ZONE $3)::date - due_on AS d FROM invoices WHERE status = 'unpaid') i
			GROUP BY bucket, currency ORDER BY min(d)`},
	{Name: "recurring", Title: "Monthly recurring revenue",
		About: "Active services, add-ons and domains, normalised to one month.",
		Cols:  []string{"Product", "Currency", "Active", "Per month"},
		Money: []string{"Per month"},
		sql: `SELECT name, currency, count(*), sum(amount)::bigint FROM (
				SELECT p.name, s.currency, ` + monthly + ` AS amount FROM services s JOIN products p ON p.id = s.product_id
					WHERE s.status = 'active' AND s.cycle NOT IN ('free', 'onetime')
				UNION ALL SELECT 'Add-on: ' || name, currency, ` + monthly + ` FROM service_addons
					WHERE status = 'active' AND cycle NOT IN ('free', 'onetime')
				UNION ALL SELECT 'Domain names', currency, round(recurring_amount / (12.0 * years))::bigint FROM domains
					WHERE status = 'active' AND auto_renew
			) x GROUP BY name, currency ORDER BY 4 DESC`},
	{Name: "products", Title: "Sales by product", Dated: true,
		Cols:  []string{"Product", "Currency", "Sold", "Still active", "First payments"},
		Money: []string{"First payments"},
		sql: `SELECT p.name, s.currency, count(*), count(*) FILTER (WHERE s.status = 'active'), sum(s.first_amount)::bigint
			FROM services s JOIN products p ON p.id = s.product_id
			WHERE s.status NOT IN ('fraud') AND ` + period("s.created_at") + ` GROUP BY p.name, s.currency ORDER BY 3 DESC`},
	{Name: "clients", Title: "New clients by month", Dated: true,
		Cols: []string{"Month", "New clients", "With an active service"},
		sql: `SELECT to_char(created_at AT TIME ZONE $3, 'YYYY-MM') AS m, count(*),
			count(*) FILTER (WHERE EXISTS (SELECT 1 FROM services s WHERE s.client_id = clients.id AND s.status = 'active'))
			FROM clients WHERE ` + period("created_at") + ` GROUP BY m ORDER BY m`},
	{Name: "top-clients", Title: "Top clients by payments", Dated: true,
		Cols:  []string{"Client", "E-mail", "Currency", "Payments", "Net received"},
		Money: []string{"Net received"},
		sql: `SELECT c.first_name || ' ' || c.last_name, c.email, t.currency, count(*) FILTER (WHERE t.amount_in > 0), sum(t.amount_in - t.amount_out)::bigint
			FROM transactions t JOIN clients c ON c.id = t.client_id WHERE ` + period("t.created_at") + `
			GROUP BY c.id, t.currency ORDER BY 5 DESC LIMIT 100`},
	{Name: "credit", Title: "Client credit balances",
		About: "Money held for clients: a liability until it is spent.",
		Cols:  []string{"Client", "E-mail", "Currency", "Credit"},
		Money: []string{"Credit"},
		sql:   `SELECT first_name || ' ' || last_name, email, currency, credit FROM clients WHERE credit > 0 ORDER BY credit DESC`},
	{Name: "cancellations", Title: "Cancellations", Dated: true,
		Cols: []string{"Requested", "Client", "Product", "Domain", "When", "Reason"},
		sql: `SELECT to_char(r.created_at AT TIME ZONE $3, 'YYYY-MM-DD'), c.first_name || ' ' || c.last_name, p.name, s.domain, replace(r.kind, '_', ' '), r.reason
			FROM cancel_requests r JOIN services s ON s.id = r.service_id JOIN clients c ON c.id = s.client_id JOIN products p ON p.id = s.product_id
			WHERE ` + period("r.created_at") + ` ORDER BY r.id`},
	{Name: "domains", Title: "Domains expiring within 60 days",
		Cols: []string{"Domain", "Client", "Registrar", "Expires", "Renews automatically"},
		sql: `SELECT d.name, c.first_name || ' ' || c.last_name, d.registrar, d.expires_on::text, CASE WHEN d.auto_renew THEN 'yes' ELSE 'no' END
			FROM domains d JOIN clients c ON c.id = d.client_id
			WHERE d.status IN ('active', 'grace') AND d.expires_on < (now() AT TIME ZONE $3)::date + 60 ORDER BY d.expires_on, d.name`},
	{Name: "servers", Title: "Server load",
		Cols: []string{"Server", "Module", "Active", "Suspended", "Pending", "Limit"},
		sql: `SELECT v.name, v.module, count(s.id) FILTER (WHERE s.status = 'active'), count(s.id) FILTER (WHERE s.status = 'suspended'),
			count(s.id) FILTER (WHERE s.status = 'pending'), CASE v.max_accounts WHEN 0 THEN 'none' ELSE v.max_accounts::text END
			FROM servers v LEFT JOIN services s ON s.server_id = v.id GROUP BY v.id ORDER BY v.name`},
	{Name: "support", Title: "Support by department", Dated: true,
		Cols: []string{"Department", "Tickets", "Still open", "Median first reply (h)", "Average rating"},
		sql: `SELECT d.name, count(*), count(*) FILTER (WHERE t.status <> 'closed'),
			COALESCE(round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM f.at - t.created_at)) / 3600)::numeric, 1)::text, ''),
			COALESCE(round(avg(f.rating), 1)::text, '')
			FROM tickets t JOIN departments d ON d.id = t.department_id
			LEFT JOIN LATERAL (SELECT min(r.created_at) AS at, avg(r.rating) AS rating FROM ticket_replies r
				WHERE r.ticket_id = t.id AND r.admin_id IS NOT NULL AND NOT r.internal) f ON true
			WHERE ` + period("t.created_at") + ` GROUP BY d.id ORDER BY d.sort, d.name`},
	{Name: "promotions", Title: "Promotion use", Dated: true,
		Cols:  []string{"Code", "Currency", "Orders", "Order value"},
		Money: []string{"Order value"},
		sql: `SELECT promo_code, currency, count(*), sum(total)::bigint FROM orders
			WHERE promo_code <> '' AND status IN ('pending', 'active') AND ` + period("created_at") + ` GROUP BY promo_code, currency ORDER BY 3 DESC`},
}

// Find returns the report called name.
func Find(name string) (Report, bool) {
	i := slices.IndexFunc(All, func(r Report) bool { return r.Name == name })
	if i < 0 {
		return Report{}, false
	}
	return All[i], true
}

// Run executes r over [from, until) in time zone tz and returns its rows
// as text, with amounts as plain decimals.
func (r Report) Run(ctx context.Context, q db.Q, from, until date.Date, tz string) ([][]string, error) {
	currencies, err := store.ListCurrencies(ctx, q)
	if err != nil {
		return nil, err
	}
	decimals := map[string]int{}
	for _, c := range currencies {
		decimals[c.Code] = int(c.Decimals)
	}
	// PostgreSQL rejects unused parameters of unknown type, so all three are
	// mentioned, with their types, whether or not the report uses them.
	sql := `WITH params AS (SELECT $1::date, $2::date, $3::text) ` + r.sql
	rows, err := q.Query(ctx, sql, from, until, tz)
	if err != nil {
		return nil, fmt.Errorf("report %s: %w", r.Name, err)
	}
	curCol := slices.Index(r.Cols, "Currency")
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) ([]string, error) {
		vals, err := row.Values()
		if err != nil {
			return nil, err
		}
		line := make([]string, len(vals))
		for i, v := range vals {
			switch n, isInt := v.(int64); {
			case v == nil:
			case isInt && slices.Contains(r.Money, r.Cols[i]):
				cur, _ := vals[curCol].(string)
				line[i] = money.Amount(n).Format(decimals[cur])
			case isInt:
				line[i] = strconv.FormatInt(n, 10)
			default:
				line[i] = fmt.Sprint(v)
			}
		}
		return line, nil
	})
	if err != nil {
		return nil, fmt.Errorf("report %s: %w", r.Name, err)
	}
	return out, nil
}

// WriteCSV writes a header and rows as CSV. Cells that a spreadsheet would
// evaluate as a formula are quoted with an apostrophe, because clients
// choose their own names.
func WriteCSV(w io.Writer, cols []string, rows [][]string) error {
	cw := csv.NewWriter(w)
	if err := cw.Write(cols); err != nil {
		return err
	}
	line := make([]string, len(cols))
	for _, r := range rows {
		for i, s := range r {
			if s != "" && (s[0] == '=' || s[0] == '+' || s[0] == '@' || s[0] == '\t' || s[0] == '-' && !isNumber(s)) {
				s = "'" + s
			}
			line[i] = s
		}
		if err := cw.Write(line); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

func isNumber(s string) bool {
	_, err := strconv.ParseFloat(s, 64)
	return err == nil
}
