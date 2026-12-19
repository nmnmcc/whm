package web

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// crawl visits every page reachable by links from start, below prefix.
func (b *browser) crawl(start string, skip func(string) bool) map[string]*page {
	b.s.t.Helper()
	seen := map[string]*page{}
	todo := []string{start}
	for len(todo) > 0 {
		path := todo[0]
		todo = todo[1:]
		if seen[path] != nil || skip(path) {
			continue
		}
		p := b.get(path)
		seen[path] = p
		if p.status != http.StatusOK {
			b.s.t.Errorf("%s: status %d: %s", path, p.status, p.error())
		}
		if !strings.HasPrefix(p.header.Get("Content-Type"), "text/html") {
			continue
		}
		for n := range p.doc.Descendants() {
			if href := attr(n, "href"); n.DataAtom == atom.A && strings.HasPrefix(href, "/") {
				todo = append(todo, strings.SplitN(href, "#", 2)[0])
			}
		}
	}
	return seen
}

// onlyAdmin and onlyClient keep a crawl inside one area.
func onlyAdmin(p string) bool  { return !strings.HasPrefix(p, "/admin") }
func onlyClient(p string) bool { return strings.HasPrefix(p, "/admin") || strings.HasPrefix(p, "/a/") }

// checkMarkup looks for mistakes that make a page hard to use with a screen
// reader or keyboard, and for placeholders that were never filled in.
func checkMarkup(t *testing.T, path string, p *page) {
	t.Helper()
	ids := map[string]bool{}
	labelled := map[string]bool{}
	for n := range p.doc.Descendants() {
		if id := attr(n, "id"); id != "" {
			if ids[id] {
				t.Errorf("%s: two elements have the id %q", path, id)
			}
			ids[id] = true
		}
		if n.DataAtom == atom.Label {
			labelled[attr(n, "for")] = true
		}
	}
	for n := range p.doc.Descendants() {
		switch n.DataAtom {
		case atom.Input, atom.Select, atom.Textarea:
			inLabel := false
			for a := range n.Ancestors() {
				inLabel = inLabel || a.DataAtom == atom.Label
			}
			if attr(n, "type") != "hidden" && !inLabel && attr(n, "aria-label") == "" && !labelled[attr(n, "id")] {
				t.Errorf("%s: field %q has no label", path, attr(n, "name"))
			}
		case atom.Button, atom.A:
			if strings.TrimSpace(content(n)) == "" && attr(n, "aria-label") == "" {
				t.Errorf("%s: a %s without text (%s)", path, n.Data, attr(n, "href"))
			}
		}
		if n.Type == html.TextNode && (strings.Contains(n.Data, "%!") || strings.Contains(n.Data, "<nil>")) {
			t.Errorf("%s: shows %q", path, n.Data)
		}
	}
}

// Every page staff and clients can reach by links works, and submitting a
// form as it is shown changes nothing and fails for no reason.
func TestEveryPage(t *testing.T) {
	s := newSite(t)
	s.core.Audit(s.ctx, s.root, s.client.ID, "Something happened")
	for _, area := range []struct {
		name  string
		b     *browser
		start string
		skip  func(string) bool
		min   int
	}{
		{"admin", s.asStaff(), "/admin", onlyAdmin, 90},
		{"client", s.asClient(), "/", onlyClient, 35},
		{"guest", s.browser(), "/", onlyClient, 15},
	} {
		pages := area.b.crawl(area.start, area.skip)
		if len(pages) < area.min {
			t.Errorf("%s: only %d pages found", area.name, len(pages))
		}
		forms := 0
		for path, p := range pages {
			checkMarkup(t, path, p)
			for _, f := range p.forms() {
				// Forms that post to their own page edit what it shows.
				if f.method != http.MethodPost || f.action != p.path || !strings.HasPrefix(path, "/admin") ||
					strings.Contains(path, "/new") || strings.HasPrefix(path, "/admin/profile") || slices.Contains([]string{"/admin/clients/message"}, path) ||
					strings.HasSuffix(path, "/refund") || strings.HasSuffix(path, "/payment") || strings.HasSuffix(path, "/credit") {
					continue
				}
				forms++
				if r := f.submit(); r.status != http.StatusOK {
					t.Errorf("%s: submitting the form unchanged gives %d: %s", path, r.status, r.error())
				} else if a, b := formState(p), formState(area.b.get(path)); a != b {
					t.Errorf("%s: submitting the form unchanged changed the page\nbefore: %s\nafter:  %s", path, a, b)
				}
			}
		}
		if area.name == "admin" && forms < 30 {
			t.Errorf("only %d forms submitted", forms)
		}
		t.Logf("%s: %d pages, %d forms submitted", area.name, len(pages), forms)
	}
}

