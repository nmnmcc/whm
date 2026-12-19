package web

import (
	"encoding/json"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/pquerna/otp/totp"

	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/store"
)

// A visitor fills a cart, signs in, orders, and pays by bank transfer.
func TestOrder(t *testing.T) {
	s := newSite(t)
	b := s.browser()
	b.get("/store").want("Web hosting", "Starter", "Ten sites", "$10.00")
	conf := b.get(urlf("/order/%d", s.product.ID)).want("Memory", "Backups", "Certificate")
	f := conf.form("cycle")
	var ram, ips string
	for _, n := range f.names {
		if ram == "" && strings.HasPrefix(n, "option_") {
			ram = n
		}
		if strings.HasPrefix(n, "option_") {
			ips = n
		}
	}
	f.fill(ips, "9")
	if p := f.submit().wantStatus(http.StatusUnprocessableEntity); !strings.Contains(p.error(), "between 1 and 5") {
		t.Errorf("too large a quantity: %q", p.error())
	}
	f.fill(ips, "2").fill("addon", "1").submit().want("Your cart", "Starter", "Certificate", "$15.00")
	if p := b.get("/cart").form("code").fill("code", "NONSENSE").submit(); p.error() == "" {
		t.Error("an unknown promotion code passes silently")
	}
	b.get("/cart").form("code").fill("code", "welcome").submit().want("Promotion: WELCOME", "-$1.00", "$14.00")

	// Checking out needs an account, and comes back to the cart after it.
	p := b.get("/checkout")
	if p.path != "/login" {
		t.Fatalf("checking out as a guest led to %s", p.path)
	}
	p = p.form("password").fill("email", clientMail).fill("password", password).submit()
	if p.path != "/checkout" {
		t.Fatalf("signing in led to %s", p.path)
	}
	inv := p.want("$14.00", "Bank").form("gateway").submit().want("Thank you, your order has been placed.", "Unpaid")
	if len(b.get("/cart").forms()) > 2 { // language and sign-out
		t.Error("the cart is not empty after ordering")
	}
	inv.form("gateway").submit().want("IBAN DE00")

	// Staff see the money arrive and record it.
	id := strings.TrimPrefix(inv.path, "/invoices/")
	staff := s.asStaff()
	pay := staff.get("/admin/invoices/"+id+"/payment").form("ref").fill("ref", "wire-7")
	pay.submit().want("The payment has been recorded.", "Paid")
	if p := pay.submit(); p.status != http.StatusUnprocessableEntity && !p.has("already") {
		t.Errorf("the same reference was taken twice: %s", p.text())
	}
	b.get("/invoices/"+id).want("Paid", "wire-7")
	pdf := b.get("/invoices/" + id + "/pdf").wantStatus(200)
	if !strings.HasPrefix(pdf.body, "%PDF-") || !strings.HasPrefix(pdf.header.Get("Content-Disposition"), "attachment") {
		t.Errorf("not a PDF download: %v %.20q", pdf.header, pdf.body)
	}
}

// A client moves a running service to another plan, adds memory and an
// add-on, and leaves.
func TestChangeService(t *testing.T) {
	s := newSite(t)
	b := s.asClient()
	b.get("/services/1").want("Change plan", "Change options", "Order add-ons", "Memory: 1 GB")

	f := b.get("/services/1/options").form("option_1")
	f.submit().wantStatus(http.StatusUnprocessableEntity) // nothing has changed
	p := f.fill("option_1", "2").submit().want("$12.00 Monthly", "You pay $2.00 now")
	f = p.form("order").fill("option_1", "1").fill("option_3", "5")
	f.values.Set("order", strings.TrimPrefix(p.form("order").button[0], "order="))
	if q := f.submit(); strings.HasPrefix(q.path, "/invoices/") {
		t.Error("ordered at a price that was not shown")
	}
	f = p.form("order")
	f.values.Set("order", strings.TrimPrefix(f.button[0], "order="))
	f.submit().want("Change of options", "$2.00", "Unpaid")

	p = b.get("/services/1/upgrade").want("Business", "$30.00 Monthly", "You pay $20.00 now")
	f = p.form("cycle")
	f.values.Set("cycle", "monthly")
	f.submit().want("Change: Starter → Business", "$20.00", "Unpaid")

	p = b.get("/services/1/addons").want("Certificate", "$5.00")
	f = p.form("addon")
	f.values.Set("addon", "1")
	f.submit().want("Addon: Certificate", "$5.00")
	b.get("/services/1/addons").want("There are no other add-ons")

	b.get("/services/1/cancel").form("reason").fill("reason", "Moving").submit().want("Cancellation has been requested.")
	if p := b.get("/services/1/upgrade"); p.path != "/services/1" || p.error() == "" {
		t.Errorf("a service about to end offers upgrades at %s", p.path)
	}
}

