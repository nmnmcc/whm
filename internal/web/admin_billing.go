package web

import (
	"fmt"
	"slices"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) billingAdminRoutes() {
	s.staff("GET /invoices", auth.PermBilling, s.adminInvoices)
	s.staff("/invoices/new", auth.PermBilling, s.adminInvoiceNew)
	s.staff("GET /invoices/{id}", auth.PermBilling, s.adminInvoice)
	s.staff("/invoices/{id}/edit", auth.PermBilling, s.adminInvoiceEdit)
	s.staff("/invoices/{id}/payment", auth.PermBilling, s.adminInvoicePayment)
	s.staff("GET /invoices/{id}/pdf", auth.PermBilling, func(c *reqCtx) error {
		inv, err := store.GetInvoice(c, s.core.DB, c.id("id"))
		if err != nil {
			return err
		}
		return c.sendPDF(inv)
	})
	s.staff("POST /invoices/{id}/publish", auth.PermBilling, func(c *reqCtx) error {
		return c.do(s.core.PublishInvoice(c, c.staff(), c.id("id"), true), "/admin/invoices", "The invoice has been sent.")
	})
	s.staff("POST /invoices/{id}/cancel", auth.PermBilling, func(c *reqCtx) error {
		return c.do(s.core.CancelInvoice(c, c.staff(), c.id("id")), "/admin/invoices", "The invoice has been cancelled.")
	})
	s.staff("POST /invoices/{id}/credit", auth.PermBilling, s.adminInvoiceCredit)
	s.staff("POST /invoices/{id}/capture", auth.PermBilling, func(c *reqCtx) error {
		return c.told(s.core.Capture(c, c.staff(), c.id("id")), "/admin/invoices", "The stored payment method has been tried. The payments below show the result.")
	})
	s.staff("GET /transactions", auth.PermBilling, s.adminTransactions)
	s.staff("/transactions/{id}/refund", auth.PermRefunds, s.adminRefund)

	s.staff("GET /quotes", auth.PermBilling, s.adminQuotes)
	s.staff("/quotes/{id}", auth.PermBilling, s.adminQuote) // also "new"
	s.staff("POST /quotes/{id}/send", auth.PermBilling, func(c *reqCtx) error {
		return c.do(s.core.SendQuote(c, c.staff(), c.id("id")), "/admin/quotes", "The quote has been sent.")
	})
	s.staff("POST /quotes/{id}/delete", auth.PermBilling, func(c *reqCtx) error {
		err := s.core.Change(c, c.staff(), func(q db.Q) error { return store.DeleteQuote(c, q, c.id("id")) }, "Deleted quote %d", c.id("id"))
		if err != nil {
			return c.do(err, "/admin/quotes", "")
		}
		c.flash("Deleted.")
		return c.redirect("/admin/quotes")
	})

	s.staff("GET /affiliates", auth.PermBilling, s.adminAffiliates)
	s.staff("/affiliates/{id}", auth.PermBilling, s.adminAffiliate)
	s.staff("POST /affiliates/{id}/payout", auth.PermBilling, func(c *reqCtx) error {
		return c.do(s.core.AffiliatePayout(c, c.staff(), c.id("id")), "/admin/affiliates", "The commission has been moved to the client's credit.")
	})
}

func (c *reqCtx) staffInvoiceTable(rows []store.InvoiceRow) table {
	t := table{Cols: []string{"Invoice", "Client", "Issued", "Due", "Total", "Status"}, Empty: "There are no invoices."}
	for _, r := range rows {
		t.add(link(r.Ref(), "/admin/invoices/%d", r.ID), link(r.ClientName, "/admin/clients/%d", r.ClientID), text(day(r.IssuedOn)), text(day(r.DueOn)),
			amount(c.money(r.Currency, r.Total)), invoiceBadge(r.Invoice, c.s.core.Today()))
	}
	return t
}

func (s *Server) adminInvoices(c *reqCtx) error {
	pg, n := c.paged()
	f := store.InvoiceFilter{Status: c.query("status"), Search: c.query("q"), Today: s.core.Today()}
	if f.Status == "overdue" {
		f.Status, f.Overdue = "", true
	}
	rows, total, err := store.ListInvoices(c, s.core.DB, f, pg)
	if err != nil {
		return err
	}
	return c.showList("Invoices", listPage{Table: c.staffInvoiceTable(rows), Pager: c.pager(n, total),
		Actions: []cell{{Text: "New invoice", Href: "/admin/invoices/new"}},
		Filters: []*field{c.filter("search", "q", "Number or client"),
			c.filter("select", "status", "Status", anyOf("All", "draft", "unpaid", "overdue", "paid", "cancelled", "refunded")...)}})
}

