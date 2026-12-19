package web

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/dbtest"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/gateway/banktransfer"
	"github.com/nmnmcc/whm/internal/gateway/stripe"
	"github.com/nmnmcc/whm/internal/mail"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/cpanel"
	provmanual "github.com/nmnmcc/whm/internal/provision/manual"
	"github.com/nmnmcc/whm/internal/registrar"
	regmanual "github.com/nmnmcc/whm/internal/registrar/manual"
	"github.com/nmnmcc/whm/internal/registrar/namesilo"
	"github.com/nmnmcc/whm/internal/secret"
	"github.com/nmnmcc/whm/internal/store"
)

// The tests drive the real server over HTTP with a small browser that
// follows links and fills in the forms it is shown, so they exercise what
// people use: routes, sessions, templates and form handling together.

const (
	staffMail  = "root@example.com"
	clientMail = "ada@example.com"
	password   = "correct horse battery"
)

// site is a running server with a little data in it.
type site struct {
	t    *testing.T
	ctx  context.Context
	core *core.Core
	web  *Server
	url  string
	root core.Actor

	client  store.Client
	product store.Product
	ticket  store.Ticket // of client, with a reply, a staff note and a file on it
	invoice store.Invoice
}

// testLog fails the test for anything logged as an error: no page may hide
// an internal error behind a friendly message.
type testLog struct{ t *testing.T }

func (l testLog) Write(b []byte) (int, error) {
	l.t.Errorf("logged: %s", b)
	return len(b), nil
}

type outbox struct {
	mu   sync.Mutex
	msgs []mail.Message
}

func (o *outbox) Send(_ context.Context, m mail.Message) error {
	o.mu.Lock()
	defer o.mu.Unlock()
	o.msgs = append(o.msgs, m)
	return nil
}

func newSite(t *testing.T) *site {
	t.Helper()
	t.Parallel()
	ctx := t.Context()
	pool := dbtest.New(t)
	log := slog.New(slog.NewTextHandler(testLog{t}, &slog.HandlerOptions{Level: slog.LevelError}))
	box, err := secret.FromBase64(secret.GenerateKey())
	if err != nil {
		t.Fatal(err)
	}
	c, err := core.New(ctx, core.Options{DB: pool, Box: box, Mailer: &outbox{}, Log: log, BaseURL: "https://billing.test", DataDir: t.TempDir(),
		Modules:    provision.NewRegistry(provmanual.New(), cpanel.New()),
		Registrars: registrar.NewRegistry(regmanual.Registrar{}, namesilo.New()),
		Gateways:   gateway.NewRegistry(banktransfer.New(), stripe.New())})
	if err != nil {
		t.Fatal(err)
	}
	s := &site{t: t, ctx: ctx, core: c, root: core.Actor{Kind: "admin", ID: 1}}
	s.must(c.Bootstrap(ctx, staffMail, "Root", password, "USD"))
	s.web, err = New(Options{Core: c, Log: log, SourceURL: "https://source.test"})
	s.must(err)
	// Only the test that is about them wants to meet the limits.
	s.web.posts, s.web.logins, s.web.api = newLimiter(1, 1e6), newLimiter(1, 1e6), newLimiter(1, 1e6)
	srv := httptest.NewServer(s.web)
	t.Cleanup(func() { srv.Close(); s.web.Close() })
	s.url = srv.URL
	s.seed()
	return s
}

func (s *site) must(err error) {
	s.t.Helper()
	if err != nil {
		s.t.Fatal(err)
	}
}

func need[T any](v T, err error) func(*site) T {
	return func(s *site) T { s.t.Helper(); s.must(err); return v }
}

