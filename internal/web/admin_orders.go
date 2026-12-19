package web

import (
	"fmt"
	"slices"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) orderAdminRoutes() {
	s.staff("GET /orders", auth.PermOrders, s.adminOrders)
	s.staff("GET /orders/{id}", auth.PermOrders, s.adminOrder)
	s.staff("POST /orders/{id}/accept", auth.PermOrders, func(c *reqCtx) error {
		return c.do(s.core.AcceptOrder(c, c.staff(), c.id("id")), "/admin/orders", "The order has been accepted.")
	})
	s.staff("POST /orders/{id}/cancel", auth.PermOrders, func(c *reqCtx) error {
		return c.do(s.core.CancelOrder(c, c.staff(), c.id("id"), false), "/admin/orders", "The order has been cancelled.")
	})
	s.staff("POST /orders/{id}/fraud", auth.PermOrders, func(c *reqCtx) error {
		return c.do(s.core.CancelOrder(c, c.staff(), c.id("id"), true), "/admin/orders", "The order has been marked as fraud.")
	})

	s.staff("GET /services", auth.PermServices, s.adminServices)
	s.staff("/services/{id}", auth.PermServices, s.adminService)
	s.staff("POST /services/{id}/run", auth.PermServices, s.adminServiceRun)
	s.staff("POST /services/{id}/panel", auth.PermServices, s.adminServicePanel)
	s.staff("POST /services/{id}/reveal", auth.PermServices, s.adminServiceReveal)
	s.staff("GET /cancellations", auth.PermServices, s.adminCancellations)
	s.staff("POST /cancellations/{id}/close", auth.PermServices, func(c *reqCtx) error {
		err := store.CloseCancelRequest(c, s.core.DB, c.id("id"))
		if err == nil {
			s.core.Audit(c, c.staff(), 0, "Dismissed cancellation request %d", c.id("id"))
		}
		return c.do(err, "/admin/cancellations", "The request has been dismissed.")
	})

	s.staff("GET /domains", auth.PermServices, s.adminDomains)
	s.staff("/domains/{id}", auth.PermServices, s.adminDomain)
	s.staff("POST /domains/{id}/run", auth.PermServices, func(c *reqCtx) error {
		return c.told(s.core.RunRegistrar(c, c.staff(), c.id("id"), c.r.PostFormValue("action")), "/admin/domains", "Done.")
	})
	s.staff("POST /domains/{id}/nameservers", auth.PermServices, func(c *reqCtx) error {
		if err := c.r.ParseForm(); err != nil {
			return err
		}
		return c.told(s.core.SetNameservers(c, c.staff(), c.id("id"), c.r.PostForm["ns"]), "/admin/domains", "The nameservers have been changed.")
	})
	s.staff("POST /domains/{id}/lock", auth.PermServices, func(c *reqCtx) error {
		return c.told(s.core.SetDomainLock(c, c.staff(), c.id("id"), c.r.PostFormValue("lock") == "on"), "/admin/domains", "Done.")
	})
	s.staff("POST /domains/{id}/epp", auth.PermServices, func(c *reqCtx) error {
		code, err := s.core.DomainEPPCode(c, c.staff(), c.id("id"))
		if err != nil {
			return c.told(err, "/admin/domains", "")
		}
		return c.render("Transfer code", secretPage(c, "The code authorises a transfer to another registrar.", "Code", code))
	})
}

func (s *Server) adminOrders(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListOrders(c, s.core.DB, c.query("status"), c.queryInt("client"), pg)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Order", "Client", "Placed", "Total", "Invoice", "Status"}}
	for _, o := range rows {
		inv := cell{}
		if o.InvoiceStatus != nil {
			inv = badge(*o.InvoiceStatus)
		}
		t.add(link(o.Number, "/admin/orders/%d", o.ID), link(o.ClientName, "/admin/clients/%d", o.ClientID), text(c.time(o.CreatedAt)),
			amount(c.money(o.Currency, o.Total)), inv, badge(o.Status))
	}
	return c.showList("Orders", listPage{Table: t, Pager: c.pager(n, total),
		Filters: []*field{c.filter("select", "status", "Status", anyOf("All", "pending", "active", "cancelled", "fraud")...)}})
}

type orderView struct {
	Order    store.Order
	Client   store.Client
	Services table
	Domains  table
	Actions  []cell
}