func TestSignIn(t *testing.T) {
	s := newSite(t)
	try := func(email, pw string) *page {
		return s.browser().get("/login").form("password").fill("email", email).fill("password", pw).submit()
	}
	wrong, unknown := try(clientMail, "not the password"), try("nobody@example.com", "not the password")
	if wrong.status != http.StatusUnprocessableEntity || wrong.error() == "" || wrong.error() != unknown.error() {
		t.Errorf("a wrong password says %q, an unknown address %q", wrong.error(), unknown.error())
	}

	// Staff accounts are no client accounts, nor the other way round.
	if p := try(staffMail, password); p.status != http.StatusUnprocessableEntity {
		t.Errorf("staff signed in to the client area: %d", p.status)
	}
	if p := s.browser().get("/admin/login").form("password").fill("email", clientMail).fill("password", password).submit(); p.status != http.StatusUnprocessableEntity {
		t.Errorf("a client signed in to the admin area: %d", p.status)
	}

	// A new password ends every other session.
	here, there := s.asClient(), s.asClient()
	here.get("/account/password").form("current").fill("current", password).fill("password", "a whole new password").submit().want("Your password has been changed.")
	here.get("/account").want("Your account")
	if p := there.get("/account"); p.path != "/login" {
		t.Errorf("the other session is still at %s", p.path)
	}

	// Closing the account ends the rest.
	cl := need(store.GetClient(s.ctx, s.core.DB, s.client.ID))(s)
	cl.Status = "closed"
	s.must(s.core.UpdateClient(s.ctx, s.root, cl.ID, clientInput(cl), &cl))
	if p := here.get("/account"); p.path != "/login" {
		t.Errorf("a closed account still opens %s", p.path)
	}

	// After signing in, only addresses on this site are returned to.
	b := s.browser()
	for _, evil := range []string{"//evil.test/", "/%5Cevil.test/", "/%2Fevil.test"} {
		b.get("/account?next=" + evil)
		if strings.Contains(b.get("/login").path, "evil") {
			t.Errorf("followed %s", evil)
		}
	}
}

// The family name leads in Chinese, Japanese and Korean, wherever a name
// is shown or searched for.
func TestNames(t *testing.T) {
	s := newSite(t)
	b := s.asStaff()
	for _, n := range []struct{ first, last, want string }{{"三", "张", "张三"}, {"민준", "김", "김민준"}, {"Grace", "Hopper", "Grace Hopper"}, {"三", "Smith", "三 Smith"}} {
		cl := need(store.GetClient(s.ctx, s.core.DB, s.client.ID))(s)
		cl.FirstName, cl.LastName = n.first, n.last
		s.must(s.core.UpdateClient(s.ctx, s.root, cl.ID, clientInput(cl), &cl))
		b.get("/admin/clients/1").want(n.want)
		b.get("/admin/invoices").want(n.want)
		b.get("/admin/clients?q=" + url.QueryEscape(n.want)).want(n.want)
	}
}