// seed creates at least one record of every kind.
func (s *site) seed() {
	ctx, c, db := s.ctx, s.core, s.core.DB
	usd := func(cy billing.Cycle, p money.Amount) []store.Price {
		return []store.Price{{Currency: "USD", Cycle: cy, Price: p}}
	}
	set := *c.Settings()
	set.AffiliatesEnabled = true
	s.must(c.SaveSettings(ctx, s.root, set))
	s.must(c.SavePluginConfig(ctx, s.root, "gateway", "banktransfer", c.Gateways["banktransfer"].Fields(),
		core.PluginState{Enabled: true, Config: map[string]string{"instructions": "IBAN DE00"}}))

	g := need(store.SaveProductGroup(ctx, db, store.ProductGroup{Name: "Web hosting", Slug: "web"}))(s)
	srv := need(c.SaveServer(ctx, s.root, store.Server{Name: "Alpha", Module: "manual", Hostname: "alpha.test", GroupName: "eu", Nameservers: []string{"ns1.alpha.test"}}, "token"))(s)
	p := store.Product{GroupID: g.ID, Name: "Starter", Slug: "starter", Description: "**Ten** sites", Kind: "hosting", Module: "manual",
		PayType: "recurring", AutoSetup: "payment", Taxable: true, ProrataDay: 1, ServerGroup: "eu"}
	s.product = need(core.SaveProduct(ctx, db, p, usd(billing.Monthly, 1000)))(s)
	p.Name, p.Slug = "Business", "business"
	big := need(core.SaveProduct(ctx, db, p, usd(billing.Monthly, 3000)))(s)
	s.product.Upgrades = []int64{big.ID}
	s.product = need(store.SaveProduct(ctx, db, s.product))(s)

	og := need(store.SaveOptionGroup(ctx, db, store.OptionGroup{Name: "Extras", Products: []int64{s.product.ID}}))(s)
	ram := need(core.SaveOption(ctx, db, store.Option{GroupID: og.ID, Name: "Memory", Kind: "select"}))(s)
	ram1 := need(store.SaveOptionValue(ctx, db, store.OptionValue{OptionID: ram.ID, Name: "1 GB"}))(s)
	need(store.SaveOptionValue(ctx, db, store.OptionValue{OptionID: ram.ID, Name: "2 GB", Prices: usd(billing.Monthly, 200)}))(s)
	need(core.SaveOption(ctx, db, store.Option{GroupID: og.ID, Name: "Backups", Kind: "toggle"}))(s)
	ips := need(core.SaveOption(ctx, db, store.Option{GroupID: og.ID, Name: "Addresses", Kind: "quantity", MinQty: 1, MaxQty: 5}))(s)
	need(core.SaveAddon(ctx, db, store.Addon{Name: "Certificate", Products: []int64{s.product.ID}, AutoSetup: "payment"}, usd(billing.Monthly, 500)))(s)
	ten := money.Amount(1200)
	s.must(core.SaveTLD(ctx, db, store.TLD{TLD: ".com", Registrar: "manual"}, []store.TLDPrice{{Currency: "USD", Years: 1, Register: &ten, Transfer: &ten, Renew: &ten}}))
	need(core.SavePromotion(ctx, db, store.Promotion{Code: "WELCOME", Kind: billing.PromoPercent, Value: 10000}))(s)
	need(store.SaveTaxRule(ctx, db, store.TaxRule{Level: 1, Name: "VAT", Country: "GB", Rate: 20000}))(s)
	need(store.SaveClientGroup(ctx, db, store.ClientGroup{Name: "Friends", Discount: 5000}))(s)

	s.client = s.newClient(clientMail)
	need(c.SaveContact(ctx, s.root, core.ContactInput{ClientID: s.client.ID, Email: "helper@example.com", FirstName: "Help", LastName: "Er", Password: password, Permissions: []string{"support"}}))(s)
	s.must(c.AdjustCredit(ctx, s.root, s.client.ID, 500, "Welcome gift"))
	_, inv, err := c.PlaceOrder(ctx, core.Actor{Kind: "client", ID: s.client.ID}, core.PlaceOrderInput{ClientID: s.client.ID, Gateway: "banktransfer", Cart: core.Cart{
		Items:   []core.CartItem{{ProductID: s.product.ID, Cycle: billing.Monthly, Domain: "example.com", Options: map[int64]int64{ram.ID: ram1.ID, ips.ID: 1}}},
		Domains: []core.CartDomain{{Name: "example.com", Years: 1}}}})
	s.must(err)
	need(c.ApplyPayment(ctx, s.root, core.PaymentInput{InvoiceID: inv.ID, Gateway: "banktransfer", Ref: "b1", Amount: inv.Balance(), Currency: "USD"}))(s)
	s.must(c.RunModule(ctx, s.root, 1, core.ActCreate, ""))
	s.must(c.RunRegistrar(ctx, s.root, 1, core.RegRegister))
	s.invoice = need(c.CreateInvoice(ctx, s.root, core.CreateInvoiceInput{ClientID: s.client.ID, DueOn: c.Today().AddDays(-3), Items: []store.InvoiceItem{{Description: "Consulting", Amount: 9900}}}))(s)
	need(c.CreateInvoice(ctx, s.root, core.CreateInvoiceInput{ClientID: s.client.ID, DueOn: c.Today(), Draft: true, Items: []store.InvoiceItem{{Description: "Secret draft", Amount: 100}}}))(s)
	q := need(c.SaveQuote(ctx, s.root, core.QuoteInput{ClientID: s.client.ID, Subject: "New site", ValidUntil: c.Today().AddDays(10), Items: []store.QuoteItem{{Description: "Design", Quantity: 2, UnitPrice: 5000}}}))(s)
	s.must(c.SendQuote(ctx, s.root, q.ID))
	need(c.JoinAffiliates(ctx, core.Actor{Kind: "client", ID: s.client.ID}, s.client.ID))(s)

	depts := need(store.ListDepartments(ctx, db))(s)
	s.ticket = need(c.OpenTicket(ctx, core.Actor{Kind: "client", ID: s.client.ID}, core.OpenTicketInput{ClientID: s.client.ID, DepartmentID: depts[0].ID, Subject: "It is <b>broken</b>",
		Message: "Please help", Priority: "medium", Uploads: []core.Upload{{Name: "log.txt", Mime: "text/plain", Body: strings.NewReader("from the client")}}}))(s)
	s.must(c.ReplyTicket(ctx, s.root, core.ReplyInput{TicketID: s.ticket.ID, AdminID: 1, Message: "Looking into it"}))
	s.must(c.ReplyTicket(ctx, s.root, core.ReplyInput{TicketID: s.ticket.ID, AdminID: 1, Internal: true, Message: "He forgot to plug it in",
		Uploads: []core.Upload{{Name: "note.txt", Mime: "text/plain", Body: strings.NewReader("for staff only")}}}))
	need(store.SavePredefinedReply(ctx, db, store.PredefinedReply{Name: "Hello", Message: "Hello,\n\nthank you for writing."}))(s)
	need(store.SaveAnnouncement(ctx, db, store.Announcement{Title: "We have moved", Body: "To a *new* place", Published: true, PublishedAt: time.Now().Add(-time.Hour)}))(s)
	k := need(store.SaveKBCategory(ctx, db, store.KBCategory{Name: "First steps"}))(s)
	need(store.SaveKBArticle(ctx, db, store.KBArticle{CategoryID: k.ID, Title: "Upload a site", Body: "Use SFTP"}))(s)
	need(store.SaveNetworkIssue(ctx, db, store.NetworkIssue{Title: "Slow disks", Body: "We are on it", Kind: "outage", Priority: "high", Status: "investigating", ServerID: &srv.ID, StartsAt: time.Now()}))(s)
	s.must(store.LogEmail(ctx, db, store.EmailLog{ClientID: &s.client.ID, Recipient: clientMail, Subject: "Your invoice", Body: "Please pay"}))
	s.must(store.LogModule(ctx, db, store.ModuleLog{Module: "cpanel", Action: "createacct", Request: "user=ada", Response: "no", Error: "quota"}))
	_, err = db.Exec(ctx, `UPDATE river_job SET state='discarded', finalized_at=now() WHERE id=(SELECT min(id) FROM river_job)`)
	s.must(err)
}

