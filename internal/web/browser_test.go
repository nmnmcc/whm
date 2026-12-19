package web

import (
	"encoding/json"
	"maps"
	"os"
	"os/exec"
	"slices"
	"testing"
)

// TestBrowser runs testdata/browser.spec.js against the site: what only a
// real browser can tell, such as blocked styles, scripts and layout. The
// development environment provides Playwright; elsewhere it is skipped.
func TestBrowser(t *testing.T) {
	if _, err := exec.LookPath("playwright"); err != nil {
		t.Skip("playwright is not installed")
	}
	s := newSite(t)
	html := func(pages map[string]*page) []string {
		maps.DeleteFunc(pages, func(_ string, p *page) bool { return p.header.Get("Content-Disposition") != "" })
		return slices.Sorted(maps.Keys(pages))
	}
	site := need(json.Marshal(map[string]any{
		"url": s.url, "password": password,
		"staff":  map[string]any{"email": staffMail, "login": "/admin/login", "pages": html(s.asStaff().crawl("/admin", onlyAdmin))},
		"client": map[string]any{"email": clientMail, "login": "/login", "pages": html(s.asClient().crawl("/", onlyClient))},
	}))(s)
	cmd := exec.CommandContext(s.ctx, "playwright", "test", "--config=testdata", "--reporter=line", "--output="+t.TempDir())
	cmd.Env = append(os.Environ(), "WHM_SITE="+string(site))
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Errorf("%v\n%s", err, out)
	}
}
