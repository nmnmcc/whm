package core

import (
	"errors"
	"testing"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

func TestQuote(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	client := Actor{Kind: "client", ID: cl.ID}
	in := QuoteInput{ClientID: cl.ID, Subject: "Website", Items: []store.QuoteItem{
		{Description: "Design", Quantity: 3, UnitPrice: 1000, Discount: 10000}, {Description: "Launch", Quantity: 1, UnitPrice: 500}}}
	q, err := e.c.SaveQuote(e.ctx, System, in)
	e.must(err)
	_, err = e.c.AcceptQuote(e.ctx, client, q.ID)
	e.refused(err, "not open")
	e.must(e.c.SendQuote(e.ctx, System, q.ID))
	e.setDay("2025-03-01")
	_, err = e.c.AcceptQuote(e.ctx, client, q.ID)
	e.refused(err, "expired")
	e.setDay("2025-01-20")
	inv, err := e.c.AcceptQuote(e.ctx, client, q.ID)
	e.must(err)
	if inv.Total != 2700+500 || inv.Status != InvoiceUnpaid {
		t.Fatalf("invoice %+v", inv)
	}
	_, err = e.c.AcceptQuote(e.ctx, client, q.ID)
	e.refused(err, "not open")
	e.refused(e.c.DeclineQuote(e.ctx, client, q.ID), "already accepted")
	in.ID = q.ID
	_, err = e.c.SaveQuote(e.ctx, System, in)
	e.refused(err, "cannot change")
}

// The daily run takes an unpaid service from reminder to termination, each
// step once.
func TestDailyDunning(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	svc := e.running(cl, e.product(1000, billing.Monthly), "")
	e.setting(func(s *Settings) {
		s.AutoTerminate, s.TerminateDays = true, 10
		s.LateFeeDays, s.LateFee = 2, 250
	})
	mails := func(template string) int {
		var n int
		e.must(e.c.DB.QueryRow(e.ctx, `SELECT count(*) FROM river_job WHERE kind='email' AND args->>'template'=$1`, template).Scan(&n))
		return n
	}
	day := func(s string) {
		e.setDay(s)
		e.must(e.c.Daily(e.ctx))
		e.must(e.c.Daily(e.ctx)) // running it twice changes nothing
	}
	day("2025-02-01")
	items, err := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemService}, svc.ID)
	e.must(err)
	inv := items[0].InvoiceID
	day("2025-02-10")
	if n := mails("invoice_reminder"); n != 1 {
		t.Fatalf("%d reminders", n)
	}
	day("2025-02-17")
	if got := e.invoice(inv); got.Total != 1250 || mails("invoice_overdue") != 1 {
		t.Fatalf("late: total %d, %d notices", got.Total, mails("invoice_overdue"))
	}
	day("2025-02-19")
	if e.jobsWithArg("provision", ActSuspend) != 1 {
		t.Fatal("not suspended")
	}
	e.must(e.c.RunModule(e.ctx, System, svc.ID, ActSuspend, ReasonOverdue))
	day("2025-02-26")
	if e.jobsWithArg("provision", ActTerminate) != 1 {
		t.Fatal("not terminated")
	}
}

// Turning renewal off takes the bill back; turning it on brings it back.
func TestAutoRenew(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	price := money.Amount(1200)
	e.must(SaveTLD(e.ctx, e.c.DB, store.TLD{TLD: ".com", Registrar: "manual"}, []store.TLDPrice{{Currency: "USD", Years: 1, Register: &price, Renew: &price}}))
	_, inv, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID, Cart: Cart{Domains: []CartDomain{{Name: "example.com"}}}})
	e.must(err)
	pay(e, *inv, "d", 1200)
	ds, _, err := store.ListDomains(e.ctx, e.c.DB, store.DomainFilter{}, store.Page{})
	e.must(err)
	id := ds[0].ID
	e.must(e.c.RunRegistrar(e.ctx, System, id, RegRegister))
	e.setDay("2026-01-10")
	unpaid := func() int {
		e.must(e.c.GenerateInvoices(e.ctx))
		l, err := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemDomainRenew}, id)
		e.must(err)
		return len(l)
	}
	for _, on := range []bool{true, false, true} {
		e.must(e.c.SetAutoRenew(e.ctx, System, id, on))
		want := 0
		if on {
			want = 1
		}
		if n := unpaid(); n != want {
			t.Fatalf("renewal %v: %d lines billed", on, n)
		}
	}
	e.setDay("2026-01-20")
	e.must(e.c.Daily(e.ctx))
	if d, _ := store.GetDomain(e.ctx, e.c.DB, id); d.Status != DomainExpired {
		t.Fatalf("unpaid domain is %s", d.Status)
	}
}