func (s *site) newClient(email string) store.Client {
	s.t.Helper()
	cl, err := s.core.Register(s.ctx, s.root, core.ClientInput{Email: email, FirstName: "Ada", LastName: "Lovelace", Country: "US", Currency: "USD", Password: password})
	s.must(err)
	return cl
}

// newStaff creates a staff account holding perms.
func (s *site) newStaff(email string, perms ...string) store.Admin {
	s.t.Helper()
	r, err := s.core.SaveRole(s.ctx, s.root, store.AdminRole{Name: email, Permissions: perms})
	s.must(err)
	a, err := s.core.SaveAdmin(s.ctx, s.root, core.AdminInput{RoleID: r.ID, Email: email, Name: email, Password: password})
	s.must(err)
	return a
}

// A browser keeps cookies and knows which page it shows.
type browser struct {
	s    *site
	c    *http.Client
	last string
}

func (s *site) browser() *browser {
	jar, err := cookiejar.New(nil)
	s.must(err)
	return &browser{s: s, c: &http.Client{Jar: jar}}
}

func (s *site) signIn(path, email string) *browser {
	s.t.Helper()
	b := s.browser()
	p := b.get(path).form("password").fill("email", email).fill("password", password).submit()
	if strings.HasPrefix(p.path, path) || p.status != 200 {
		s.t.Fatalf("signing in as %s ended at %s (%d): %s", email, p.path, p.status, p.error())
	}
	return b
}

