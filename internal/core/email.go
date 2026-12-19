package core

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"text/template"

	"github.com/nmnmcc/whm/internal/mail"
	"github.com/nmnmcc/whm/internal/store"
)

// defaultTemplates are installed on first start and may be edited in the
// admin area. They are Go text/templates; the data is described by
// emailData. Missing keys render as empty strings.
var defaultTemplates = []store.EmailTemplate{
	{Name: "client_welcome", Kind: "general", Subject: "Welcome to {{.Company}}", Body: `Dear {{.Client.FirstName}},

Thank you for creating an account with {{.Company}}.

You can sign in at any time at {{.URL}}/login with {{.Client.Email}}.

{{.Signature}}`},
	{Name: "email_verify", Kind: "general", Subject: "Please confirm your e-mail address", Body: `Dear {{.Client.FirstName}},

Please confirm your e-mail address by opening this link within 24 hours:

{{.Vars.link}}

{{.Signature}}`},
	{Name: "password_reset", Kind: "general", Subject: "Password reset", Body: `Hello,

Someone asked to reset the password of your {{.Company}} account. If that was you, open this link within one hour:

{{.Vars.link}}

If it was not you, ignore this message; your password stays the same.

{{.Signature}}`},
	{Name: "order_confirmation", Kind: "product", Subject: "Order confirmation #{{.Order.Number}}", Body: `Dear {{.Client.FirstName}},

We have received your order #{{.Order.Number}} for {{.Money .Order.Total}}.

{{if .Invoice}}Invoice: {{.URL}}/invoices/{{.Invoice.ID}}
{{end}}
{{.Signature}}`},
	{Name: "invoice_created", Kind: "invoice", Subject: "Invoice {{.Invoice.Ref}}", Body: `Dear {{.Client.FirstName}},

Invoice {{.Invoice.Ref}} has been issued.

Amount due: {{.Money .Invoice.Balance}}
Due date:   {{.Invoice.DueOn}}

{{range .Items}}  {{.Description}}  {{$.Money .Amount}}
{{end}}
Pay online: {{.URL}}/invoices/{{.Invoice.ID}}

{{.Signature}}`},
	{Name: "invoice_reminder", Kind: "invoice", Subject: "Payment reminder: invoice {{.Invoice.Ref}}", Body: `Dear {{.Client.FirstName}},

This is a reminder that invoice {{.Invoice.Ref}} for {{.Money .Invoice.Balance}} is due on {{.Invoice.DueOn}}.

Pay online: {{.URL}}/invoices/{{.Invoice.ID}}

{{.Signature}}`},
	{Name: "invoice_overdue", Kind: "invoice", Subject: "Overdue notice: invoice {{.Invoice.Ref}}", Body: `Dear {{.Client.FirstName}},

Invoice {{.Invoice.Ref}} for {{.Money .Invoice.Balance}} was due on {{.Invoice.DueOn}} and is still unpaid.
Services billed on it may be suspended if it stays unpaid.

Pay online: {{.URL}}/invoices/{{.Invoice.ID}}

{{.Signature}}`},
	{Name: "invoice_paid", Kind: "invoice", Subject: "Payment received: invoice {{.Invoice.Ref}}", Body: `Dear {{.Client.FirstName}},

Thank you: invoice {{.Invoice.Ref}} ({{.Money .Invoice.Total}}) is paid.

{{.Signature}}`},
	{Name: "payment_failed", Kind: "invoice", Subject: "Automatic payment failed: invoice {{.Invoice.Ref}}", Body: `Dear {{.Client.FirstName}},

We could not charge your stored payment method for invoice {{.Invoice.Ref}} ({{.Money .Invoice.Balance}}).
Please pay it online: {{.URL}}/invoices/{{.Invoice.ID}}

{{.Signature}}`},
	{Name: "service_welcome", Kind: "product", Subject: "Your new service is ready: {{.Product.Name}}", Body: `Dear {{.Client.FirstName}},

Your {{.Product.Name}} service{{if .Service.Domain}} for {{.Service.Domain}}{{end}} is now active.

{{if .Service.Username}}Username: {{.Service.Username}}
Password: {{.Vars.password}}
{{end}}{{if .Server}}Server:   {{.Server.Hostname}}
{{range .Server.Nameservers}}Nameserver: {{.}}
{{end}}{{end}}
Manage it at {{.URL}}/services/{{.Service.ID}}

{{.Signature}}`},
	{Name: "service_suspended", Kind: "product", Subject: "Service suspended: {{.Product.Name}}", Body: `Dear {{.Client.FirstName}},

Your {{.Product.Name}} service{{if .Service.Domain}} ({{.Service.Domain}}){{end}} has been suspended.
Reason: {{.Service.SuspendReason}}

{{.Signature}}`},
	{Name: "service_unsuspended", Kind: "product", Subject: "Service reactivated: {{.Product.Name}}", Body: `Dear {{.Client.FirstName}},

Your {{.Product.Name}} service{{if .Service.Domain}} ({{.Service.Domain}}){{end}} is active again.

{{.Signature}}`},
	{Name: "domain_registered", Kind: "domain", Subject: "Domain registered: {{.Domain.Name}}", Body: `Dear {{.Client.FirstName}},

{{.Domain.Name}} is now registered to you until {{.Domain.ExpiresOn}}.

{{.Signature}}`},
	{Name: "domain_transferred", Kind: "domain", Subject: "Domain transfer complete: {{.Domain.Name}}", Body: `Dear {{.Client.FirstName}},

The transfer of {{.Domain.Name}} is complete.

{{.Signature}}`},
	{Name: "domain_renewed", Kind: "domain", Subject: "Domain renewed: {{.Domain.Name}}", Body: `Dear {{.Client.FirstName}},

{{.Domain.Name}} has been renewed until {{.Domain.ExpiresOn}}.

{{.Signature}}`},
	{Name: "ticket_opened", Kind: "support", Subject: "[Ticket #{{.Ticket.Mask}}] {{.Ticket.Subject}}", Body: `Hello {{.Name}},

We have received your request and will reply as soon as possible.

View it at {{.TicketURL}}

{{.Signature}}`},
	{Name: "ticket_reply", Kind: "support", Subject: "[Ticket #{{.Ticket.Mask}}] {{.Ticket.Subject}}", Body: `Hello {{.Name}},

{{.Reply.Message}}

----
Reply at {{.TicketURL}}

{{.Signature}}`},
	{Name: "admin_new_order", Kind: "admin", Subject: "New order #{{.Order.Number}}", Body: `Order #{{.Order.Number}} for {{.Money .Order.Total}} was placed.

{{.URL}}/admin/orders/{{.Order.ID}}`},
	{Name: "admin_ticket", Kind: "admin", Subject: "[Ticket #{{.Ticket.Mask}}] {{.Ticket.Subject}}", Body: `{{.Reply.Message}}

{{.URL}}/admin/tickets/{{.Ticket.ID}}`},
	{Name: "affiliate_payout", Kind: "affiliate", Subject: "Affiliate payout", Body: `Dear {{.Client.FirstName}},

{{.Vars.amount}} of affiliate commission has been added to your account credit.

{{.Signature}}`},
}

