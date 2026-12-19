package web

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) services(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListServices(c, s.core.DB, store.ServiceFilter{ClientID: c.client.ID}, pg)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Service", "Domain", "Price", "Next due", "Status"}, Empty: "You have no services yet."}
	for _, r := range rows {
		t.add(link(r.ProductName, "/services/%d", r.ID), text(r.Domain), text(c.recurring(r.Currency, r.FirstAmount, r.RecurringAmount, r.Cycle)), text(day(r.NextDue)), badge(r.Status))
	}
	return c.showList("Services", listPage{Actions: []cell{{Text: "Order a new service", Href: "/store"}}, Table: t, Pager: c.pager(n, total)})
}

func (c *reqCtx) ownService() (store.Service, error) {
	v, err := store.GetService(c, c.s.core.DB, c.id("id"))
	return owned(c, v.ClientID, v, err)
}

type serviceView struct {
	Service store.Service
	Product store.Product
	Server  *store.Server
	Addons  []store.ServiceAddon
	Options []string
	Panel   core.PanelFeatures
	Usage   *provision.Usage
	Cancel  *store.CancelRequest

	// What can be changed from here.
	Change, ChangeOptions, MoreAddons bool
}

func (s *Server) service(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	d := serviceView{Service: svc}
	if d.Product, err = store.GetProduct(c, s.core.DB, svc.ProductID); err != nil {
		return err
	}
	if svc.ServerID != nil {
		srv, err := store.GetServer(c, s.core.DB, *svc.ServerID)
		if err != nil {
			return err
		}
		d.Server = &srv
	}
	if d.Addons, err = store.ListServiceAddons(c, s.core.DB, svc.ID); err != nil {
		return err
	}
	if d.Options, err = s.core.DescribeOptions(c, svc); err != nil {
		return err
	}
	d.Panel = s.core.Panel(svc, d.Product)
	d.Usage = s.usage(c, svc, d.Panel)
	if cr, err := store.OpenCancelRequest(c, s.core.DB, svc.ID); err == nil {
		d.Cancel = &cr
	} else if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	if svc.Status == core.StatusActive && c.may(auth.ContactOrders) {
		opts, err := store.ProductOptions(c, s.core.DB, svc.ProductID)
		if err != nil {
			return err
		}
		addons, err := store.AddonsForProduct(c, s.core.DB, svc.ProductID)
		if err != nil {
			return err
		}
		d.Change, d.ChangeOptions, d.MoreAddons = true, len(opts) > 0, len(addons) > 0
	}
	return c.render(d.Product.Name, servicePage(c, d))
}

// usage asks the panel for resource usage, but not for long: the page is
// useful without it.
func (s *Server) usage(c *reqCtx, svc store.Service, p core.PanelFeatures) *provision.Usage {
	if !p.Usage {
		return nil
	}
	short, cancel := context.WithTimeout(c, 4*time.Second)
	defer cancel()
	u, err := s.core.ServiceUsage(short, svc.ID)
	if err != nil {
		s.log.Warn("usage", "service", svc.ID, "err", err)
		return nil
	}
	return &u
}

func (s *Server) servicePassword(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	err = s.core.ChangeServicePassword(c, c.actor(), svc.ID, c.r.PostFormValue("password"))
	return c.do(err, "/services", "The password has been changed.")
}

func (s *Server) servicePanel(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	u, err := s.core.ServiceLoginURL(c, c.actor(), svc.ID)
	if err != nil {
		return c.do(err, "/services", "")
	}
	return c.redirect("%s", u)
}