func (s *site) asStaff() *browser  { s.t.Helper(); return s.signIn("/admin/login", staffMail) }
func (s *site) asClient() *browser { s.t.Helper(); return s.signIn("/login", clientMail) }

// page is what a request ended at, after redirects.
type page struct {
	b      *browser
	status int
	path   string // with the query
	header http.Header
	body   string
	doc    *html.Node
}

func (b *browser) send(req *http.Request) *page {
	b.s.t.Helper()
	if b.last != "" {
		req.Header.Set("Referer", b.s.url+b.last) // as browsers do
	}
	resp, err := b.c.Do(req)
	b.s.must(err)
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	b.s.must(err)
	p := &page{b: b, status: resp.StatusCode, path: resp.Request.URL.RequestURI(), header: resp.Header, body: string(raw)}
	if p.status == http.StatusOK && strings.HasPrefix(p.header.Get("Content-Type"), "text/html") {
		b.last = p.path
	}
	p.doc, err = html.Parse(bytes.NewReader(raw))
	b.s.must(err)
	return p
}

func (b *browser) get(path string) *page {
	b.s.t.Helper()
	req, err := http.NewRequest(http.MethodGet, b.s.url+path, nil)
	b.s.must(err)
	return b.send(req)
}

func (b *browser) post(path string, v url.Values) *page {
	b.s.t.Helper()
	req, err := http.NewRequest(http.MethodPost, b.s.url+path, strings.NewReader(v.Encode()))
	b.s.must(err)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return b.send(req)
}

func attr(n *html.Node, name string) string {
	for _, a := range n.Attr {
		if a.Key == name {
			return a.Val
		}
	}
	return ""
}

func hasAttr(n *html.Node, name string) bool {
	return slices.ContainsFunc(n.Attr, func(a html.Attribute) bool { return a.Key == name })
}

func content(n *html.Node) string {
	var b strings.Builder
	for d := range n.Descendants() {
		if d.Type == html.TextNode {
			b.WriteString(d.Data)
		}
	}
	return b.String()
}

// error is the complaint a page shows, if any.
func (p *page) error() string {
	var out []string
	for n := range p.doc.Descendants() {
		if n.Type == html.ElementNode && attr(n, "role") == "alert" {
			out = append(out, content(n))
		}
	}
	return strings.Join(out, "; ")
}

// text is everything a page says.
func (p *page) text() string { return strings.Join(strings.Fields(content(p.doc)), " ") }