// A sign-in lasts while it is used. Reading pages does not write the
// session, so that one still loading cannot undo a sign-out.
func TestIdle(t *testing.T) {
	s := newSite(t)
	start, after := time.Now(), time.Duration(0)
	s.core.Now = func() time.Time { return start.Add(after) }
	version := func() (v string) { // changes whenever a row is written
		s.must(s.core.DB.QueryRow(s.ctx, "SELECT string_agg(xmin::text, ' ') FROM sessions").Scan(&v))
		return v
	}
	b := s.asClient()
	b.get("/account").want("Your account")
	before := version()
	b.get("/services")
	if version() != before {
		t.Error("reading a page wrote the session")
	}
	for range 3 {
		after += 11 * time.Hour
		b.get("/account").want("Your account")
	}
	after += 13 * time.Hour
	if p := b.get("/account"); p.path != "/login" {
		t.Errorf("after 13 idle hours the session still opens %s", p.path)
	}
}

func TestLimits(t *testing.T) {
	s := newSite(t)
	s.web.logins = newLimiter(time.Hour, 3)
	b := s.browser()
	for i := range 4 {
		p := b.get("/login").form("password").fill("email", clientMail).fill("password", "wrong password").submit()
		want := http.StatusUnprocessableEntity
		if i == 3 {
			want = http.StatusTooManyRequests
		}
		p.wantStatus(want)
	}
	// The right password does not help either until the limit has passed.
	b.get("/login").form("password").fill("email", clientMail).fill("password", password).submit().wantStatus(http.StatusTooManyRequests)

	p := b.post("/login", url.Values{"email": {strings.Repeat("x", 2<<20)}})
	if p.status != http.StatusRequestEntityTooLarge && p.status != http.StatusUnprocessableEntity && p.status != http.StatusOK {
		t.Errorf("a form of 2 MB: status %d", p.status)
	}
}

func TestTwoFactor(t *testing.T) {
	s := newSite(t)
	for _, area := range []struct{ setup, login, email string }{
		{"/account/two-factor", "/login", clientMail},
		{"/admin/profile/two-factor", "/admin/login", staffMail},
	} {
		b := s.signIn(area.login, area.email)
		p := b.get(area.setup).want("Scan this code")
		var key string
		for n := range p.doc.Descendants() {
			if n.Data == "code" {
				key = content(n)
			}
		}
		p.form("code").fill("code", "000000").submit().wantStatus(http.StatusUnprocessableEntity)
		code := need(totp.GenerateCode(key, time.Now()))(s)
		b.get(area.setup).form("code").fill("code", code).submit().want("Two-factor login is on.")

		// The password alone is not enough any more.
		n := s.browser()
		p = n.get(area.login).form("password").fill("email", area.email).fill("password", password).submit()
		if p.path != area.login+"/code" {
			t.Fatalf("%s led to %s", area.login, p.path)
		}
		if q := n.get(area.setup); !strings.HasSuffix(q.path, "/login") {
			t.Errorf("signed in without the code: %s", q.path)
		}
		n.get(area.login+"/code").form("code").fill("code", "123456").submit().wantStatus(http.StatusUnprocessableEntity)
		p = n.get(area.login+"/code").form("code").fill("code", code).submit()
		if strings.Contains(p.path, "login") {
			t.Errorf("the right code led to %s: %s", p.path, p.error())
		}
		// A code works once.
		n = s.browser()
		n.get(area.login).form("password").fill("email", area.email).fill("password", password).submit()
		n.get(area.login+"/code").form("code").fill("code", code).submit().wantStatus(http.StatusUnprocessableEntity)

		off := b.get(area.setup + "/off").form("password")
		off.fill("password", "wrong password").submit().wantStatus(http.StatusUnprocessableEntity)
		off.fill("password", password).submit().want("Two-factor login is off.")
	}
}

func TestPasswordReset(t *testing.T) {
	s := newSite(t)
	links := func() []string {
		rows, err := s.core.DB.Query(s.ctx, `SELECT args->'vars'->>'link' FROM river_job WHERE kind='email' AND args->>'template'='password_reset' ORDER BY id`)
		s.must(err)
		defer rows.Close()
		var out []string
		for rows.Next() {
			var l string
			s.must(rows.Scan(&l))
			out = append(out, l)
		}
		return out
	}
	b := s.browser()
	known := b.get("/forgot").form("email").fill("email", clientMail).submit()
	unknown := b.get("/forgot").form("email").fill("email", "nobody@example.com").submit()
	if known.text() != unknown.text() || len(links()) != 1 {
		t.Errorf("the answer tells whether an account exists, or %d links were sent", len(links()))
	}
	_, path, _ := strings.Cut(links()[0], "billing.test")
	f := b.get(path).form("password").fill("password", "another good password")
	f.submit().want()
	f.submit().wantStatus(http.StatusUnprocessableEntity) // used up
	b.get("/login").form("password").fill("email", clientMail).fill("password", "another good password").submit().want("Active services")
}