func (s *Server) serviceCancel(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	if !s.core.Settings().ClientCanCancel {
		return core.ErrForbidden
	}
	when, reason := "end", ""
	f := c.form("Request cancellation")
	f.Intro = "Your data is deleted when the service ends. Please download what you want to keep first."
	f.Select("when", "When", &when, []option{{Value: "end", Label: "At the end of the paid period"}, {Value: "now", Label: "Immediately"}})
	f.Area("reason", "Why are you leaving?", &reason)
	if f.Valid() {
		err := s.core.RequestCancellation(c, c.actor(), core.CancelRequestInput{ServiceID: svc.ID, Immediate: when == "now", Reason: reason})
		if err == nil {
			c.flash("Your cancellation request has been recorded.")
			return c.redirect("/services/%d", svc.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Cancel service", f)
}

// planOffer is a plan with the prices it can be had for.
type planOffer struct {
	Product store.Product
	Quotes  []core.UpgradeQuote
}

// serviceUpgrade shows the plans and billing cycles a service can change to.
func (s *Server) serviceUpgrade(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	home := urlf("/services/%d", svc.ID)
	if c.post() {
		return c.upgraded(home, core.UpgradeInput{ServiceID: svc.ID, ProductID: c.formInt("product"), Cycle: billing.Cycle(c.r.PostFormValue("cycle"))})
	}
	quotes, err := s.core.UpgradeOffers(c, svc.ID)
	if err != nil {
		return c.do(err, home, "")
	}
	var plans []planOffer
	for _, q := range quotes {
		if n := len(plans); n == 0 || plans[n-1].Product.ID != q.Product.ID {
			plans = append(plans, planOffer{Product: q.Product})
		}
		last := &plans[len(plans)-1]
		last.Quotes = append(last.Quotes, q)
	}
	cur, err := store.GetProduct(c, s.core.DB, svc.ProductID)
	if err != nil {
		return err
	}
	return c.render("Change plan", upgradePage(c, cur, plans))
}

// upgraded orders a change and shows the bill for it, if there is one.
func (c *reqCtx) upgraded(home string, in core.UpgradeInput) error {
	inv, err := c.s.core.Upgrade(c, c.actor(), in)
	if err != nil || inv == nil {
		return c.do(err, home, "The change is being applied.")
	}
	if inv.Status == core.InvoicePaid {
		c.flash("The change is being applied.")
	} else {
		c.flash("The change is applied as soon as this invoice is paid.")
	}
	return c.redirect("/invoices/%d", inv.ID)
}

type optionChange struct {
	Service store.Service
	Options []shownOption
	Quote   *core.UpgradeQuote // set once the client has asked for the price
	Error   string
}

// price identifies what was shown, so that nobody orders at a price they
// have not seen.
func (o optionChange) price() string { return fmt.Sprintf("%d/%d", o.Quote.Due, o.Quote.Recurring) }

// serviceOptions changes the options of a service: the first click shows
// the price, the second orders.
func (s *Server) serviceOptions(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	opts, err := store.ProductOptions(c, s.core.DB, svc.ProductID)
	if err != nil {
		return err
	}
	d := optionChange{Service: svc}
	if d.Options, err = c.chooseOptions(opts, svc.Currency, svc.Cycle, svc.Config); err != nil {
		return err
	}
	if c.post() {
		in := core.UpgradeInput{ServiceID: svc.ID, Cycle: svc.Cycle, Options: map[string]int64{}}
		for _, o := range d.Options {
			in.Options[strconv.FormatInt(o.ID, 10)] = o.Chosen
		}
		q, err := s.core.QuoteUpgrade(c, in)
		var ue *core.UserError
		switch {
		case errors.As(err, &ue):
			d.Error = sentence(ue.Msg)
			c.status = http.StatusUnprocessableEntity
		case err != nil:
			return err
		default:
			d.Quote = &q
			if c.r.PostFormValue("order") == d.price() {
				return c.upgraded(urlf("/services/%d", svc.ID), in)
			}
		}
	}
	return c.render("Change options", optionsPage(c, d))
}

// serviceAddons orders an add-on for a running service.
func (s *Server) serviceAddons(c *reqCtx) error {
	svc, err := c.ownService()
	if err != nil {
		return err
	}
	home := urlf("/services/%d", svc.ID)
	if c.post() {
		inv, err := s.core.OrderAddon(c, c.actor(), svc.ID, c.formInt("addon"))
		if err != nil {
			return c.do(err, home, "")
		}
		return c.redirect("/invoices/%d", inv.ID)
	}
	offers, err := s.core.AddonOffers(c, svc.ID)
	if err != nil {
		return c.do(err, home, "")
	}
	return c.render("Add-ons", addonsPage(c, svc, offers))
}

func (s *Server) domains(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListDomains(c, s.core.DB, store.DomainFilter{ClientID: c.client.ID}, pg)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Domain", "Registered", "Expires", "Renews automatically", "Status"}, Empty: "You have no domains yet."}
	for _, r := range rows {
		auto := yes(r.AutoRenew)
		auto.Text = c.T(auto.Text)
		t.add(link(r.Name, "/domains/%d", r.ID), text(day(r.RegisteredOn)), text(day(r.ExpiresOn)), auto, badge(r.Status))
	}
	return c.showList("Domains", listPage{Actions: []cell{{Text: "Find a domain", Href: "/domain-search"}}, Table: t, Pager: c.pager(n, total)})
}

func (c *reqCtx) ownDomain() (store.Domain, error) {
	v, err := store.GetDomain(c, c.s.core.DB, c.id("id"))
	return owned(c, v.ClientID, v, err)
}

func (s *Server) domain(c *reqCtx) error {
	d, err := c.ownDomain()
	if err != nil {
		return err
	}
	return c.render(d.Name, domainPage(c, d))
}

func (s *Server) domainNameservers(c *reqCtx) error {
	d, err := c.ownDomain()
	if err != nil {
		return err
	}
	if err := c.r.ParseForm(); err != nil {
		return err
	}
	err = s.core.SetNameservers(c, c.actor(), d.ID, c.r.PostForm["ns"])
	return c.do(err, "/domains", "The nameservers have been changed. It can take a day until everyone sees it.")
}

func (s *Server) domainLock(c *reqCtx) error {
	d, err := c.ownDomain()
	if err != nil {
		return err
	}
	on := c.r.PostFormValue("lock") == "on"
	err = s.core.SetDomainLock(c, c.actor(), d.ID, on)
	if on {
		return c.do(err, "/domains", "The domain is locked against transfer.")
	}
	return c.do(err, "/domains", "The domain is unlocked and can be transferred.")
}

func (s *Server) domainEPP(c *reqCtx) error {
	d, err := c.ownDomain()
	if err != nil {
		return err
	}
	code, err := s.core.DomainEPPCode(c, c.actor(), d.ID)
	if err != nil {
		return c.do(err, "/domains", "")
	}
	// Shown once, on this page only: it never enters the session.
	return c.render("Transfer code", secretPage(c, "Give this code to your new registrar.", d.Name, code))
}

func (s *Server) domainRenewal(c *reqCtx) error {
	d, err := c.ownDomain()
	if err != nil {
		return err
	}
	on := c.r.PostFormValue("auto") == "on"
	err = s.core.SetAutoRenew(c, c.actor(), d.ID, on)
	if on {
		return c.do(err, "/domains", "The domain will be renewed automatically.")
	}
	return c.do(err, "/domains", "The domain will not be renewed and expires at the end of its period.")
}

func usageText(c *reqCtx, used, limit int64) string {
	if limit <= 0 {
		return c.T("%s used", byteSize(used<<20))
	}
	return c.T("%s of %s used", byteSize(used<<20), byteSize(limit<<20))
}

func serviceAddonTable(c *reqCtx, as []store.ServiceAddon) table {
	t := table{Cols: []string{"Add-on", "Price", "Next due", "Status"}}
	for _, a := range as {
		t.add(text(a.Name), text(c.recurring(a.Currency, a.FirstAmount, a.RecurringAmount, a.Cycle)), text(day(a.NextDue)), badge(a.Status))
	}
	return t
}

// recurring words a price together with its billing cycle.
func (c *reqCtx) recurring(cur string, first, each money.Amount, cy billing.Cycle) string {
	if !cy.Recurring() {
		return c.money(cur, first)
	}
	return c.money(cur, each) + " " + c.T(cy.Label())
}

// upgradeCost says what a change costs or returns right away.
func upgradeCost(c *reqCtx, q core.UpgradeQuote) string {
	now := c.money(q.Service.Currency, money.Max(q.Due, -q.Due))
	switch {
	case q.Due > 0 && q.Cycle != q.Service.Cycle && q.Cycle.Recurring():
		return c.T("You pay %s now; the first period starts today.", now)
	case q.Due > 0 && q.Cycle.Recurring():
		return c.T("You pay %s now for the rest of the current period.", now)
	case q.Due > 0:
		return c.T("You pay %s now.", now)
	case q.Due < 0:
		return c.T("You receive %s of credit for what you have already paid.", now)
	}
	return c.T("The new price applies from the next renewal.")
}

// fiveNameservers pads a domain's nameservers to the five a form offers.
func fiveNameservers(d store.Domain) []string {
	return append(slices.Clone(d.Nameservers), make([]string, max(0, 5-len(d.Nameservers)))...)
}

func renewalPrice(c *reqCtx, d store.Domain) string {
	return c.money(d.Currency, d.RecurringAmount) + " / " + c.T("%d year(s)", d.Years)
}
