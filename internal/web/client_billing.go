package web

import (
	"bytes"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/pdf"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) invoices(c *reqCtx) error {
	pg, n := c.paged()
	status := c.r.URL.Query().Get("status")
	rows, total, err := store.ListInvoices(c, s.core.DB, store.InvoiceFilter{ClientID: c.client.ID, Status: status, Issued: true}, pg)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Invoice", "Issued", "Due", "Total", "Status"}, Empty: "There are no invoices."}
	for _, r := range rows {
		t.add(link(r.Ref(), "/invoices/%d", r.ID), text(day(r.IssuedOn)), text(day(r.DueOn)),
			amount(c.money(r.Currency, r.Total)), invoiceBadge(r.Invoice, s.core.Today()))
	}
	return c.showList("Invoices", listPage{Table: t, Pager: c.pager(n, total),
		Filters: []*field{c.filter("select", "status", "Status", anyOf("All", "unpaid", "paid", "cancelled", "refunded")...)},
		Actions: []cell{{Text: "Quotes", Href: "/quotes"}, {Text: "Add funds", Href: "/account/credit"}, {Text: "Payment methods", Href: "/account/payment-methods"}}})
}

// ownInvoice loads an invoice the client may see; drafts do not exist yet.
func (c *reqCtx) ownInvoice() (store.Invoice, error) {
	v, err := store.GetInvoice(c, c.s.core.DB, c.id("id"))
	if err == nil && v.Status == core.InvoiceDraft {
		err = core.ErrNotFound
	}
	return owned(c, v.ClientID, v, err)
}

type invoiceView struct {
	Invoice      store.Invoice
	Items        []store.InvoiceItem
	Transactions []store.Transaction
	Overdue      bool
	Client       store.Client
}

func (c *reqCtx) invoiceView(inv store.Invoice) (invoiceView, error) {
	v := invoiceView{Invoice: inv, Overdue: overdue(inv, c.s.core.Today())}
	var err error
	if v.Items, err = store.InvoiceItems(c, c.s.core.DB, inv.ID); err != nil {
		return v, err
	}
	if v.Transactions, err = store.InvoiceTransactions(c, c.s.core.DB, inv.ID); err != nil {
		return v, err
	}
	v.Client, err = store.GetClient(c, c.s.core.DB, inv.ClientID)
	return v, err
}

// due is what an invoice still asks for; nothing once it is settled.
func due(i store.Invoice) money.Amount {
	if i.Status != core.InvoiceUnpaid {
		return 0
	}
	return i.Balance()
}

// transactionTable lists payments. Staff also see fees and what may be
// refunded.
func transactionTable(c *reqCtx, ts []store.Transaction, staff bool) table {
	t := table{Cols: []string{"Date", "Method", "Reference", "Amount"}}
	if staff {
		t.Cols = append(t.Cols, "Fees", "")
	}
	for _, x := range ts {
		row := []cell{text(c.time(x.CreatedAt)), text(c.gatewayLabel(x.Gateway)), text(x.GatewayRef), amount(c.money(x.Currency, x.AmountIn-x.AmountOut))}
		if staff {
			row = append(row, amount(c.money(x.Currency, x.Fees)))
			if x.AmountIn > 0 && c.can(auth.PermRefunds) {
				row = append(row, link(c.T("Refund"), "/admin/transactions/%d/refund", x.ID))
			} else {
				row = append(row, cell{})
			}
		}
		t.add(row...)
	}
	return t
}

// gatewayLabel is how a gateway is called in the interface; payments may
// also carry the name of one that is no longer built in.
func (c *reqCtx) gatewayLabel(name string) string {
	if g, ok := c.s.core.Gateways[name]; ok {
		return c.T(g.Label())
	}
	return humanise(name)
}

type payableInvoice struct {
	invoiceView
	Gateways     []option
	Instructions string       // HTML from the gateway, which escapes what it inserts
	Credit       money.Amount // how much of the balance the client's credit covers
}

func (s *Server) invoice(c *reqCtx) error {
	inv, err := c.ownInvoice()
	if err != nil {
		return err
	}
	return s.renderInvoice(c, inv, "")
}