// What staff write to each other stays between them.
func TestTicket(t *testing.T) {
	s := newSite(t)
	staff, client := s.asStaff(), s.asClient()
	at := urlf("/admin/tickets/%d", s.ticket.ID)
	p := staff.get(at).want("It is <b>broken</b>", "He forgot to plug it in", "note.txt", "log.txt")
	if strings.Contains(p.body, "<b>broken</b>") {
		t.Error("the subject is not escaped")
	}
	var note string
	for n := range p.doc.Descendants() {
		if h := attr(n, "href"); content(n) == "note.txt" && h != "" {
			note = h
		}
	}
	if f := staff.get(note).wantStatus(200); f.body != "for staff only" || !strings.HasPrefix(f.header.Get("Content-Disposition"), "attachment") {
		t.Errorf("attachment: %v %q", f.header, f.body)
	}

	mine := "/tickets/" + s.ticket.Mask
	c := client.get(mine).want("Looking into it", "log.txt")
	if c.has("plug it in") || c.has("note.txt") {
		t.Error("the client sees a staff note")
	}
	client.get(mine + "/files/" + note[strings.LastIndex(note, "/")+1:]).wantStatus(http.StatusNotFound)
	c.form("message").fill("message", "Any news?").submit().want("Any news?", "Customer reply")
	staff.get(at).form("message").fill("message", "Fixed now").fill("status", "closed").submit().want("Fixed now", "Closed")
	c = client.get(mine).want("Fixed now", "Closed")
	c.form("rating").fill("rating", "5").submit().want("Rated 5 of 5")

	// Staff of another department do not see it.
	d := need(store.SaveDepartment(s.ctx, s.core.DB, store.Department{Name: "Sales"}))(s)
	a := s.newStaff("sales@example.com", "support")
	need(s.core.SaveAdmin(s.ctx, s.root, core.AdminInput{ID: a.ID, RoleID: a.RoleID, Email: a.Email, Name: a.Name, Depts: []int64{d.ID}}))(s)
	sales := s.signIn("/admin/login", "sales@example.com")
	sales.get(at).wantStatus(http.StatusNotFound)
	sales.get("/admin/tickets?status=").want("There are no tickets.")
	sales.post(at+"/reply", url.Values{"message": {"x"}}).wantStatus(http.StatusNotFound)

	// A guest reads a ticket only with its key.
	open := s.browser().get("/tickets/new").form("email").fill("name", "Guest").fill("email", "guest@example.com").fill("subject", "Question").fill("message", "How much?").submit()
	open.want("How much?")
	if !strings.Contains(open.path, "key=") {
		t.Fatalf("a guest's ticket is at %s", open.path)
	}
	bare, _, _ := strings.Cut(open.path, "?")
	for _, path := range []string{bare, bare + "?key=wrong"} {
		if p := s.browser().get(path); p.status == 200 && p.has("How much?") {
			t.Errorf("anyone can read %s", path)
		}
	}
}

func TestContact(t *testing.T) {
	s := newSite(t)
	b := s.signIn("/login", "helper@example.com")
	b.get("/tickets").want("broken")
	for _, path := range []string{"/invoices", "/services", "/domains", "/quotes", "/account/profile", "/account/contacts", "/account/contacts/new", "/account/two-factor", "/account/credit", "/checkout"} {
		b.get(path).wantStatus(http.StatusForbidden)
	}
	b.get("/account/password").form("current").fill("current", password).fill("password", "the helper's own password").submit().want("Your password has been changed.")
	s.asClient() // the owner's password is untouched
}