func TestFailedJobs(t *testing.T) {
	e := newEnv(t)
	e.client()
	e.must(e.c.RequestPasswordReset(e.ctx, "ada@example.com"))
	var id int64
	e.must(e.c.DB.QueryRow(e.ctx, `UPDATE river_job SET state='discarded', finalized_at=now(), attempt=10
		WHERE args->>'template'='password_reset' RETURNING id`).Scan(&id))
	jobs, err := e.c.FailedJobs(e.ctx)
	e.must(err)
	if len(jobs) != 1 || jobs[0].Subject != "template password_reset, client 1" || jobs[0].NextRetry != nil {
		t.Fatalf("jobs %+v", jobs)
	}
	e.must(e.c.RetryJob(e.ctx, System, id))
	if jobs, _ = e.c.FailedJobs(e.ctx); len(jobs) != 0 {
		t.Fatalf("still failed: %+v", jobs)
	}
	e.must(e.c.DropJob(e.ctx, System, id))
	if err := e.c.DropJob(e.ctx, System, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("dropping twice: %v", err)
	}
}

// Reducing an invoice below what was paid on it returns the difference.
func TestReducePaidInvoice(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	e.must(e.c.AdjustCredit(e.ctx, System, cl.ID, 300, "Gift"))
	inv, err := e.c.CreateInvoice(e.ctx, System, CreateInvoiceInput{ClientID: cl.ID, Items: []store.InvoiceItem{{Description: "Work", Amount: 1000}}})
	e.must(err)
	pay(e, inv, "p", 400)
	items, err := store.InvoiceItems(e.ctx, e.c.DB, inv.ID)
	e.must(err)
	items[0].Amount = 500
	e.must(e.c.EditInvoice(e.ctx, System, EditInvoiceInput{ID: inv.ID, Update: items}))
	if got := e.invoice(inv.ID); got.Status != InvoicePaid || got.Credit+got.Paid != 500 || e.credit(cl.ID) != 200 {
		t.Fatalf("invoice %+v, credit %d", got, e.credit(cl.ID))
	}
}

// A change that breaks a rule of the database is undone and explained.
func TestChange(t *testing.T) {
	e := newEnv(t)
	p := e.product(1000, billing.Monthly)
	e.running(e.client(), p, "")
	e.refused(e.c.Change(e.ctx, System, func(q db.Q) error { return store.DeleteProduct(e.ctx, q, p.ID) }, "Deleted product"), "in use")
	e.refused(e.c.Change(e.ctx, System, func(q db.Q) error {
		_, err := SaveProduct(e.ctx, q, store.Product{GroupID: p.GroupID, Name: "Copy", Slug: p.Slug, Kind: "hosting", PayType: "free", AutoSetup: "never", ProrataDay: 1}, nil)
		return err
	}, "Saved product"), "exists")
	e.must(e.c.Change(e.ctx, System, func(q db.Q) error { return SaveCurrency(e.ctx, q, store.Currency{Code: "EUR", Decimals: 2, Rate: 0.9}) }, "Saved currency %s", "EUR"))
	if cur, err := e.c.Currency(e.ctx, "EUR"); err != nil || cur.Rate != 0.9 {
		t.Fatalf("currency %+v, %v", cur, err)
	}
	var n int
	e.must(e.c.DB.QueryRow(e.ctx, `SELECT count(*) FROM activity_log WHERE message IN ('Deleted product', 'Saved product', 'Saved currency EUR')`).Scan(&n))
	if n != 1 {
		t.Fatalf("%d changes logged, want the one that happened", n)
	}
}

func TestCommission(t *testing.T) {
	e := newEnv(t)
	e.setting(func(s *Settings) { s.AffiliatesEnabled, s.AffiliatePayoutMin = true, 50 })
	seller := e.client()
	af, err := e.c.JoinAffiliates(e.ctx, System, seller.ID)
	e.must(err)
	buyer, err := e.c.Register(e.ctx, System, ClientInput{Email: "bob@example.com", FirstName: "Bob", LastName: "B", Country: "GB", Password: "a long password"})
	e.must(err)
	p := e.product(1000, billing.Monthly)
	_, inv, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: buyer.ID, Referrer: af.Code, Cart: Cart{Items: []CartItem{{ProductID: p.ID, Cycle: billing.Monthly}}}})
	e.must(err)
	pay(e, *inv, "x", 1000)
	e.refused(e.c.AffiliatePayout(e.ctx, System, af.ID), "") // still maturing
	e.setDay("2025-02-20")
	e.must(e.c.Daily(e.ctx))
	e.must(e.c.AffiliatePayout(e.ctx, System, af.ID))
	if got := e.credit(seller.ID); got != 100 {
		t.Fatalf("commission of 10%% paid as %d", got)
	}
}
