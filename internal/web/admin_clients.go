package web

import (
	"slices"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) clientAdminRoutes() {
	s.staff("GET /clients", auth.PermClients, s.adminClients)
	s.staff("/clients/new", auth.PermClients, s.adminClientNew)
	s.staff("/clients/message", auth.PermClients, s.adminMessage)
	s.staff("GET /clients/{id}", auth.PermClients, s.adminClient)
	s.staff("/clients/{id}/edit", auth.PermClients, s.adminClientEdit)
	s.staff("POST /clients/{id}/login", auth.PermClients, s.adminClientLogin)
	s.staff("POST /clients/{id}/reset", auth.PermClients, s.adminClientReset)
	s.staff("POST /clients/{id}/two-factor-off", auth.PermClients, s.adminClientTOTPOff)
	s.staff("/clients/{id}/credit", auth.PermBilling, s.adminClientCredit)
	s.staff("/clients/{id}/contacts/{contact}", auth.PermClients, s.adminContact)
	s.staff("POST /clients/{id}/contacts/{contact}/delete", auth.PermClients, s.adminContactDelete)
	s.staff("GET /clients/{id}/log", auth.PermClients, s.adminClientLog)
	s.staff("GET /clients/{id}/emails", auth.PermClients, s.adminClientEmails)
}

func (c *reqCtx) clientTable(rows []store.ClientRow) table {
	t := table{Cols: []string{"Client", "Company", "E-mail", "Services", "Since", "Status"}, Empty: "No client matches."}
	for _, r := range rows {
		t.add(link(r.Name(), "/admin/clients/%d", r.ID), text(r.Company), text(r.Email), num(r.Services), text(c.time(r.CreatedAt)), badge(r.Status))
	}
	return t
}

func (c *reqCtx) groupOptions(none string) ([]option, error) {
	gs, err := store.ListClientGroups(c, c.s.core.DB)
	return refOptions(gs, none, func(g store.ClientGroup) (int64, string) { return g.ID, g.Name }), err
}

func (s *Server) adminClients(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListClients(c, s.core.DB, store.ClientFilter{Search: c.query("q"), Status: c.query("status"), GroupID: c.queryInt("group")}, pg)
	if err != nil {
		return err
	}
	groups, err := c.groupOptions("All")
	if err != nil {
		return err
	}
	return c.showList("Clients", listPage{
		Actions: []cell{{Text: "Add a client", Href: "/admin/clients/new"}, {Text: "Write to clients", Href: "/admin/clients/message"}},
		Filters: []*field{c.filter("search", "q", "Search"), c.filter("select", "status", "Status", anyOf("All", "active", "inactive", "closed")...),
			c.filter("select", "group", "Group", groups...)},
		Table: c.clientTable(rows), Pager: c.pager(n, total)})
}