// Other sites cannot make a visitor's browser act here.
func TestCrossSite(t *testing.T) {
	s := newSite(t)
	b := s.asStaff()
	for _, h := range []map[string]string{{"Origin": "https://evil.test"}, {"Sec-Fetch-Site": "cross-site"}, {"Sec-Fetch-Site": "same-site"}} {
		req := need(http.NewRequest(http.MethodPost, s.url+"/admin/logout", nil))(s)
		for k, v := range h {
			req.Header.Set(k, v)
		}
		b.send(req).wantStatus(http.StatusForbidden)
	}
	b.get("/admin").want("Dashboard")

	p := b.get("/admin")
	csp := p.header.Get("Content-Security-Policy")
	if !strings.Contains(csp, "default-src 'none'") || strings.Contains(csp, "unsafe") || p.header.Get("X-Content-Type-Options") != "nosniff" || p.header.Get("Cache-Control") != "no-store" {
		t.Errorf("headers: %v", p.header)
	}
	for n := range p.doc.Descendants() {
		for _, a := range n.Attr {
			if a.Key == "style" || strings.HasPrefix(a.Key, "on") {
				t.Errorf("<%s %s> would be blocked by our own policy", n.Data, a.Key)
			}
		}
	}
	for n := range p.doc.Descendants() {
		if n.Data == "link" && attr(n, "rel") == "stylesheet" {
			if css := b.get(attr(n, "href")).wantStatus(200); !strings.Contains(css.header.Get("Cache-Control"), "immutable") {
				t.Errorf("stylesheet: %v", css.header)
			}
		}
	}
}

// A record can be added, changed and removed, and mistakes are explained.
func TestRecords(t *testing.T) {
	s := newSite(t)
	b := s.asStaff()
	p := b.get("/admin/catalog/groups/new").form("slug").fill("name", "Servers").fill("slug", "Not Valid").submit()
	p.wantStatus(http.StatusUnprocessableEntity)
	if p.error() == "" || p.form("slug").values.Get("name") != "Servers" {
		t.Errorf("a rejected form forgot what was typed or why: %q", p.error())
	}
	p.form("slug").fill("slug", "web").submit().wantStatus(http.StatusUnprocessableEntity) // taken
	p.form("slug").fill("slug", "servers").submit().want("Saved.", "Servers")
	b.get("/admin/catalog/groups").want("/store/servers")

	for path, taken := range map[string][2]string{
		"/admin/setup/currencies/new":   {"code", "usd"},
		"/admin/catalog/tlds/new":       {"tld", "COM"},
		"/admin/catalog/promotions/new": {"code", "welcome"},
	} {
		f := b.get(path).form(taken[0]).fill(taken[0], taken[1])
		if strings.Contains(path, "promotions") {
			f.fill("value", "10")
		}
		if p := f.submit(); p.status != http.StatusUnprocessableEntity || !strings.Contains(p.error(), "exists") {
			t.Errorf("%s: adding what exists: %d %q", path, p.status, p.error())
		}
	}

	groups := need(store.ListProductGroups(s.ctx, s.core.DB))(s)
	for _, g := range groups {
		p := b.post(urlf("/admin/catalog/groups/%d/delete", g.ID), nil)
		if g.Slug == "web" && !strings.Contains(p.error(), "still in use") {
			t.Errorf("deleting a group with products: %q", p.error())
		}
		if g.Slug == "servers" {
			p.want("Deleted.")
		}
	}
	b.get("/admin/logs/activity").want("Saved product group", "Deleted product group")

	// A price list survives the trip through the form.
	p = b.get(urlf("/admin/catalog/products/%d", s.product.ID))
	p.form("slug").fill("price_USD_annually", "100.5").fill("price_USD_monthly", "").submit().want("Saved.")
	prices := need(store.ProductPrices(s.ctx, s.core.DB, s.product.ID))(s)
	if len(prices) != 1 || prices[0].Cycle != "annually" || prices[0].Price != 10050 {
		t.Errorf("prices are %+v", prices)
	}
	p.form("slug").fill("price_USD_annually", "ten").submit().wantStatus(http.StatusOK)
}