func (p *page) has(s string) bool { return strings.Contains(p.text(), s) }

// want fails the test unless the page was served and says all of ss.
func (p *page) want(ss ...string) *page {
	p.b.s.t.Helper()
	if p.status != 200 {
		p.b.s.t.Fatalf("%s: status %d: %s", p.path, p.status, p.error())
	}
	for _, s := range ss {
		if !p.has(s) {
			p.b.s.t.Fatalf("%s: %q missing from: %s", p.path, s, p.text())
		}
	}
	return p
}

// wantStatus fails the test if the page has another status.
func (p *page) wantStatus(code int) *page {
	p.b.s.t.Helper()
	if p.status != code {
		p.b.s.t.Fatalf("%s: status %d, want %d: %s", p.path, p.status, code, p.text())
	}
	return p
}

// webForm is a form with the values it would send.
type webForm struct {
	p      *page
	method string
	action string
	upload bool
	values url.Values
	names  []string
	button []string // values of named buttons, as name=value
}

func (p *page) forms() []*webForm {
	var out []*webForm
	for n := range p.doc.Descendants() {
		if n.DataAtom != atom.Form {
			continue
		}
		f := &webForm{p: p, method: strings.ToUpper(attr(n, "method")), action: attr(n, "action"), upload: attr(n, "enctype") == "multipart/form-data", values: url.Values{}}
		if f.action == "" {
			f.action = p.path
		}
		for d := range n.Descendants() {
			name := attr(d, "name")
			if d.Type != html.ElementNode || name == "" || hasAttr(d, "disabled") {
				continue
			}
			f.names = append(f.names, name)
			switch d.DataAtom {
			case atom.Input:
				switch attr(d, "type") {
				case "checkbox", "radio":
					if hasAttr(d, "checked") {
						f.values.Add(name, attr(d, "value"))
					}
				case "file":
				default:
					f.values.Add(name, attr(d, "value"))
				}
			case atom.Textarea:
				f.values.Add(name, strings.TrimPrefix(content(d), "\n"))
			case atom.Select:
				var chosen *html.Node
				for o := range d.Descendants() {
					if o.DataAtom == atom.Option && (chosen == nil || hasAttr(o, "selected")) {
						chosen = o
					}
				}
				if chosen != nil {
					f.values.Add(name, attr(chosen, "value"))
				}
			case atom.Button:
				f.button = append(f.button, name+"="+attr(d, "value"))
			}
		}
		out = append(out, f)
	}
	return out
}

// form finds the form with a field of this name, or posting to this path.
func (p *page) form(field string) *webForm {
	p.b.s.t.Helper()
	for _, f := range p.forms() {
		if slices.Contains(f.names, field) || strings.HasPrefix(field, "/") && f.action == field {
			return f
		}
	}
	p.b.s.t.Fatalf("%s: no form with %s", p.path, field)
	return nil
}

func (f *webForm) fill(name, value string) *webForm {
	f.p.b.s.t.Helper()
	if !slices.Contains(f.names, name) {
		f.p.b.s.t.Fatalf("%s: no field %q among %v", f.p.path, name, f.names)
	}
	f.values.Set(name, value)
	return f
}

func (f *webForm) submit() *page {
	f.p.b.s.t.Helper()
	if f.method != http.MethodPost {
		return f.p.b.get(strings.SplitN(f.action, "?", 2)[0] + "?" + f.values.Encode())
	}
	f.p.b.last = f.p.path
	if !f.upload {
		return f.p.b.post(f.action, f.values)
	}
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	for k, vs := range f.values {
		for _, v := range vs {
			f.p.b.s.must(w.WriteField(k, v))
		}
	}
	f.p.b.s.must(w.Close())
	req, err := http.NewRequest(http.MethodPost, f.p.b.s.url+f.action, &b)
	f.p.b.s.must(err)
	req.Header.Set("Content-Type", w.FormDataContentType())
	return f.p.b.send(req)
}