func (s *Server) adminClientNew(c *reqCtx) error {
	var in core.ClientInput
	if cs := c.currencies(); len(cs) > 0 {
		in.Currency = cs[0].Code
	}
	f := c.form("Create account")
	f.profile(&in)
	f.Select("currency", "Currency", &in.Currency, currencyOptions(c.currencies()))
	f.Password("password", "Password", &in.Password).Complete("new-password").Hint("Leave empty to let the client choose one by resetting it.")
	if f.Valid() {
		cl, err := s.core.Register(c, c.staff(), in)
		if err == nil {
			return c.redirect("/admin/clients/%d", cl.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Add a client", f)
}

type clientView struct {
	Client   store.Client
	Group    string
	Contacts table
	Sections []searchResult
	Actions  []cell
}

func (s *Server) adminClient(c *reqCtx) error {
	cl, err := store.GetClient(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	d := clientView{Client: cl}
	if cl.GroupID != nil {
		g, err := store.GetClientGroup(c, s.core.DB, *cl.GroupID)
		if err != nil {
			return err
		}
		d.Group = g.Name
	}
	cs, err := store.ListContacts(c, s.core.DB, cl.ID)
	if err != nil {
		return err
	}
	d.Contacts = contactTable(cs, "/admin/clients/"+itoa(cl.ID)+"/contacts/%d")

	few := store.Page{Limit: 10}
	d.Actions = []cell{{Text: "Edit", Href: urlf("/admin/clients/%d/edit", cl.ID)}, button("Sign in as client", "/admin/clients/%d/login", cl.ID)}
	if c.can(auth.PermBilling) {
		d.Actions = append(d.Actions, cell{Text: "Credit", Href: urlf("/admin/clients/%d/credit", cl.ID)},
			cell{Text: "New invoice", Href: urlf("/admin/invoices/new?client=%d", cl.ID)},
			cell{Text: "New quote", Href: urlf("/admin/quotes/new?client=%d", cl.ID)})
		rows, _, err := store.ListInvoices(c, s.core.DB, store.InvoiceFilter{ClientID: cl.ID}, few)
		if err != nil {
			return err
		}
		d.Sections = append(d.Sections, searchResult{"Invoices", c.staffInvoiceTable(rows)})
	}
	if c.can(auth.PermServices) {
		svcs, _, err := store.ListServices(c, s.core.DB, store.ServiceFilter{ClientID: cl.ID}, store.Page{Limit: 100})
		if err != nil {
			return err
		}
		ds, _, err := store.ListDomains(c, s.core.DB, store.DomainFilter{ClientID: cl.ID}, store.Page{Limit: 100})
		if err != nil {
			return err
		}
		d.Sections = append(d.Sections, searchResult{"Services", c.staffServiceTable(svcs)}, searchResult{"Domains", c.staffDomainTable(ds)})
	}
	if c.can(auth.PermSupport) {
		d.Actions = append(d.Actions, cell{Text: "Open a ticket", Href: urlf("/admin/tickets/new?client=%d", cl.ID)})
		rows, _, err := store.ListTickets(c, s.core.DB, store.TicketFilter{ClientID: cl.ID}, few)
		if err != nil {
			return err
		}
		d.Sections = append(d.Sections, searchResult{"Tickets", c.staffTicketTable(rows)})
	}
	d.Actions = append(d.Actions, button("Send password reset", "/admin/clients/%d/reset", cl.ID))
	if cl.TOTPSecret != "" {
		d.Actions = append(d.Actions, button("Turn off two-factor login", "/admin/clients/%d/two-factor-off", cl.ID))
	}
	d.Actions = append(d.Actions, cell{Text: "Messages", Href: urlf("/admin/clients/%d/emails", cl.ID)}, cell{Text: "Activity", Href: urlf("/admin/clients/%d/log", cl.ID)})
	return c.render(cl.Name(), clientPage(c, d))
}

func (s *Server) adminClientEdit(c *reqCtx) error {
	cl, err := store.GetClient(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	in, was := clientInput(cl), cl.Status
	groups, err := c.groupOptions("None")
	if err != nil {
		return err
	}
	// Closing an account needs a permission of its own.
	statuses := []string{"active", "inactive", "closed"}
	if !c.can(auth.PermClientsDelete) && was != "closed" {
		statuses = statuses[:2]
	}
	f := c.form("Save")
	f.profile(&in)
	f.Select("currency", "Currency", &in.Currency, currencyOptions(c.currencies()))
	f.Bool("marketing", "Receives news and offers", &in.MarketingOptIn)
	f.Section("For staff")
	f.Select("status", "Status", &cl.Status, choices(statuses...))
	f.OptRef("group", "Client group", &cl.GroupID, groups)
	f.Bool("tax_exempt", "Exempt from tax", &cl.TaxExempt)
	f.Bool("late_fee_exempt", "Exempt from late fees", &cl.LateFeeExempt)
	f.Bool("overdue_exempt", "Never suspend for late payment", &cl.OverdueExempt)
	f.Area("notes", "Notes", &cl.Notes).Hint("Only staff see this.")
	if f.Valid() {
		err := s.core.UpdateClient(c, c.staff(), cl.ID, in, &cl)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/clients/%d", cl.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Edit client", f)
}

// adminClientLogin opens the client area as the client. The session keeps
// the staff identity, so everything done there is logged under it.
func (s *Server) adminClientLogin(c *reqCtx) error {
	cl, err := store.GetClient(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	s.sessions.Remove(c, keyContact)
	s.sessions.Remove(c, keyCart)
	s.sessions.Put(c, keyClient, cl.ID)
	s.sessions.Put(c, keyStamp, stampStaff)
	s.core.Audit(c, c.staff(), cl.ID, "Signed in to the client area as %s", cl.Email)
	return c.redirect("/")
}

func (s *Server) adminClientReset(c *reqCtx) error {
	cl, err := store.GetClient(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	err = s.core.RequestPasswordReset(c, cl.Email)
	s.core.Audit(c, c.staff(), cl.ID, "Sent a password reset link")
	return c.do(err, "/admin/clients", "The client will receive a link to set a new password.")
}

func (s *Server) adminClientTOTPOff(c *reqCtx) error {
	err := s.core.SetTOTP(c, c.staff(), "client", c.id("id"), "", "")
	return c.do(err, "/admin/clients", "Two-factor login is off.")
}

func (s *Server) adminClientCredit(c *reqCtx) error {
	cl, err := store.GetClient(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, cl.Currency)
	if err != nil {
		return err
	}
	var amount money.Amount
	var desc string
	f := c.form("Adjust credit")
	f.Intro = "A positive amount adds credit, a negative one removes it."
	f.Money("amount", "Amount", &amount, int(cur.Decimals)).Req()
	f.Text("description", "Reason", &desc).Req().Hint("The client sees this.")
	if f.Valid() {
		err := s.core.AdjustCredit(c, c.staff(), cl.ID, amount, desc)
		if err == nil {
			c.flash("The credit has been adjusted.")
			return c.redirect("/admin/clients/%d", cl.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	t, err := c.creditTable(cl.ID, cur)
	if err != nil {
		return err
	}
	return c.render(c.T("Credit of %s", cl.Name()), creditPage(c, cl, f, t))
}

func (s *Server) adminContact(c *reqCtx) error {
	id := c.id("id")
	if _, err := store.GetClient(c, s.core.DB, id); err != nil {
		return err
	}
	return c.editContact(c.staff(), id, c.id("contact"), urlf("/admin/clients/%d", id), urlf("/admin/clients/%d/contacts/%d/delete", id, c.id("contact")))
}

func (s *Server) adminContactDelete(c *reqCtx) error {
	id := c.id("id")
	if err := store.DeleteContact(c, s.core.DB, id, c.id("contact")); err != nil {
		return err
	}
	s.core.Audit(c, c.staff(), id, "Deleted contact %d", c.id("contact"))
	c.flash("The contact has been deleted.")
	return c.redirect("/admin/clients/%d", id)
}

func (c *reqCtx) activityTable(as []store.Activity) table {
	t := table{Cols: []string{"Time", "Who", "What", "Address"}}
	for _, a := range as {
		t.add(text(c.time(a.CreatedAt)), text(a.Actor), text(a.Message), text(a.IP))
	}
	return t
}

func (s *Server) adminClientLog(c *reqCtx) error {
	pg, n := c.paged()
	as, err := store.ListActivity(c, s.core.DB, c.id("id"), pg)
	if err != nil {
		return err
	}
	return c.showList("Activity", listPage{Table: c.activityTable(as), Pager: c.openPager(n, len(as))})
}

func (c *reqCtx) emailTable(es []store.EmailLog) table {
	t := table{Cols: []string{"Subject", "Recipient", "Sent", "Problem"}}
	for _, e := range es {
		t.add(link(e.Subject, "/admin/emails/%d", e.ID), text(e.Recipient), text(c.time(e.CreatedAt)), text(e.Error))
	}
	return t
}

func (s *Server) adminClientEmails(c *reqCtx) error {
	pg, n := c.paged()
	es, err := store.ListEmailLog(c, s.core.DB, c.id("id"), pg)
	if err != nil {
		return err
	}
	return c.showList("Messages", listPage{Table: c.emailTable(es), Pager: c.openPager(n, len(es))})
}

// adminMessage writes to one client (?client=N) or to a chosen audience.
func (s *Server) adminMessage(c *reqCtx) error {
	var subject, body string
	var to store.Audience
	one := c.queryInt("client")
	f := c.form("Send")
	if one == 0 {
		groups, err := c.groupOptions("All clients")
		if err != nil {
			return err
		}
		products, err := c.productOptions("Any product")
		if err != nil {
			return err
		}
		servers, err := c.serverOptions("Any server")
		if err != nil {
			return err
		}
		f.Intro = "Every active client matching all conditions receives a copy of their own."
		f.Ref("group", "Group", &to.GroupID, groups)
		f.Ref("product", "Using product", &to.ProductID, products)
		f.Ref("server", "On server", &to.ServerID, servers)
		f.Bool("opted_in", "Only clients who agreed to news and offers", &to.OptedIn).Hint("Required by law in many places for anything promotional.")
	}
	f.Text("subject", "Subject", &subject).Req()
	f.Area("message", "Message", &body).Req()
	if f.Valid() {
		ids := []int64{one}
		if one == 0 {
			var err error
			if ids, err = store.AudienceIDs(c, s.core.DB, to); err != nil {
				return err
			}
		}
		err := s.core.SendMessage(c, c.staff(), slices.Compact(ids), subject, body)
		if err == nil {
			c.flash("The message is on its way to %d clients.", len(ids))
			return c.redirect("/admin/clients")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Write to clients", f)
}
