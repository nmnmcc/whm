package core

import (
	"errors"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// plans returns a small and a big monthly plan that can be exchanged.
func (e *env) plans() (small, big store.Product) {
	small, big = e.product(1000, billing.Monthly), e.product(4000, billing.Monthly)
	small.Upgrades, big.Upgrades = []int64{big.ID}, []int64{small.ID}
	for _, p := range []*store.Product{&small, &big} {
		var err error
		*p, err = store.SaveProduct(e.ctx, e.c.DB, *p)
		e.must(err)
	}
	return small, big
}

// running orders a product, pays for it and sets it up.
func (e *env) running(cl store.Client, p store.Product, promo string) store.Service {
	e.t.Helper()
	prices, err := store.ProductPrices(e.ctx, e.c.DB, p.ID)
	e.must(err)
	_, inv, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID,
		Cart: Cart{Items: []CartItem{{ProductID: p.ID, Cycle: prices[0].Cycle}}, PromoCode: promo}})
	e.must(err)
	if b := inv.Balance(); b > 0 {
		pay(e, *inv, "order-"+inv.Ref(), b)
	}
	lines, err := store.InvoiceItems(e.ctx, e.c.DB, inv.ID)
	e.must(err)
	id := *lines[0].RelID
	e.must(e.c.RunModule(e.ctx, System, id, ActCreate, ""))
	return e.service(id)
}

func (e *env) credit(clientID int64) money.Amount {
	cl, err := store.GetClient(e.ctx, e.c.DB, clientID)
	e.must(err)
	return cl.Credit
}

func (e *env) setting(change func(*Settings)) {
	s := *e.c.Settings()
	change(&s)
	e.must(e.c.SaveSettings(e.ctx, System, s))
}

// refused checks that err is an explanation for the user about what.
func (e *env) refused(err error, what string) {
	e.t.Helper()
	var ue *UserError
	if !errors.As(err, &ue) || !strings.Contains(err.Error(), what) {
		e.t.Fatalf("got %v, want a refusal about %q", err, what)
	}
}

func TestUpgrade(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	small, big := e.plans()
	svc := e.running(cl, small, "") // Jan 15 to Feb 15: 31 days

	e.setDay("2025-01-30") // 16 days left
	inv, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.must(err)
	if want := money.Amount(4000*16/31+1) - money.Amount(1000*16/31); inv == nil || inv.Total != want {
		t.Fatalf("upgrade invoice %+v, want total %d", inv, want)
	}
	if s := e.service(svc.ID); s.ProductID != small.ID {
		t.Fatal("changed before it was paid")
	}
	// Ordering again replaces the first order instead of adding to it.
	again, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.must(err)
	if got := e.invoice(inv.ID).Status; got != InvoiceCancelled {
		t.Fatalf("the replaced invoice is %s", got)
	}
	pay(e, *again, "u1", again.Total)
	s := e.service(svc.ID)
	if s.ProductID != big.ID || s.RecurringAmount != 4000 || s.NextDue != date.MustParse("2025-02-15") || e.jobsWithArg("provision", ActChangePackage) != 1 {
		t.Fatalf("after paying: %+v", s)
	}
	_, err = e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.refused(err, "already")
}

// An upgrade left unpaid must not be paid later at the price of a few days
// and then last for a whole new period.
func TestUpgradeLapses(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	small, big := e.plans()
	svc := e.running(cl, small, "")
	e.setting(func(s *Settings) { s.InvoiceDaysBefore = 5 })

	e.setDay("2025-02-09") // before the renewal is raised
	up, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.must(err)
	e.setDay("2025-02-10")
	e.must(e.c.GenerateInvoices(e.ctx))
	if got := e.invoice(up.ID).Status; got != InvoiceCancelled {
		t.Fatalf("the upgrade is still %s after the renewal was raised", got)
	}
	pay(e, *up, "late", up.Total) // a payment already on its way becomes credit
	if s := e.service(svc.ID); s.ProductID != small.ID || e.credit(cl.ID) != up.Total {
		t.Fatalf("late payment: product %d, credit %d", s.ProductID, e.credit(cl.ID))
	}
	_, err = e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.refused(err, "open invoice")

	// With the renewal paid, the price covers both periods.
	items, err := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemService}, svc.ID)
	e.must(err)
	renewal := e.invoice(items[0].InvoiceID)
	pay(e, renewal, "renewal", renewal.Balance())
	q, err := e.c.QuoteUpgrade(e.ctx, UpgradeInput{ServiceID: svc.ID, ProductID: big.ID})
	e.must(err)
	if want := money.Amount(4000*5/31 - 1000*5/31 + 3000); q.Due != want {
		t.Fatalf("due %d, want %d", q.Due, want)
	}
}