func (s *Server) renderInvoice(c *reqCtx, inv store.Invoice, instructions string) error {
	v, err := c.invoiceView(inv)
	if err != nil {
		return err
	}
	d := payableInvoice{invoiceView: v, Instructions: instructions}
	if inv.Status == core.InvoiceUnpaid {
		for _, g := range s.core.EnabledGateways(c) {
			d.Gateways = append(d.Gateways, option{Value: g.Name(), Label: c.T(g.Label()), On: g.Name() == inv.Gateway})
		}
		d.Credit = money.Min(c.client.Credit, inv.Balance())
	}
	return c.render(c.T("Invoice %s", inv.Ref()), invoicePage(c, d))
}

func (s *Server) invoicePay(c *reqCtx) error {
	inv, err := c.ownInvoice()
	if err != nil {
		return err
	}
	co, err := s.core.Checkout(c, inv.ID, c.r.PostFormValue("gateway"))
	if err != nil {
		return c.do(err, "/invoices", "")
	}
	if co.RedirectURL != "" {
		return c.redirect("%s", co.RedirectURL)
	}
	return s.renderInvoice(c, inv, co.HTML)
}

func (s *Server) invoiceCredit(c *reqCtx) error {
	inv, err := c.ownInvoice()
	if err != nil {
		return err
	}
	err = s.core.ApplyCredit(c, c.actor(), inv.ID, money.Min(c.client.Credit, inv.Balance()))
	return c.do(err, "/invoices", "Your credit has been applied.")
}

func (s *Server) invoiceReturn(c *reqCtx) error {
	inv, err := c.ownInvoice()
	if err != nil {
		return err
	}
	err = s.core.GatewayReturn(c, inv.ID, c.r.PathValue("gateway"), c.r)
	if err != nil {
		if err = c.flashError(err); err != nil {
			return err
		}
	} else {
		c.flash("Thank you. If the invoice still shows as unpaid, it will update as soon as the payment is confirmed.")
	}
	return c.redirect("/invoices/%d", inv.ID)
}

// webhook receives a processor's notification. The processor retries
// until it sees success, so only failures worth retrying get a 5xx.
func (s *Server) webhook(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	name := r.PathValue("gateway")
	err := s.core.GatewayWebhook(r.Context(), name, r)
	var ue *core.UserError
	switch {
	case err == nil:
		w.WriteHeader(http.StatusNoContent)
	case errors.Is(err, core.ErrNotFound):
		s.log.Warn("webhook", "gateway", name, "err", err)
		http.Error(w, "not found", http.StatusNotFound)
	case errors.As(err, &ue), errors.Is(err, gateway.ErrInvalid), errors.Is(err, gateway.ErrMismatch):
		s.log.Warn("webhook", "gateway", name, "err", err)
		http.Error(w, "rejected", http.StatusBadRequest)
	default:
		s.log.Error("webhook", "gateway", name, "err", err)
		http.Error(w, "internal error", http.StatusInternalServerError)
	}
}

func (s *Server) invoicePDF(c *reqCtx) error {
	inv, err := c.ownInvoice()
	if err != nil {
		return err
	}
	return c.sendPDF(inv)
}