func (s *Server) adminOrder(c *reqCtx) error {
	o, err := store.GetOrder(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	d := orderView{Order: o}
	if d.Client, err = store.GetClient(c, s.core.DB, o.ClientID); err != nil {
		return err
	}
	all := store.Page{Limit: 200}
	svcs, _, err := store.ListServices(c, s.core.DB, store.ServiceFilter{OrderID: o.ID}, all)
	if err != nil {
		return err
	}
	ds, _, err := store.ListDomains(c, s.core.DB, store.DomainFilter{OrderID: o.ID}, all)
	if err != nil {
		return err
	}
	d.Services, d.Domains = c.staffServiceTable(svcs), c.staffDomainTable(ds)
	if o.Status == "pending" {
		d.Actions = append(d.Actions, button("Accept", "/admin/orders/%d/accept", o.ID))
	}
	if o.Status == "pending" || o.Status == "active" {
		d.Actions = append(d.Actions, button("Cancel", "/admin/orders/%d/cancel", o.ID), button("Mark as fraud", "/admin/orders/%d/fraud", o.ID))
	}
	return c.render(c.T("Order %s", o.Number), orderPage(c, d))
}

func (c *reqCtx) staffServiceTable(rows []store.ServiceRow) table {
	t := table{Cols: []string{"Service", "Domain", "Client", "Price", "Next due", "Status"}, Empty: "There are no services."}
	for _, r := range rows {
		t.add(link(r.ProductName, "/admin/services/%d", r.ID), text(r.Domain), link(r.ClientName, "/admin/clients/%d", r.ClientID),
			text(c.recurring(r.Currency, r.FirstAmount, r.RecurringAmount, r.Cycle)), text(day(r.NextDue)), badge(r.Status))
	}
	return t
}

func (c *reqCtx) staffDomainTable(rows []store.DomainRow) table {
	t := table{Cols: []string{"Domain", "Client", "Registrar", "Expires", "Status"}, Empty: "There are no domains."}
	for _, r := range rows {
		t.add(link(r.Name, "/admin/domains/%d", r.ID), link(r.ClientName, "/admin/clients/%d", r.ClientID), text(r.Registrar), text(day(r.ExpiresOn)), badge(r.Status))
	}
	return t
}

func (c *reqCtx) productOptions(none string) ([]option, error) {
	ps, err := store.ListProducts(c, c.s.core.DB, 0)
	return refOptions(ps, none, func(p store.Product) (int64, string) { return p.ID, p.Name }), err
}

func (c *reqCtx) serverOptions(none string) ([]option, error) {
	ss, err := store.ListServers(c, c.s.core.DB)
	return refOptions(ss, none, func(x store.Server) (int64, string) { return x.ID, x.Name }), err
}

var serviceStatuses = []string{core.StatusPending, core.StatusActive, core.StatusSuspended, core.StatusTerminated, core.StatusCancelled, core.StatusFraud}

func (s *Server) adminServices(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListServices(c, s.core.DB, store.ServiceFilter{Status: c.query("status"), ProductID: c.queryInt("product"),
		ServerID: c.queryInt("server"), Search: c.query("q")}, pg)
	if err != nil {
		return err
	}
	products, err := c.productOptions("All")
	if err != nil {
		return err
	}
	servers, err := c.serverOptions("All")
	if err != nil {
		return err
	}
	return c.showList("Services", listPage{Table: c.staffServiceTable(rows), Pager: c.pager(n, total), Filters: []*field{
		c.filter("search", "q", "Domain or username"), c.filter("select", "status", "Status", anyOf("All", serviceStatuses...)...),
		c.filter("select", "product", "Product", products...), c.filter("select", "server", "Server", servers...)}})
}

// staffService is a service as staff see it: the record to edit and the
// commands its module understands.
type staffService struct {
	Service  store.Service
	Client   store.Client
	Product  store.Product
	Form     *form
	Addons   []store.ServiceAddon
	Options  []string
	Usage    *provision.Usage
	Panel    core.PanelFeatures
	Commands []string
}

// serviceUpdate is an edit that changes nothing yet.
func serviceUpdate(v store.Service) core.ServiceUpdate {
	return core.ServiceUpdate{ID: v.ID, ProductID: v.ProductID, ServerID: v.ServerID, Domain: v.Domain, Username: v.Username,
		DedicatedIP: v.DedicatedIP, Status: v.Status, Cycle: v.Cycle, RecurringAmount: v.RecurringAmount, OverdueExempt: v.OverdueExempt, Notes: v.Notes}
}

// domainUpdate is an edit that changes nothing yet.
func domainUpdate(d store.Domain) core.DomainUpdate {
	return core.DomainUpdate{ID: d.ID, Registrar: d.Registrar, Status: d.Status, Years: int(d.Years), AutoRenew: d.AutoRenew,
		IDProtection: d.IDProtection, DNSMgmt: d.DNSManagement, Notes: d.Notes}
}

func (s *Server) adminService(c *reqCtx) error {
	svc, err := store.GetService(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, svc.Currency)
	if err != nil {
		return err
	}
	products, err := c.productOptions("")
	if err != nil {
		return err
	}
	servers, err := c.serverOptions("None")
	if err != nil {
		return err
	}
	u := serviceUpdate(svc)
	due, cycle := svc.NextDue, string(svc.Cycle)
	f := c.form("Save")
	f.Intro = "Saving changes this record only. Use the commands to change the account on the server."
	f.Ref("product", "Product", &u.ProductID, products)
	f.OptRef("server", "Server", &u.ServerID, servers)
	f.Text("domain", "Domain", &u.Domain)
	f.Text("username", "Username", &u.Username)
	f.Password("password", "Password", &u.Password).Complete("off").Hint("Leave empty to keep the current one.")
	f.Text("ip", "Dedicated IP address", &u.DedicatedIP)
	f.Select("status", "Status", &u.Status, choices(serviceStatuses...))
	f.Select("cycle", "Billing cycle", &cycle, cycleOptions(append([]billing.Cycle{billing.Free}, sellableCycles...)...))
	f.Money("recurring", "Recurring amount", &u.RecurringAmount, int(cur.Decimals))
	f.Date("next_due", "Next due", &due)
	f.Bool("overdue_exempt", "Never suspend for late payment", &u.OverdueExempt)
	f.Area("notes", "Notes", &u.Notes).Hint("Only staff see this.")
	if f.Valid() {
		u.Cycle = billing.Cycle(cycle)
		if due != svc.NextDue && !due.IsZero() {
			u.NextDue = due.String()
		}
		err := s.core.UpdateService(c, c.staff(), u)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/services/%d", svc.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	d := staffService{Service: svc, Form: f, Commands: serviceCommands(svc.Status)}
	if d.Client, err = store.GetClient(c, s.core.DB, svc.ClientID); err != nil {
		return err
	}
	if d.Product, err = store.GetProduct(c, s.core.DB, svc.ProductID); err != nil {
		return err
	}
	if d.Addons, err = store.ListServiceAddons(c, s.core.DB, svc.ID); err != nil {
		return err
	}
	if d.Options, err = s.core.DescribeOptions(c, svc); err != nil {
		return err
	}
	d.Panel = s.core.Panel(svc, d.Product)
	d.Usage = s.usage(c, svc, d.Panel)
	return c.render(d.Product.Name+" "+svc.Domain, staffServicePage(c, d))
}

// serviceCommands lists the module actions that make sense in a status.
func serviceCommands(status string) []string {
	switch status {
	case core.StatusPending:
		return []string{core.ActCreate}
	case core.StatusActive:
		return []string{core.ActSuspend, core.ActTerminate, core.ActChangePackage, core.ActChangePassword}
	case core.StatusSuspended:
		return []string{core.ActUnsuspend, core.ActTerminate}
	}
	return nil
}

var commandLabels = map[string]string{core.ActCreate: "Create", core.ActSuspend: "Suspend", core.ActUnsuspend: "Unsuspend",
	core.ActTerminate: "Terminate", core.ActChangePackage: "Apply package", core.ActChangePassword: "Apply password"}

func (s *Server) adminServiceRun(c *reqCtx) error {
	svc, err := store.GetService(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	action := c.r.PostFormValue("action")
	if !slices.Contains(serviceCommands(svc.Status), action) {
		return core.Userf("that command does not apply to a service that is %s", svc.Status)
	}
	reason := c.r.PostFormValue("reason")
	if action == core.ActSuspend && reason == "" {
		reason = "Suspended by staff"
	}
	return c.told(s.core.RunModule(c, c.staff(), svc.ID, action, reason), "/admin/services", "Done.")
}

func (s *Server) adminServicePanel(c *reqCtx) error {
	u, err := s.core.ServiceLoginURL(c, c.staff(), c.id("id"))
	if err != nil {
		return c.told(err, "/admin/services", "")
	}
	return c.redirect("%s", u)
}

func (s *Server) adminServiceReveal(c *reqCtx) error {
	svc, err := store.GetService(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	pw, err := s.core.ServicePassword(svc)
	if err != nil {
		return err
	}
	s.core.Audit(c, c.staff(), svc.ClientID, "Looked up the password of service %d", svc.ID)
	return c.render("Account password", secretPage(c, "Looking this up has been logged.", fmt.Sprintf("%s (%s)", svc.Username, svc.Domain), pw))
}

func (s *Server) adminCancellations(c *reqCtx) error {
	rows, err := store.ListCancelRequests(c, s.core.DB)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Service", "Client", "When", "Reason", "Requested", ""}, Empty: "There are no open requests."}
	for _, r := range rows {
		when := c.T("Immediately")
		if r.Kind == "end_of_period" {
			when = day(r.NextDue)
		}
		t.add(link(r.ProductName+" "+r.Domain, "/admin/services/%d", r.ServiceID), link(r.ClientName, "/admin/clients/%d", r.ClientID),
			text(when), text(r.Reason), text(c.time(r.CreatedAt)), button("Dismiss", "/admin/cancellations/%d/close", r.ID))
	}
	return c.showList("Cancellations", listPage{Table: t, Intro: "Services end by themselves at the requested time. Dismiss a request when the client changes their mind."})
}

var domainStatuses = []string{core.DomainPending, core.DomainPendingTransfer, core.DomainActive, "grace", "redemption", core.DomainExpired,
	core.DomainCancelled, core.DomainTransferredAway, "fraud"}

func (c *reqCtx) registrarOptions(none string) []option {
	out := []option{{Label: none}}
	for name, r := range c.s.core.Registrars {
		out = append(out, option{Value: name, Label: r.Label()})
	}
	sortOptions(out[1:])
	return out
}

func (s *Server) adminDomains(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListDomains(c, s.core.DB, store.DomainFilter{Status: c.query("status"), Search: c.query("q")}, pg)
	if err != nil {
		return err
	}
	return c.showList("Domains", listPage{Table: c.staffDomainTable(rows), Pager: c.pager(n, total),
		Filters: []*field{c.filter("search", "q", "Name"), c.filter("select", "status", "Status", anyOf("All", domainStatuses...)...)}})
}

type staffDomain struct {
	Domain store.Domain
	Client store.Client
	Form   *form
}

func (s *Server) adminDomain(c *reqCtx) error {
	d, err := store.GetDomain(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	u := domainUpdate(d)
	expires, due := d.ExpiresOn, d.NextDue
	f := c.form("Save")
	f.Intro = "Saving changes this record only. Use the commands to talk to the registrar."
	f.Select("registrar", "Registrar", &u.Registrar, c.registrarOptions("None"))
	f.Select("status", "Status", &u.Status, choices(domainStatuses...))
	number(f, "years", "Renewal period in years", &u.Years).Req()
	f.Date("expires", "Expires", &expires)
	f.Date("next_due", "Next due", &due)
	f.Bool("auto_renew", "Renews automatically", &u.AutoRenew)
	f.Bool("id_protection", "Contact details hidden", &u.IDProtection)
	f.Bool("dns_management", "DNS management", &u.DNSMgmt)
	f.Area("notes", "Notes", &u.Notes).Hint("Only staff see this.")
	if f.Valid() {
		if expires != d.ExpiresOn && !expires.IsZero() {
			u.ExpiresOn = expires.String()
		}
		if due != d.NextDue && !due.IsZero() {
			u.NextDue = due.String()
		}
		err := s.core.UpdateDomain(c, c.staff(), u)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/domains/%d", d.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	cl, err := store.GetClient(c, s.core.DB, d.ClientID)
	if err != nil {
		return err
	}
	return c.render(d.Name, staffDomainPage(c, staffDomain{d, cl, f}))
}

// registrarCommands lists the registrar actions that make sense in a
// status, with their labels.
func registrarCommands(d store.Domain) []option {
	switch d.Status {
	case core.DomainPending:
		if d.Kind == "transfer" {
			return []option{{Value: core.RegTransfer, Label: "Start transfer"}}
		}
		return []option{{Value: core.RegRegister, Label: "Register"}}
	case core.DomainCancelled, core.DomainTransferredAway, "fraud":
		return nil
	}
	return []option{{Value: core.RegSync, Label: "Synchronise"}, {Value: core.RegRenew, Label: "Renew now"}}
}