func TestDowngradeCredit(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	small, big := e.plans()
	_, err := store.SavePromotion(e.ctx, e.c.DB, store.Promotion{Code: "HALF", Kind: billing.PromoPercent, Value: 50000})
	e.must(err)
	full, half := e.running(cl, big, ""), e.running(cl, big, "HALF")

	// Without the setting the plan changes and nothing is returned.
	q, err := e.c.QuoteUpgrade(e.ctx, UpgradeInput{ServiceID: full.ID, ProductID: small.ID})
	e.must(err)
	if q.Due != 0 {
		t.Fatalf("due %d", q.Due)
	}
	e.setting(func(s *Settings) { s.CreditOnDowngrade = true })

	// However many requests arrive at once, the difference is returned once.
	var wg sync.WaitGroup
	for range 8 {
		wg.Go(func() {
			_, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: full.ID, ProductID: small.ID})
			var ue *UserError
			if err != nil && !errors.As(err, &ue) {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if got := e.credit(cl.ID); got != 3000 {
		t.Fatalf("credit %d after the downgrade, want 3000", got)
	}
	// 2000 was paid for the other one; the small plan keeps 1000 of it.
	_, err = e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: half.ID, ProductID: small.ID})
	e.must(err)
	if got := e.credit(cl.ID); got != 4000 {
		t.Fatalf("credit %d after the promoted downgrade, want 4000", got)
	}
}

func TestChangeCycle(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Monthly)
	e.must(store.SetProductPrices(e.ctx, e.c.DB, p.ID, []store.Price{{Currency: "USD", Cycle: billing.Monthly, Price: 1000}, {Currency: "USD", Cycle: billing.Annually, Price: 10000}}))
	svc := e.running(cl, p, "")
	e.setDay("2025-01-30")
	offers, err := e.c.UpgradeOffers(e.ctx, svc.ID)
	e.must(err)
	if len(offers) != 1 || offers[0].Cycle != billing.Annually || offers[0].Due != 10000-516 {
		t.Fatalf("offers %+v", offers)
	}
	inv, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, Cycle: billing.Annually})
	e.must(err)
	pay(e, *inv, "y", inv.Total)
	s := e.service(svc.ID)
	if s.Cycle != billing.Annually || s.NextDue != date.MustParse("2026-01-30") || s.NextInvoice != s.NextDue || s.AnchorDay != 30 || s.RecurringAmount != 10000 {
		t.Fatalf("service %+v", s)
	}
	// Going back would waste eleven months.
	_, err = e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, Cycle: billing.Monthly})
	e.refused(err, "paid for more")

	e.setDay("2026-01-20")
	e.must(e.c.GenerateInvoices(e.ctx))
	items, err := store.UnpaidItemsFor(e.ctx, e.c.DB, []string{ItemService}, svc.ID)
	e.must(err)
	if len(items) != 1 || items[0].Amount != 10000 || items[0].PeriodStart != date.MustParse("2026-01-30") {
		t.Fatalf("renewal %+v", items)
	}
}