// formState is the part of a page that must survive a no-op edit: the
// values of its forms.
func formState(p *page) string {
	var out []string
	for _, f := range p.forms() {
		if f.method == http.MethodPost {
			out = append(out, f.action+"?"+f.values.Encode())
		}
	}
	return strings.Join(out, "\n")
}

// Nobody reaches a page or an action of the admin area without the
// permission for it, nor the records of another client.
func TestAccess(t *testing.T) {
	s := newSite(t)
	noFollow := func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

	type action struct {
		path   string
		values url.Values
	}
	collect := func(pages map[string]*page) (gets []string, posts []action) {
		for path, p := range pages {
			gets = append(gets, path)
			for _, f := range p.forms() {
				if f.method == http.MethodPost {
					posts = append(posts, action{f.action, f.values})
				}
			}
		}
		slices.Sort(gets)
		return gets, posts
	}

	gets, posts := collect(s.asStaff().crawl("/admin", onlyAdmin))
	s.newStaff("nobody@example.com")
	powerless, guest := s.signIn("/admin/login", "nobody@example.com"), s.browser()
	client := s.asClient()
	for _, b := range []*browser{powerless, guest, client} {
		b.c.CheckRedirect = noFollow
	}
	open := func(path string) bool { // what any staff account may use
		path, _, _ = strings.Cut(path, "?")
		return path == "/admin" || strings.HasPrefix(path, "/admin/profile") || path == "/admin/search" || !strings.HasPrefix(path, "/admin") || path == "/admin/logout"
	}
	for _, path := range gets {
		for _, b := range []*browser{guest, client} {
			if p := b.get(path); p.status != http.StatusSeeOther || p.header.Get("Location") != "/admin/login" {
				t.Errorf("GET %s without a staff account: status %d to %q", path, p.status, p.header.Get("Location"))
			}
		}
		if p := powerless.get(path); !open(path) && p.status != http.StatusForbidden {
			t.Errorf("GET %s without permission: status %d", path, p.status)
		}
	}
	for _, a := range posts {
		if open(a.path) {
			continue
		}
		if p := guest.post(a.path, a.values); p.status != http.StatusSeeOther || p.header.Get("Location") != "/admin/login" {
			t.Errorf("POST %s as a guest: status %d", a.path, p.status)
		}
		if p := powerless.post(a.path, a.values); p.status != http.StatusForbidden {
			t.Errorf("POST %s without permission: status %d", a.path, p.status)
		}
	}

	// Whatever one client sees that is numbered belongs to them alone.
	gets, posts = collect(s.asClient().crawl("/", onlyClient))
	s.newClient("eve@example.com")
	eve := s.signIn("/login", "eve@example.com")
	eve.c.CheckRedirect = noFollow
	private := func(path string) bool {
		path, _, _ = strings.Cut(path, "?")
		for _, pre := range []string{"/services/", "/domains/", "/invoices/", "/quotes/", "/tickets/", "/account/emails/", "/account/contacts/", "/account/payment-methods/"} {
			if rest, ok := strings.CutPrefix(path, pre); ok && rest != "new" {
				return true
			}
		}
		return false
	}
	n := 0
	for _, path := range gets {
		if private(path) {
			n++
			if p := eve.get(path); p.status != http.StatusNotFound {
				t.Errorf("GET %s as another client: status %d", path, p.status)
			}
		}
	}
	for _, a := range posts {
		if private(a.path) {
			n++
			if p := eve.post(a.path, a.values); p.status != http.StatusNotFound {
				t.Errorf("POST %s as another client: status %d", a.path, p.status)
			}
		}
	}
	if n < 15 {
		t.Errorf("only %d private addresses tried", n)
	}
}