// InstallDefaultTemplates adds any missing default e-mail templates.
func (c *Core) InstallDefaultTemplates(ctx context.Context) error {
	for _, t := range defaultTemplates {
		if err := store.EnsureEmailTemplate(ctx, c.DB, t); err != nil {
			return err
		}
	}
	return nil
}

// emailData is what templates see.
type emailData struct {
	Company   string
	URL       string
	Signature string
	Name      string // recipient's name
	Client    *store.Client
	Invoice   *store.Invoice
	Items     []store.InvoiceItem
	Order     *store.Order
	Service   *store.Service
	Product   *store.Product
	Server    *store.Server
	Domain    *store.Domain
	Ticket    *store.Ticket
	Reply     *store.TicketReply
	TicketURL string
	Vars      map[string]string
	currency  store.Currency
}

// Money formats an amount in the message's currency.
func (d emailData) Money(a interface{ Format(int) string }) string {
	return d.currency.Prefix + a.Format(int(d.currency.Decimals)) + d.currency.Suffix
}

// sendEmail renders a template and delivers it, logging the outcome.
func (c *Core) sendEmail(ctx context.Context, a EmailArgs) error {
	t, err := store.GetEmailTemplate(ctx, c.DB, a.Template)
	if err != nil {
		return fmt.Errorf("email template %s: %w", a.Template, err)
	}
	if t.Disabled {
		return nil
	}
	s := c.Settings()
	d := emailData{Company: s.CompanyName, URL: c.publicURL(), Signature: s.CompanyName, Vars: a.Vars}
	if d.Vars == nil {
		d.Vars = map[string]string{}
	}
	to := a.To
	if a.ClientID != 0 {
		cl, err := store.GetClient(ctx, c.DB, a.ClientID)
		if err != nil {
			return err
		}
		d.Client, d.Name = &cl, cl.FirstName
		if len(to) == 0 {
			to = []string{cl.Email}
		}
		d.currency, _ = c.Currency(ctx, cl.Currency)
	}
	if err := c.loadEmailRefs(ctx, &d, a.Refs); err != nil {
		return err
	}
	if t.Kind == "admin" && len(to) == 0 {
		to = []string{s.CompanyEmail}
	}
	if len(to) == 0 || to[0] == "" {
		return nil // nobody to tell
	}
	subject, err := render(t.Name+".subject", t.Subject, d)
	if err != nil {
		return err
	}
	body, err := render(t.Name, t.Body, d)
	if err != nil {
		return err
	}
	subject = strings.Join(strings.Fields(subject), " ") // no header injection
	sendErr := c.Mailer.Send(ctx, mail.Message{To: to, ReplyTo: s.CompanyEmail, Subject: subject, Body: body})
	logBody := body
	if d.Vars["password"] != "" {
		logBody = strings.ReplaceAll(logBody, d.Vars["password"], "********")
	}
	if d.Vars["link"] != "" {
		logBody = strings.ReplaceAll(logBody, d.Vars["link"], "[one-time link]")
	}
	var cid *int64
	if a.ClientID != 0 {
		cid = &a.ClientID
	}
	errText := ""
	if sendErr != nil {
		errText = sendErr.Error()
	}
	if err := store.LogEmail(ctx, c.DB, store.EmailLog{ClientID: cid, Recipient: strings.Join(to, ", "),
		Subject: subject, Body: logBody, Error: errText}); err != nil {
		c.Log.Error("email log", "err", err)
	}
	return sendErr
}