// Staff acting as a client leave their own name in the log.
func TestSignInAsClient(t *testing.T) {
	s := newSite(t)
	b := s.asStaff()
	b.post(urlf("/admin/clients/%d/login", s.client.ID), nil).want("Back to admin", "Active services")
	b.get("/account/profile").form("company").fill("company", "Analytical Ltd").submit().want("Your details have been saved.")
	var actor string
	s.must(s.core.DB.QueryRow(s.ctx, `SELECT actor FROM activity_log WHERE client_id=$1 ORDER BY id DESC LIMIT 1`, s.client.ID).Scan(&actor))
	if actor != "admin:1" {
		t.Errorf("the change is logged as made by %s", actor)
	}
	b.post("/logout", nil)
	b.get("/admin").want("Dashboard")
}

// Managing staff does not mean becoming all-powerful.
func TestEscalation(t *testing.T) {
	s := newSite(t)
	hr := s.newStaff("hr@example.com", "admins", "support")
	b := s.signIn("/admin/login", "hr@example.com")
	role := b.get("/admin/setup/roles/new").form("permissions").fill("name", "Sneaky").fill("permissions", "all").submit()
	role.wantStatus(http.StatusUnprocessableEntity)
	b.get("/admin/setup/roles/new").form("permissions").fill("name", "Helpers").fill("permissions", "support").submit().want("Saved.")
	b.get("/admin/setup/staff/1").form("email").fill("password", "taken over by hr").submit().wantStatus(http.StatusUnprocessableEntity)
	own := b.get(urlf("/admin/setup/staff/%d", hr.ID))
	own.form("email").fill("role", "1").submit().wantStatus(http.StatusUnprocessableEntity)
	b.post("/admin/setup/staff/1/two-factor-off", nil)
	b.get("/admin/setup/api-keys/new").form("admin").fill("admin", "1").fill("description", "x").submit().wantStatus(http.StatusUnprocessableEntity)
	s.asStaff() // root's password still works
}

// api calls the JSON API.
func (s *site) api(key, method, path, body string) (int, map[string]any) {
	s.t.Helper()
	req := need(http.NewRequest(method, s.url+"/api/v1"+path, strings.NewReader(body)))(s)
	if id, secret, ok := strings.Cut(key, ":"); ok {
		req.SetBasicAuth(id, secret)
	}
	resp := need(http.DefaultClient.Do(req))(s)
	defer resp.Body.Close()
	raw := need(io.ReadAll(resp.Body))(s)
	out := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &out); err != nil {
			s.t.Fatalf("%s %s: %v in %s", method, path, err, raw)
		}
	}
	return resp.StatusCode, out
}

