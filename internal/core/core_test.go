package core

import (
	"context"
	"io"
	"log/slog"
	"os"
	"sync"
	"testing"
	"time"


	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/mail"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/provision"
	provmanual "github.com/nmnmcc/whm/internal/provision/manual"
	"github.com/nmnmcc/whm/internal/registrar"
	regmanual "github.com/nmnmcc/whm/internal/registrar/manual"
	"github.com/nmnmcc/whm/internal/secret"
	"github.com/nmnmcc/whm/internal/store"
)

// These tests run against a real PostgreSQL, because the guarantees that
// matter (locking, uniqueness, transactional enqueue) live there. Set
// WHM_TEST_DATABASE_URL to a database that may be wiped.

type sentMail struct {
	mu   sync.Mutex
	msgs []mail.Message
}

func (s *sentMail) Send(_ context.Context, m mail.Message) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.msgs = append(s.msgs, m)
	return nil
}

type env struct {
	t    *testing.T
	c    *Core
	ctx  context.Context
	now  time.Time
	mail *sentMail
}

func newEnv(t *testing.T) *env {
	t.Helper()
	url := os.Getenv("WHM_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("WHM_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := db.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if _, err := pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`); err != nil {
		t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := db.Migrate(ctx, pool, log); err != nil {
		t.Fatal(err)
	}
	box, _ := secret.FromBase64(secret.GenerateKey())
	m := &sentMail{}
	c, err := New(ctx, Options{DB: pool, Box: box, Mailer: m, Log: log, BaseURL: "https://billing.test", DataDir: t.TempDir(),
		Modules:    provision.NewRegistry(provmanual.New()),
		Registrars: registrar.NewRegistry(regmanual.Registrar{}),
		Gateways:   gateway.Registry{}})
	if err != nil {
		t.Fatal(err)
	}
	e := &env{t: t, c: c, ctx: ctx, mail: m, now: time.Date(2025, 1, 15, 12, 0, 0, 0, time.UTC)}
	c.Now = func() time.Time { return e.now }
	if err := c.Bootstrap(ctx, "root@example.com", "Root", "correct horse battery", "USD"); err != nil {
		t.Fatal(err)
	}
	return e
}

func (e *env) must(err error) {
	e.t.Helper()
	if err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) setDay(s string) {
	d := date.MustParse(s)
	e.now = time.Date(d.Year, d.Month, d.Day, 12, 0, 0, 0, time.UTC)
}

func (e *env) client() store.Client {
	cl, err := e.c.Register(e.ctx, Actor{Kind: "admin", ID: 1}, ClientInput{Email: "ada@example.com", FirstName: "Ada",
		LastName: "Lovelace", Country: "GB", Password: "analytical engine"})
	e.must(err)
	return cl
}

func (e *env) product(price money.Amount, cycle billing.Cycle) store.Product {
	g, err := store.SaveProductGroup(e.ctx, e.c.DB, store.ProductGroup{Name: "Hosting", Slug: "hosting"})
	if err != nil && !db.IsUniqueViolation(err, "") {
		e.t.Fatal(err)
	}
	if g.ID == 0 {
		g, _ = store.GetProductGroupBySlug(e.ctx, e.c.DB, "hosting")
	}
	p, err := store.SaveProduct(e.ctx, e.c.DB, store.Product{GroupID: g.ID, Name: "Starter", Slug: "starter-" + string(cycle) + price.String()[:1],
		Kind: "hosting", Module: "manual", PayType: "recurring", AutoSetup: "payment", Taxable: true, ProrataDay: 1})
	e.must(err)
	e.must(store.SetProductPrices(e.ctx, e.c.DB, p.ID, []store.Price{{Currency: "USD", Cycle: cycle, Price: price, SetupFee: 0}}))
	return p
}

func (e *env) jobs(kind string) int {
	var n int
	e.must(e.c.DB.QueryRow(e.ctx, `SELECT count(*) FROM river_job WHERE kind=$1`, kind).Scan(&n))
	return n
}

func (e *env) jobsWithArg(kind, action string) int {
	var n int
	e.must(e.c.DB.QueryRow(e.ctx, `SELECT count(*) FROM river_job WHERE kind=$1 AND args->>'action'=$2`, kind, action).Scan(&n))
	return n
}

func (e *env) invoice(id int64) store.Invoice {
	inv, err := store.GetInvoice(e.ctx, e.c.DB, id)
	e.must(err)
	return inv
}

func (e *env) service(id int64) store.Service {
	s, err := store.GetService(e.ctx, e.c.DB, id)
	e.must(err)
	return s
}

func (e *env) firstService(clientID int64) store.Service {
	rows, _, err := store.ListServices(e.ctx, e.c.DB, store.ServiceFilter{ClientID: clientID}, store.Page{})
	e.must(err)
	if len(rows) == 0 {
		e.t.Fatal("no service")
	}
	return rows[len(rows)-1].Service
}

func pay(e *env, inv store.Invoice, ref string, amt money.Amount) bool {
	ok, err := e.c.ApplyPayment(e.ctx, System, PaymentInput{InvoiceID: inv.ID, Gateway: "test", Ref: ref, Amount: amt, Currency: inv.Currency})
	e.must(err)
	return ok
}

func TestOrderPayProvision(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Monthly)
	_, inv, err := e.c.PlaceOrder(e.ctx, Actor{Kind: "client", ID: cl.ID}, PlaceOrderInput{ClientID: cl.ID,
		Cart: Cart{Items: []CartItem{{ProductID: p.ID, Cycle: billing.Monthly, Domain: "example.com"}}}})
	e.must(err)
	if inv == nil || inv.Total != 1000 || inv.Status != InvoiceUnpaid || inv.Number == nil || *inv.Number != "INV-1" {
		t.Fatalf("unexpected invoice %+v", inv)
	}
	svc := e.firstService(cl.ID)
	if svc.Status != StatusPending || svc.NextDue != date.MustParse("2025-01-15") || svc.NextInvoice != date.MustParse("2025-02-15") {
		t.Fatalf("unexpected service %+v", svc)
	}
	if !pay(e, *inv, "tx1", 400) {
		t.Fatal("first payment not applied")
	}
	if got := e.invoice(inv.ID); got.Status != InvoiceUnpaid || got.Paid != 400 {
		t.Fatalf("partial payment: %+v", got)
	}
	if pay(e, *inv, "tx1", 400) {
		t.Fatal("replayed payment applied")
	}
	pay(e, *inv, "tx2", 700) // 100 too much
	got := e.invoice(inv.ID)
	if got.Status != InvoicePaid || got.Paid != 1000 {
		t.Fatalf("after full payment: %+v", got)
	}
	c2, _ := store.GetClient(e.ctx, e.c.DB, cl.ID)
	if c2.Credit != 100 {
		t.Fatalf("overpayment not credited: %d", c2.Credit)
	}
	svc = e.service(svc.ID)
	if svc.NextDue != date.MustParse("2025-02-15") {
		t.Fatalf("next due not advanced: %s", svc.NextDue)
	}
	if e.jobsWithArg("provision", ActCreate) != 1 {
		t.Fatal("provisioning not queued")
	}
	// Run the job synchronously.
	e.must(e.c.RunModule(e.ctx, System, svc.ID, ActCreate, ""))
	if s := e.service(svc.ID); s.Status != StatusActive || len(s.Password) == 0 {
		t.Fatalf("not active after create: %+v", s)
	}
}

func TestRenewalSuspendUnsuspend(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Monthly)
	_, inv, err := e.c.PlaceOrder(e.ctx, Actor{Kind: "client", ID: cl.ID}, PlaceOrderInput{ClientID: cl.ID,
		Cart: Cart{Items: []CartItem{{ProductID: p.ID, Cycle: billing.Monthly}}}})
	e.must(err)
	pay(e, *inv, "first", 1000)
	svc := e.firstService(cl.ID)
	e.must(e.c.RunModule(e.ctx, System, svc.ID, ActCreate, ""))

	// 14 days before Feb 15 the renewal is raised, once.
	e.setDay("2025-02-01")
	e.must(e.c.GenerateInvoices(e.ctx))
	e.must(e.c.GenerateInvoices(e.ctx))
	invs, n, err := store.ListInvoices(e.ctx, e.c.DB, store.InvoiceFilter{ClientID: cl.ID}, store.Page{})
	e.must(err)
	if n != 2 {
		t.Fatalf("want 2 invoices, have %d", n)
	}
	renewal := invs[0].Invoice
	items, _ := store.InvoiceItems(e.ctx, e.c.DB, renewal.ID)
	if len(items) != 1 || items[0].PeriodStart != date.MustParse("2025-02-15") || items[0].PeriodEnd != date.MustParse("2025-03-15") {
		t.Fatalf("renewal items %+v", items)
	}
	if renewal.DueOn != date.MustParse("2025-02-15") {
		t.Fatalf("due %s", renewal.DueOn)
	}

	// Unpaid 3 days after due: suspension is queued, once.
	e.setDay("2025-02-18")
	e.must(e.c.suspendOverdue(e.ctx))
	if e.jobsWithArg("provision", ActSuspend) != 0 {
		t.Fatal("suspended too early") // overdue since < 3 days
	}
	e.setDay("2025-02-19")
	e.must(e.c.suspendOverdue(e.ctx))
	e.must(e.c.suspendOverdue(e.ctx))
	if e.jobsWithArg("provision", ActSuspend) != 1 {
		t.Fatalf("suspension jobs: %d", e.jobsWithArg("provision", ActSuspend))
	}
	e.must(e.c.RunModule(e.ctx, System, svc.ID, ActSuspend, ReasonOverdue))
	pay(e, renewal, "renew", 1000)
	if e.jobsWithArg("provision", ActUnsuspend) != 1 {
		t.Fatal("unsuspension not queued after payment")
	}
	if s := e.service(svc.ID); s.NextDue != date.MustParse("2025-03-15") {
		t.Fatalf("next due %s", s.NextDue)
	}
}

func TestOutOfOrderPayments(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Monthly)
	_, inv, err := e.c.PlaceOrder(e.ctx, Actor{Kind: "client", ID: cl.ID}, PlaceOrderInput{ClientID: cl.ID,
		Cart: Cart{Items: []CartItem{{ProductID: p.ID, Cycle: billing.Monthly}}}})
	e.must(err)
	pay(e, *inv, "first", 1000)
	svc := e.firstService(cl.ID)
	e.must(e.c.RunModule(e.ctx, System, svc.ID, ActCreate, ""))
	// The billing run was down for two months: both renewals appear at once.
	e.setDay("2025-03-10")
	e.must(e.c.GenerateInvoices(e.ctx))
	items, err := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemService}, svc.ID)
	e.must(err)
	if len(items) != 2 {
		t.Fatalf("want 2 periods, got %d", len(items))
	}
	// Both periods are on one invoice here; split payment would be equal.
	// Make the point with two separate invoices instead:
	e.must(e.c.CancelInvoice(e.ctx, System, items[0].InvoiceID))
	s := e.service(svc.ID)
	s.NextInvoice = s.NextDue
	e.must(store.UpdateService(e.ctx, e.c.DB, s))
	e.setDay("2025-02-01")
	e.must(e.c.GenerateInvoices(e.ctx)) // Feb 15 - Mar 15
	e.setDay("2025-03-01")
	e.must(e.c.GenerateInvoices(e.ctx)) // Mar 15 - Apr 15
	invs, _, _ := store.ListInvoices(e.ctx, e.c.DB, store.InvoiceFilter{ClientID: cl.ID, Status: InvoiceUnpaid}, store.Page{})
	if len(invs) != 2 {
		t.Fatalf("want 2 unpaid, got %d", len(invs))
	}
	later, earlier := invs[0].Invoice, invs[1].Invoice
	pay(e, later, "later", 1000)
	if got := e.service(svc.ID).NextDue; got != date.MustParse("2025-02-15") {
		t.Fatalf("paying the later period first must not advance: %s", got)
	}
	pay(e, earlier, "earlier", 1000)
	if got := e.service(svc.ID).NextDue; got != date.MustParse("2025-04-15") {
		t.Fatalf("both periods paid, want 2025-04-15, got %s", got)
	}
}

func TestTaxAndCredit(t *testing.T) {
	e := newEnv(t)
	s := *e.c.Settings()
	s.TaxEnabled = true
	e.must(e.c.SaveSettings(e.ctx, System, s))
	_, err := store.SaveTaxRule(e.ctx, e.c.DB, store.TaxRule{Level: 1, Name: "VAT", Country: "GB", Rate: 20000})
	e.must(err)
	_, err = store.SaveTaxRule(e.ctx, e.c.DB, store.TaxRule{Level: 1, Name: "None", Rate: 0})
	e.must(err)
	cl := e.client()
	e.must(e.c.AdjustCredit(e.ctx, System, cl.ID, 500, "goodwill"))
	inv, err := e.c.CreateInvoice(e.ctx, System, CreateInvoiceInput{ClientID: cl.ID,
		Items: []store.InvoiceItem{{Description: "Consulting", Amount: 1000, Taxable: true}}})
	e.must(err)
	if inv.Tax1 != 200 || inv.Total != 1200 || inv.Tax1Name != "VAT" {
		t.Fatalf("tax: %+v", inv)
	}
	if inv.Credit != 500 || inv.Balance() != 700 {
		t.Fatalf("credit not applied: %+v", inv)
	}
	e.must(e.c.CancelInvoice(e.ctx, System, inv.ID))
	c2, _ := store.GetClient(e.ctx, e.c.DB, cl.ID)
	if c2.Credit != 500 {
		t.Fatalf("credit not returned on cancel: %d", c2.Credit)
	}
}

func TestRefundToCredit(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	inv, err := e.c.CreateInvoice(e.ctx, System, CreateInvoiceInput{ClientID: cl.ID,
		Items: []store.InvoiceItem{{Description: "Thing", Amount: 1000}}})
	e.must(err)
	pay(e, inv, "p1", 1000)
	txs, _ := store.InvoiceTransactions(e.ctx, e.c.DB, inv.ID)
	e.must(e.c.Refund(e.ctx, System, RefundInput{TransactionID: txs[0].ID, Amount: 1000, ToCredit: true}))
	if got := e.invoice(inv.ID); got.Status != InvoiceRefunded {
		t.Fatalf("status %s", got.Status)
	}
	if err := e.c.Refund(e.ctx, System, RefundInput{TransactionID: txs[0].ID, Amount: 1, ToCredit: true}); err == nil {
		t.Fatal("over-refund accepted")
	}
	c2, _ := store.GetClient(e.ctx, e.c.DB, cl.ID)
	if c2.Credit != 1000 {
		t.Fatalf("credit %d", c2.Credit)
	}
}

func TestPromotionLimits(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Annually)
	_, err := store.SavePromotion(e.ctx, e.c.DB, store.Promotion{Code: "HALF", Kind: billing.PromoPercent, Value: 50000, MaxUses: 1})
	e.must(err)
	cart := Cart{Items: []CartItem{{ProductID: p.ID, Cycle: billing.Annually}}, PromoCode: "half"}
	_, inv, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID, Cart: cart})
	e.must(err)
	if inv.Total != 500 {
		t.Fatalf("promo total %d", inv.Total)
	}
	if svc := e.firstService(cl.ID); svc.RecurringAmount != 1000 {
		t.Fatalf("non-recurring promo must renew at full price: %d", svc.RecurringAmount)
	}
	if _, _, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID, Cart: cart}); err == nil {
		t.Fatal("promotion used beyond its limit")
	}
}

func TestConcurrentPayments(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	inv, err := e.c.CreateInvoice(e.ctx, System, CreateInvoiceInput{ClientID: cl.ID,
		Items: []store.InvoiceItem{{Description: "Thing", Amount: 1000}}})
	e.must(err)
	var wg sync.WaitGroup
	var mu sync.Mutex
	applied := 0
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			ok, err := e.c.ApplyPayment(e.ctx, System, PaymentInput{InvoiceID: inv.ID, Gateway: "test", Ref: "same", Amount: 1000})
			if err != nil {
				t.Error(err)
			}
			mu.Lock()
			if ok {
				applied++
			}
			mu.Unlock()
		}()
	}
	wg.Wait()
	c2, _ := store.GetClient(e.ctx, e.c.DB, cl.ID)
	if applied != 1 || c2.Credit != 0 || e.invoice(inv.ID).Paid != 1000 {
		t.Fatalf("applied %d times, credit %d", applied, c2.Credit)
	}
}

func TestDomainOrderAndRenewal(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	e.must(store.SaveTLD(e.ctx, e.c.DB, store.TLD{TLD: ".com", Registrar: "manual"}))
	price := money.Amount(1200)
	e.must(store.SetTLDPrices(e.ctx, e.c.DB, ".com", []store.TLDPrice{{Currency: "USD", Years: 1, Register: &price, Transfer: &price, Renew: &price}}))
	_, inv, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID, Cart: Cart{Domains: []CartDomain{{Name: "Example.COM", Years: 1}}}})
	e.must(err)
	pay(e, *inv, "d1", 1200)
	if e.jobsWithArg("domain", RegRegister) != 1 {
		t.Fatal("registration not queued")
	}
	rows, _, _ := store.ListDomains(e.ctx, e.c.DB, store.DomainFilter{ClientID: cl.ID}, store.Page{})
	d := rows[0].Domain
	e.must(e.c.RunRegistrar(e.ctx, System, d.ID, RegRegister))
	d, _ = store.GetDomain(e.ctx, e.c.DB, d.ID)
	if d.Name != "example.com" || d.Status != DomainActive || d.ExpiresOn != date.MustParse("2026-01-15") {
		t.Fatalf("domain %+v", d)
	}
	e.setDay("2026-01-05")
	e.must(e.c.GenerateInvoices(e.ctx))
	items, _ := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemDomainRenew}, d.ID)
	if len(items) != 1 || items[0].Amount != 1200 {
		t.Fatalf("renewal items %+v", items)
	}
	if _, _, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID, Cart: Cart{Domains: []CartDomain{{Name: "example.com"}}}}); err == nil {
		t.Fatal("duplicate domain accepted")
	}
}