func (c *Core) publicURL() string {
	if u := c.Settings().SystemURL; u != "" {
		return strings.TrimRight(u, "/")
	}
	return c.BaseURL
}

func (c *Core) loadEmailRefs(ctx context.Context, d *emailData, r map[string]int64) error {
	q := c.DB
	if id, ok := r["invoice"]; ok {
		inv, err := store.GetInvoice(ctx, q, id)
		if err != nil {
			return err
		}
		d.Invoice = &inv
		if d.Items, err = store.InvoiceItems(ctx, q, id); err != nil {
			return err
		}
		d.currency, _ = c.Currency(ctx, inv.Currency)
	}
	if id, ok := r["order"]; ok {
		o, err := store.GetOrder(ctx, q, id)
		if err != nil {
			return err
		}
		d.Order = &o
		d.currency, _ = c.Currency(ctx, o.Currency)
		if o.InvoiceID != nil {
			if inv, err := store.GetInvoice(ctx, q, *o.InvoiceID); err == nil {
				d.Invoice = &inv
			}
		}
	}
	if id, ok := r["service"]; ok {
		s, err := store.GetService(ctx, q, id)
		if err != nil {
			return err
		}
		d.Service = &s
		p, err := store.GetProduct(ctx, q, s.ProductID)
		if err != nil {
			return err
		}
		d.Product = &p
		if s.ServerID != nil {
			if srv, err := store.GetServer(ctx, q, *s.ServerID); err == nil {
				d.Server = &srv
			}
		}
		if pw, err := c.Box.Open(s.Password); err == nil && pw != "" {
			d.Vars["password"] = pw
		}
	}
	if id, ok := r["domain"]; ok {
		dm, err := store.GetDomain(ctx, q, id)
		if err != nil {
			return err
		}
		d.Domain = &dm
	}
	if id, ok := r["ticket"]; ok {
		t, err := store.GetTicket(ctx, q, id)
		if err != nil {
			return err
		}
		d.Ticket = &t
		d.TicketURL = fmt.Sprintf("%s/tickets/%s?key=%s", c.publicURL(), t.Mask, t.AccessKey)
		if d.Client == nil {
			d.Name = t.Name
		}
	}
	if id, ok := r["reply"]; ok {
		var rp store.TicketReply
		err := q.QueryRow(ctx, `SELECT id, ticket_id, message FROM ticket_replies WHERE id=$1`, id).Scan(&rp.ID, &rp.TicketID, &rp.Message)
		if err != nil {
			return err
		}
		d.Reply = &rp
	}
	return nil
}

func render(name, src string, data any) (string, error) {
	t, err := template.New(name).Option("missingkey=zero").Parse(src)
	if err != nil {
		return "", fmt.Errorf("template %s: %w", name, err)
	}
	var b bytes.Buffer
	if err := t.Execute(&b, data); err != nil {
		return "", fmt.Errorf("template %s: %w", name, err)
	}
	return b.String(), nil
}

// ValidateTemplate parses and test-renders a template with empty data so
// staff learn about mistakes when saving, not when mail fails to send.
func ValidateTemplate(subject, body string) error {
	d := emailData{Vars: map[string]string{}, Client: &store.Client{}, Invoice: &store.Invoice{}, Order: &store.Order{},
		Service: &store.Service{}, Product: &store.Product{}, Domain: &store.Domain{}, Ticket: &store.Ticket{}, Reply: &store.TicketReply{}}
	if _, err := render("subject", subject, d); err != nil {
		return Userf("subject: %v", err)
	}
	if _, err := render("body", body, d); err != nil {
		return Userf("body: %v", err)
	}
	return nil
}