func (c *reqCtx) sendPDF(inv store.Invoice) error {
	v, err := c.invoiceView(inv)
	if err != nil {
		return err
	}
	cur, err := c.s.core.Currency(c, inv.Currency)
	if err != nil {
		return err
	}
	set, cl := c.s.core.Settings(), v.Client
	doc := pdf.Invoice{Number: inv.Ref(), Status: humanise(inv.Status), IssuedOn: inv.IssuedOn, DueOn: inv.DueOn,
		Currency: cur.Code, Decimals: int(cur.Decimals), Prefix: cur.Prefix, Suffix: cur.Suffix,
		Company: pdf.Party{Name: set.CompanyName, Address: lines(set.CompanyAddress), TaxID: set.CompanyTaxID, Email: set.CompanyEmail},
		Client: pdf.Party{Name: cl.Name, Company: cl.Company, TaxID: cl.TaxID, Email: cl.Email,
			Address: addressLines(cl)},
		Subtotal: inv.Subtotal, Tax1: inv.Tax1, Tax2: inv.Tax2, Tax1Name: inv.Tax1Name, Tax2Name: inv.Tax2Name,
		Tax1Rate: int64(inv.Tax1Rate), Tax2Rate: int64(inv.Tax2Rate), TaxIncluded: inv.TaxInclusive, Credit: inv.Credit, Total: inv.Total, Paid: inv.Paid, Notes: inv.Notes}
	if inv.Status == core.InvoiceUnpaid {
		doc.Balance = inv.Balance()
	}
	if inv.PaidAt != nil {
		doc.PaidAt = inv.PaidAt.In(c.s.core.Location())
	}
	for _, it := range v.Items {
		doc.Items = append(doc.Items, pdf.Item{Description: it.Description, Amount: it.Amount})
	}
	for _, t := range v.Transactions {
		doc.Transactions = append(doc.Transactions, pdf.Txn{Date: t.CreatedAt.In(c.s.core.Location()), Gateway: c.gatewayLabel(t.Gateway), Ref: t.GatewayRef, Amount: t.AmountIn - t.AmountOut})
	}
	var b bytes.Buffer
	if err := pdf.Render(&b, doc, c.T); err != nil {
		return err
	}
	return c.download("invoice-"+strings.TrimPrefix(inv.Ref(), "#")+".pdf", "application/pdf", b.Bytes())
}

// addressLines is a client's postal address.
func addressLines(cl store.Client) []string {
	return slices.DeleteFunc([]string{cl.Address1, cl.Address2, strings.TrimSpace(cl.Postcode + " " + cl.City), cl.State, cl.Country},
		func(l string) bool { return l == "" })
}

// lines splits text into its non-empty lines.
func lines(s string) []string {
	var out []string
	for l := range strings.Lines(s) {
		if l = strings.TrimSpace(l); l != "" {
			out = append(out, l)
		}
	}
	return out
}

func (s *Server) quotes(c *reqCtx) error {
	rows, err := store.ListQuotes(c, s.core.DB, c.client.ID)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Quote", "Subject", "Valid until", "Status"}, Empty: "There are no quotes."}
	for _, q := range rows {
		if q.Stage != core.QuoteDraft {
			t.add(link("#"+itoa(q.ID), "/quotes/%d", q.ID), text(q.Subject), text(day(q.ValidUntil)), badge(q.Stage))
		}
	}
	return c.showList("Quotes", listPage{Table: t})
}

func (c *reqCtx) ownQuote() (store.Quote, error) {
	v, err := store.GetQuote(c, c.s.core.DB, c.id("id"))
	if err == nil && v.Stage == core.QuoteDraft {
		err = core.ErrNotFound
	}
	return owned(c, v.ClientID, v, err)
}

type quoteLine struct {
	store.QuoteItem
	Total money.Amount
}

type quoteView struct {
	Quote store.Quote
	Lines []quoteLine
	Total money.Amount
	Open  bool
}

func (c *reqCtx) quoteView(q store.Quote) (quoteView, error) {
	v := quoteView{Quote: q, Open: q.Stage == core.QuoteDelivered && !q.ValidUntil.Before(c.s.core.Today())}
	items, err := store.QuoteItems(c, c.s.core.DB, q.ID)
	for _, it := range items {
		l := quoteLine{it, core.QuoteItemTotal(it)}
		v.Lines = append(v.Lines, l)
		v.Total += l.Total
	}
	return v, err
}

func (s *Server) quote(c *reqCtx) error {
	q, err := c.ownQuote()
	if err != nil {
		return err
	}
	v, err := c.quoteView(q)
	if err != nil {
		return err
	}
	return c.render(q.Subject, quotePage(c, v))
}

func (s *Server) quoteAccept(c *reqCtx) error {
	q, err := c.ownQuote()
	if err != nil {
		return err
	}
	inv, err := s.core.AcceptQuote(c, c.actor(), q.ID)
	if err != nil {
		return c.do(err, "/quotes", "")
	}
	c.flash("Thank you. This is the invoice for your quote.")
	return c.redirect("/invoices/%d", inv.ID)
}

func (s *Server) quoteDecline(c *reqCtx) error {
	q, err := c.ownQuote()
	if err != nil {
		return err
	}
	return c.do(s.core.DeclineQuote(c, c.actor(), q.ID), "/quotes", "The quote has been declined.")
}