func TestChangeOptionsAndAddons(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	p := e.product(1000, billing.Monthly)
	g, err := store.SaveClientGroup(e.ctx, e.c.DB, store.ClientGroup{Name: "Friends", Discount: 10000})
	e.must(err)
	cl.GroupID = &g.ID
	_, err = e.c.DB.Exec(e.ctx, `UPDATE clients SET group_id=$2 WHERE id=$1`, cl.ID, g.ID)
	e.must(err)
	og, err := store.SaveOptionGroup(e.ctx, e.c.DB, store.OptionGroup{Name: "Extras", Products: []int64{p.ID}})
	e.must(err)
	ips, err := SaveOption(e.ctx, e.c.DB, store.Option{GroupID: og.ID, Name: "Addresses", Kind: "quantity", MinQty: 1, MaxQty: 5})
	e.must(err)
	opts, err := store.ProductOptions(e.ctx, e.c.DB, p.ID)
	e.must(err)
	v := opts[0].Values[0]
	v.Prices = []store.Price{{Currency: "USD", Cycle: billing.Monthly, Price: 200}}
	_, err = store.SaveOptionValue(e.ctx, e.c.DB, v)
	e.must(err)
	ad, err := SaveAddon(e.ctx, e.c.DB, store.Addon{Name: "Backups", Products: []int64{p.ID}, AutoSetup: "payment"},
		[]store.Price{{Currency: "USD", Cycle: billing.Monthly, Price: 310, SetupFee: 50}})
	e.must(err)

	svc := e.running(cl, p, "") // one address: (1000+200) less 10%
	if svc.RecurringAmount != 1080 {
		t.Fatalf("recurring %d", svc.RecurringAmount)
	}
	key := strconv.FormatInt(ips.ID, 10)
	_, err = e.c.QuoteUpgrade(e.ctx, UpgradeInput{ServiceID: svc.ID, Options: map[string]int64{key: 9}})
	e.refused(err, "between 1 and 5")
	inv, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, Options: map[string]int64{key: 3}})
	e.must(err)
	if inv.Total != 360 { // two more, less 10%, for the whole period
		t.Fatalf("total %d", inv.Total)
	}
	pay(e, *inv, "o", inv.Total)
	if s := e.service(svc.ID); s.Config[key] != 3 || s.RecurringAmount != 1440 {
		t.Fatalf("service %+v", s)
	}

	e.setDay("2025-02-05") // 10 of 31 days left
	e.setting(func(s *Settings) { s.InvoiceDaysBefore = 5 })
	bill, err := e.c.OrderAddon(e.ctx, System, svc.ID, ad.ID)
	e.must(err)
	if bill.Total != 100+50 {
		t.Fatalf("add-on costs %d", bill.Total)
	}
	_, err = e.c.OrderAddon(e.ctx, System, svc.ID, ad.ID)
	e.refused(err, "not available")
	pay(e, bill, "a", bill.Total)
	e.setDay("2025-02-10")
	e.must(e.c.GenerateInvoices(e.ctx))
	items, err := store.UnpaidForService(e.ctx, e.c.DB, svc.ID)
	e.must(err)
	if len(items) != 2 || items[0].InvoiceID != items[1].InvoiceID || items[0].Amount+items[1].Amount != 1440+310 {
		t.Fatalf("renewal lines %+v", items)
	}

	// Cancelling takes the renewal back, add-on and all, and no new one is
	// raised; staff dismissing the request lets billing go on.
	e.must(e.c.RequestCancellation(e.ctx, System, CancelRequestInput{ServiceID: svc.ID}))
	if got := e.invoice(items[0].InvoiceID).Status; got != InvoiceCancelled {
		t.Fatalf("renewal is %s", got)
	}
	count := func() int {
		e.must(e.c.GenerateInvoices(e.ctx))
		l, err := store.UnpaidForService(e.ctx, e.c.DB, svc.ID)
		e.must(err)
		return len(l)
	}
	if n := count(); n != 0 {
		t.Fatalf("%d lines billed for a service about to end", n)
	}
	cr, err := store.OpenCancelRequest(e.ctx, e.c.DB, svc.ID)
	e.must(err)
	e.must(store.CloseCancelRequest(e.ctx, e.c.DB, cr.ID))
	if n := count(); n != 2 {
		t.Fatalf("%d lines billed after the request was dismissed", n)
	}
}

// Cancelling one service leaves what else is on the invoice, and returns
// what was paid too much.
func TestCancelSharedInvoice(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	small, big := e.plans()
	a, b := e.running(cl, small, ""), e.running(cl, big, "")
	e.setDay("2025-02-05")
	e.must(e.c.GenerateInvoices(e.ctx))
	items, err := store.UnpaidForService(e.ctx, e.c.DB, a.ID)
	e.must(err)
	inv := e.invoice(items[0].InvoiceID)
	if inv.Total != 5000 {
		t.Fatalf("shared renewal %+v", inv)
	}
	pay(e, inv, "part", 1500)
	e.must(e.c.RequestCancellation(e.ctx, System, CancelRequestInput{ServiceID: b.ID}))
	got := e.invoice(inv.ID)
	if got.Status != InvoicePaid || got.Total != 1000 || got.Paid != 1000 || e.credit(cl.ID) != 500 {
		t.Fatalf("invoice %+v, credit %d", got, e.credit(cl.ID))
	}
	if s := e.service(a.ID); s.NextDue != date.MustParse("2025-03-15") {
		t.Fatalf("the other service is due %s", s.NextDue)
	}
}

// Whether a service costs something is decided by its product, not by the
// cycle a request names.
func TestFreeOnlyIfTheProductIs(t *testing.T) {
	e := newEnv(t)
	cl := e.client()
	small, big := e.plans()
	svc := e.running(cl, small, "")
	for _, id := range []int64{0, small.ID, big.ID} {
		_, err := e.c.Upgrade(e.ctx, System, UpgradeInput{ServiceID: svc.ID, ProductID: id, Cycle: billing.Free})
		e.refused(err, "no price for this billing cycle")
	}
	_, _, err := e.c.PlaceOrder(e.ctx, System, PlaceOrderInput{ClientID: cl.ID,
		Cart: Cart{Items: []CartItem{{ProductID: small.ID, Cycle: billing.Free}}}})
	e.refused(err, "no price for this billing cycle")
}