type staffInvoice struct {
	invoiceView
	Actions []cell
}

func (s *Server) adminInvoice(c *reqCtx) error {
	inv, err := store.GetInvoice(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	v, err := c.invoiceView(inv)
	if err != nil {
		return err
	}
	d := staffInvoice{invoiceView: v}
	base := urlf("/admin/invoices/%d", inv.ID)
	switch inv.Status {
	case core.InvoiceDraft:
		d.Actions = []cell{{Text: "Edit", Href: base + "/edit"}, {Text: "Send to client", Post: base + "/publish"}, {Text: "Cancel", Post: base + "/cancel"}}
	case core.InvoiceUnpaid:
		d.Actions = []cell{{Text: "Add a payment", Href: base + "/payment"}, {Text: "Edit", Href: base + "/edit"}}
		if v.Client.Credit > 0 {
			d.Actions = append(d.Actions, cell{Text: "Apply credit", Post: base + "/credit"})
		}
		d.Actions = append(d.Actions, cell{Text: "Charge stored card", Post: base + "/capture"}, cell{Text: "Cancel", Post: base + "/cancel"})
	}
	d.Actions = append(d.Actions, cell{Text: "Download PDF", Href: base + "/pdf"})
	return c.render(c.T("Invoice %s", inv.Ref()), staffInvoicePage(c, d))
}

// billedClient asks for the client a new document is for, unless the
// address names one (?client=N).
func (c *reqCtx) billedClient(f *form) (*store.Client, error) {
	id := c.queryInt("client")
	number(f, "client", "Client number", &id).Req()
	if c.post() {
		id = c.formInt("client")
	}
	if id == 0 {
		return nil, nil
	}
	cl, err := store.GetClient(c, c.s.core.DB, id)
	return &cl, err
}

func (s *Server) adminInvoiceNew(c *reqCtx) error {
	in := core.CreateInvoiceInput{DueOn: s.core.Today().AddDays(s.core.Settings().InvoiceDaysBefore), Notify: true}
	f := c.form("Create invoice")
	cl, err := c.billedClient(f)
	if err != nil {
		return err
	}
	decimals := 2
	if cl != nil {
		cur, err := s.core.Currency(c, cl.Currency)
		if err != nil {
			return err
		}
		in.ClientID, decimals = cl.ID, int(cur.Decimals)
		f.Intro = c.T("For %s, in %s.", cl.Name(), cl.Currency)
	}
	f.Date("due", "Due", &in.DueOn).Req()
	f.InvoiceLines("line", &in.Items, decimals)
	f.Area("notes", "Notes", &in.Notes).Hint("Printed on the invoice.")
	f.Bool("draft", "Keep as a draft", &in.Draft)
	f.Bool("notify", "Send it to the client", &in.Notify)
	if f.Valid() {
		inv, err := s.core.CreateInvoice(c, c.staff(), in)
		if err == nil {
			return c.redirect("/admin/invoices/%d", inv.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("New invoice", f)
}

func (s *Server) adminInvoiceEdit(c *reqCtx) error {
	inv, err := store.GetInvoice(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, inv.Currency)
	if err != nil {
		return err
	}
	items, err := store.InvoiceItems(c, s.core.DB, inv.ID)
	if err != nil {
		return err
	}
	in := core.EditInvoiceInput{ID: inv.ID, DueOn: inv.DueOn, Notes: inv.Notes}
	f := c.form("Save")
	f.Date("due", "Due", &in.DueOn).Req()
	f.InvoiceLines("line", &items, int(cur.Decimals))
	f.Area("notes", "Notes", &in.Notes).Hint("Printed on the invoice.")
	if f.Valid() {
		for _, it := range items {
			switch {
			case it.ID == 0:
				in.Add = append(in.Add, it)
			case it.Description == "":
				in.Delete = append(in.Delete, it.ID)
			default:
				in.Update = append(in.Update, it)
			}
		}
		err := s.core.EditInvoice(c, c.staff(), in)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/invoices/%d", inv.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm(c.T("Edit invoice %s", inv.Ref()), f)
}

// paymentMethods lists every gateway built in, enabled or not, for recording
// payments that arrived some other way, and cash.
func (c *reqCtx) paymentMethods() []option {
	out := []option{{Value: "cash", Label: "Cash"}, {Value: "other", Label: "Other"}}
	for name, g := range c.s.core.Gateways {
		out = append(out, option{Value: name, Label: g.Label()})
	}
	sortOptions(out)
	return out
}

func sortOptions(o []option) {
	slices.SortFunc(o, func(a, b option) int { return strings.Compare(a.Label, b.Label) })
}

func (s *Server) adminInvoicePayment(c *reqCtx) error {
	inv, err := store.GetInvoice(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, inv.Currency)
	if err != nil {
		return err
	}
	in := core.PaymentInput{InvoiceID: inv.ID, Gateway: "banktransfer", Amount: inv.Balance(), Currency: inv.Currency}
	f := c.form("Record payment")
	f.Select("gateway", "Payment method", &in.Gateway, c.paymentMethods())
	f.Text("ref", "Reference", &in.Ref).Req().Hint("For example the bank's transaction number. The same reference is never counted twice.")
	f.Money("amount", "Amount", &in.Amount, int(cur.Decimals)).Req()
	f.Money("fee", "Fee kept by the processor", &in.Fee, int(cur.Decimals))
	if f.Valid() {
		applied, err := s.core.ApplyPayment(c, c.staff(), in)
		if err == nil && !applied {
			err = core.Userf("a payment with this reference is already recorded")
		}
		if err == nil {
			c.flash("The payment has been recorded.")
			return c.redirect("/admin/invoices/%d", inv.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm(c.T("Payment for invoice %s", inv.Ref()), f)
}

func (s *Server) adminInvoiceCredit(c *reqCtx) error {
	inv, err := store.GetInvoice(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cl, err := store.GetClient(c, s.core.DB, inv.ClientID)
	if err != nil {
		return err
	}
	return c.do(s.core.ApplyCredit(c, c.staff(), inv.ID, money.Min(cl.Credit, inv.Balance())), "/admin/invoices", "The credit has been applied.")
}

func (s *Server) adminTransactions(c *reqCtx) error {
	pg, n := c.paged()
	rows, total, err := store.ListTransactions(c, s.core.DB, c.queryInt("client"), pg)
	if err != nil {
		return err
	}
	t := transactionTable(c, rows, true)
	t.Cols = append([]string{"Invoice"}, t.Cols...)
	for i, x := range rows {
		inv := cell{}
		if x.InvoiceID != nil {
			inv = link("#"+itoa(*x.InvoiceID), "/admin/invoices/%d", *x.InvoiceID)
		}
		t.Rows[i] = append([]cell{inv}, t.Rows[i]...)
	}
	return c.showList("Transactions", listPage{Table: t, Pager: c.pager(n, total)})
}

func (s *Server) adminRefund(c *reqCtx) error {
	t, err := store.GetTransaction(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, t.Currency)
	if err != nil {
		return err
	}
	done, err := store.RefundedAmount(c, s.core.DB, t.ID)
	if err != nil {
		return err
	}
	in := core.RefundInput{TransactionID: t.ID, Amount: t.AmountIn - done}
	how := "gateway"
	f := c.form("Refund")
	f.Intro = c.T("Payment of %s by %s, reference %s.", cur.Format(t.AmountIn), c.gatewayLabel(t.Gateway), t.GatewayRef)
	f.Money("amount", "Amount", &in.Amount, int(cur.Decimals)).Req()
	f.Select("how", "How", &how, []option{{Value: "gateway", Label: "Return it through the payment processor"},
		{Value: "credit", Label: "Add it to the client's credit"}, {Value: "manual", Label: "I have already returned it another way"}})
	f.Text("ref", "Reference of the refund", &in.Ref).Hint("Needed when you returned the money yourself.")
	if f.Valid() {
		in.ToCredit = how == "credit"
		if how != "manual" {
			in.Ref = ""
		}
		if how == "manual" && in.Ref == "" {
			err = core.Userf("enter the reference of the refund you made")
		} else {
			err = explained(s.core.Refund(c, c.staff(), in))
		}
		if err == nil {
			c.flash("The refund has been recorded.")
			if t.InvoiceID != nil {
				return c.redirect("/admin/invoices/%d", *t.InvoiceID)
			}
			return c.redirect("/admin/transactions")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Refund a payment", f)
}

func (s *Server) adminQuotes(c *reqCtx) error {
	rows, err := store.ListQuotes(c, s.core.DB, c.queryInt("client"))
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Quote", "Subject", "Client", "Valid until", "Status"}, Empty: "There are no quotes."}
	for _, q := range rows {
		t.add(link("#"+itoa(q.ID), "/admin/quotes/%d", q.ID), text(q.Subject), link("#"+itoa(q.ClientID), "/admin/clients/%d", q.ClientID), text(day(q.ValidUntil)), badge(q.Stage))
	}
	return c.showList("Quotes", listPage{Table: t, Actions: []cell{{Text: "New quote", Href: "/admin/quotes/new"}}})
}

func (s *Server) adminQuote(c *reqCtx) error {
	in := core.QuoteInput{ID: c.id("id"), ValidUntil: s.core.Today().AddDays(30)}
	f := c.form("Save")
	decimals := 2
	title := "New quote"
	var extra []cell
	if in.ID == 0 {
		if c.r.PathValue("id") != newKey {
			return core.ErrNotFound
		}
		cl, err := c.billedClient(f)
		if err != nil {
			return err
		}
		if cl != nil {
			cur, err := s.core.Currency(c, cl.Currency)
			if err != nil {
				return err
			}
			in.ClientID, decimals = cl.ID, int(cur.Decimals)
			f.Intro = c.T("For %s, in %s.", cl.Name(), cl.Currency)
		}
	} else {
		q, err := store.GetQuote(c, s.core.DB, in.ID)
		if err != nil {
			return err
		}
		if q.Stage == core.QuoteAccepted {
			v, err := c.quoteView(q)
			if err != nil {
				return err
			}
			return c.render(q.Subject, staffQuotePage(c, v))
		}
		cur, err := s.core.Currency(c, q.Currency)
		if err != nil {
			return err
		}
		title, decimals = c.T("Quote #%d", q.ID), int(cur.Decimals)
		in.ClientID, in.Subject, in.ValidUntil, in.Notes = q.ClientID, q.Subject, q.ValidUntil, q.Notes
		if in.Items, err = store.QuoteItems(c, s.core.DB, q.ID); err != nil {
			return err
		}
		extra = []cell{badge(q.Stage), link(c.T("Client"), "/admin/clients/%d", q.ClientID), button("Send to client", "/admin/quotes/%d/send", q.ID)}
		f.Delete = urlf("/admin/quotes/%d/delete", q.ID)
	}
	f.Text("subject", "Subject", &in.Subject).Req()
	f.Date("valid_until", "Valid until", &in.ValidUntil).Req()
	f.QuoteLines("line", &in.Items, decimals)
	f.Area("notes", "Notes", &in.Notes).Hint("The client sees this.")
	if f.Valid() {
		q, err := s.core.SaveQuote(c, c.staff(), in)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/quotes/%d", q.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.render(title, recordPage(c, extra, f))
}

func (s *Server) adminAffiliates(c *reqCtx) error {
	rows, err := store.ListAffiliates(c, s.core.DB)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Code", "Client", "Visitors", "Available", "Awaiting clearance", "Paid out"}, Empty: "There are no affiliates."}
	for _, a := range rows {
		cl, err := store.GetClient(c, s.core.DB, a.ClientID)
		if err != nil {
			return err
		}
		t.add(link(a.Code, "/admin/affiliates/%d", a.ID), link(cl.Name(), "/admin/clients/%d", a.ClientID), num(a.Visitors),
			amount(c.money(cl.Currency, a.Balance)), amount(c.money(cl.Currency, a.Pending)), amount(c.money(cl.Currency, a.Withdrawn)))
	}
	return c.showList("Affiliates", listPage{Table: t})
}

// commission edits a commission that is a percentage or a fixed amount.
func (f *form) commission(kind *string, v *int64, decimals int) {
	f.Select("commission_kind", "Commission", kind, []option{{Value: "percent", Label: "Percentage"}, {Value: "fixed", Label: "Fixed amount"}})
	f.rateOrAmount("commission", "Percentage or amount", v, func() (int, bool) { return decimals, *kind == "percent" })
}

func (s *Server) adminAffiliate(c *reqCtx) error {
	a, err := store.GetAffiliate(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	cl, err := store.GetClient(c, s.core.DB, a.ClientID)
	if err != nil {
		return err
	}
	cur, err := s.core.Currency(c, cl.Currency)
	if err != nil {
		return err
	}
	f := c.form("Save")
	f.commission(&a.CommissionKind, &a.Commission, int(cur.Decimals))
	f.Bool("recurring", "Earns on renewals too", &a.Recurring)
	if f.Valid() {
		err := s.core.Change(c, c.staff(), func(q db.Q) error { return store.UpdateAffiliate(c, q, a) }, "Changed the commission of affiliate %s", a.Code)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/affiliates/%d", a.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	refs, err := store.AffiliateReferrals(c, s.core.DB, a.ID)
	if err != nil {
		return err
	}
	return c.render(fmt.Sprintf("%s (%s)", cl.Name(), a.Code), staffAffiliatePage(c, cl, a, f, referralTable(refs)))
}
