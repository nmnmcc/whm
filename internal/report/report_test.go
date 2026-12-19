package report

import (
	"context"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/dbtest"
)

// Every report must at least be valid SQL returning its declared columns.
func TestReportsRun(t *testing.T) {
	pool := dbtest.New(t)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `
		INSERT INTO currencies (code, decimals, is_default) VALUES ('JPY', 0, true);
		INSERT INTO clients (email, first_name, last_name, currency, credit) VALUES ('a@example.com', '=cmd()', 'B', 'JPY', 500);
		INSERT INTO transactions (client_id, gateway, gateway_ref, currency, amount_in, fees) VALUES (1, 'bank', 'r1', 'JPY', 1200, 20);
		INSERT INTO departments (name) VALUES ('Support');
		INSERT INTO tickets (mask, access_key, department_id, subject) VALUES ('A', 'k', 1, 's');
		INSERT INTO servers (name, module, hostname) VALUES ('s1', 'manual', 'h');
		INSERT INTO invoices (client_id, currency, status, issued_on, due_on, paid_at, tax1, tax1_name, tax1_rate, total)
			VALUES (1, 'JPY', 'paid', now(), now(), now(), 100, 'VAT', 10000, 1100), (1, 'JPY', 'unpaid', now(), now() + interval '5 days', NULL, 0, '', 0, 700);
	`); err != nil {
		t.Fatal(err)
	}
	from, until := date.MustParse("2000-01-01"), date.MustParse("2100-01-01")
	got := map[string][][]string{}
	for _, r := range All {
		rows, err := r.Run(ctx, pool, from, until, "Asia/Tokyo")
		if err != nil {
			t.Error(err)
			continue
		}
		for _, row := range rows {
			if len(row) != len(r.Cols) {
				t.Errorf("%s: %d values for %d columns", r.Name, len(row), len(r.Cols))
			}
		}
		got[r.Name] = rows
	}
	if r := got["income"]; len(r) != 1 || strings.Join(r[0][1:], " ") != "JPY 1 1200 0 20 1180" {
		t.Errorf("income = %v", r)
	}
	if r := got["tax"]; len(r) != 1 || strings.Join(r[0][1:], " ") != "VAT 10 JPY 1 1000 100" {
		t.Errorf("tax = %v", r)
	}
	if r := got["aging"]; len(r) != 1 || strings.Join(r[0], " ") != "not due JPY 1 700" {
		t.Errorf("aging = %v", r)
	}
}

func TestWriteCSVDefusesFormulas(t *testing.T) {
	var b strings.Builder
	if err := WriteCSV(&b, []string{"Name", "Net"}, [][]string{{"=cmd()", "-12.50"}, {"-x", "1"}}); err != nil {
		t.Fatal(err)
	}
	if want := "Name,Net\n'=cmd(),-12.50\n'-x,1\n"; b.String() != want {
		t.Errorf("got %q, want %q", b.String(), want)
	}
}