func TestAPI(t *testing.T) {
	s := newSite(t)
	key := func(admin int64, nets ...netip.Prefix) string {
		id, secret, err := s.core.CreateAPIKey(s.ctx, s.root, admin, "test", nets)
		s.must(err)
		return id + ":" + secret
	}
	root := key(1)
	expect := func(key, method, path, body string, want int) map[string]any {
		t.Helper()
		got, out := s.api(key, method, path, body)
		if got != want {
			t.Errorf("%s %s: status %d, want %d: %v", method, path, got, want, out)
		}
		return out
	}

	expect("", "GET", "", "", 401)
	expect("nobody:nothing", "GET", "/clients", "", 401)
	expect(root+"x", "GET", "/clients", "", 401)
	expect(key(1, netip.MustParsePrefix("192.0.2.0/24")), "GET", "/clients", "", 401)
	support := key(s.newStaff("support@example.com", "support").ID)
	expect(support, "GET", "/clients", "", 403)
	expect(support, "GET", "/tickets", "", 200)
	expect(root, "GET", "/nonsense", "", 404)
	expect(root, "GET", "/clients/999", "", 404)

	// The description is complete: every reading route in it works.
	docs := expect(root, "GET", "", "", 200)
	n := 0
	for _, r := range docs["routes"].([]any) {
		r := r.(map[string]any)
		if r["method"] != "GET" {
			continue
		}
		n++
		path := strings.TrimPrefix(r["path"].(string), "/api/v1")
		path = strings.NewReplacer("{id}", "1", "{name}", "income").Replace(path)
		want := 200
		if strings.HasSuffix(path, "/usage") {
			want = 422 // the manual module has none
		}
		out := expect(root, "GET", path, "", want)
		if text, _ := json.Marshal(out); strings.Contains(string(text), "argon2") || strings.Contains(strings.ToLower(string(text)), "password_hash") {
			t.Errorf("%s shows a password hash", path)
		}
	}
	if n < 20 {
		t.Errorf("only %d routes described", n)
	}

	cl := expect(root, "POST", "/clients", `{"email":"new@example.com","first_name":"New","last_name":"One","country":"US","currency":"USD","password":"long enough to pass"}`, 201)
	at := urlf("/clients/%v", cl["id"])
	expect(root, "POST", "/clients", `{"email":"new@example.com","first_name":"New","last_name":"One","country":"US","currency":"USD","password":"long enough to pass"}`, 422)
	expect(root, "PATCH", at, `{"frist_name":"Typo"}`, 400)
	expect(root, "PATCH", at, `not json`, 400)
	expect(root, "PATCH", at, `{} {}`, 400)
	got := expect(root, "PATCH", at, `{"company":"One Ltd","notes":"vip"}`, 200)
	if got["company"] != "One Ltd" || got["first_name"] != "New" || got["notes"] != "vip" || got["status"] != "active" {
		t.Errorf("after a partial change: %v", got)
	}

	inv := expect(root, "POST", "/invoices", urlf(`{"client_id":%v,"items":[{"description":"Work","amount":5000}]}`, cl["id"]), 201)
	if inv["total"] != 5000.0 || inv["status"] != "unpaid" {
		t.Errorf("invoice: %v", inv)
	}
	pay := urlf("/invoices/%v/payments", inv["id"])
	expect(root, "POST", pay, `{"gateway":"cash","ref":"r1","amount":2000}`, 201)
	again := expect(root, "POST", pay, `{"gateway":"cash","ref":"r1","amount":2000}`, 201)
	if again["paid"] != 2000.0 {
		t.Errorf("a repeated payment counted twice: %v", again["paid"])
	}

	// A reply is made by the key's account whatever the body claims.
	expect(support, "POST", urlf("/tickets/%d/replies", s.ticket.ID), `{"message":"hi","admin_id":1}`, 400)
	expect(support, "POST", urlf("/tickets/%d/replies", s.ticket.ID), `{"message":"hi"}`, 201)

	closer := key(s.newStaff("clerk@example.com", "clients").ID)
	expect(closer, "PATCH", at, `{"status":"closed"}`, 403)
	expect(root, "PATCH", at, `{"status":"closed"}`, 200)

	// Disabling an account disables its keys.
	a := need(store.GetAdminByEmail(s.ctx, s.core.DB, "support@example.com"))(s)
	need(s.core.SaveAdmin(s.ctx, s.root, core.AdminInput{ID: a.ID, RoleID: a.RoleID, Email: a.Email, Name: a.Name, Disabled: true}))(s)
	expect(support, "GET", "/tickets", "", 401)
}

// A webhook that does not prove where it comes from changes nothing.
func TestWebhook(t *testing.T) {
	s := newSite(t)
	for _, path := range []string{"/gateway/stripe/webhook", "/gateway/banktransfer/webhook", "/gateway/none/webhook"} {
		s.browser().post(path, url.Values{"x": {"y"}}).wantStatus(http.StatusNotFound)
	}
	s.must(s.core.SavePluginConfig(s.ctx, s.root, "gateway", "stripe", s.core.Gateways["stripe"].Fields(),
		core.PluginState{Enabled: true, Config: map[string]string{"secret_key": "sk_test_x", "webhook_secret": "whsec_x"}}))
	s.browser().post("/gateway/stripe/webhook", url.Values{"type": {"checkout.session.completed"}}).wantStatus(http.StatusBadRequest)
}
