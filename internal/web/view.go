package web

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"net/url"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/a-h/templ"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/extension"

	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

//go:generate go tool templ generate

// assets maps static file names to URLs carrying a hash of the content.
var assets = func() map[string]string {
	m := map[string]string{}
	files, err := fs.Glob(staticFiles, "static/*")
	if err != nil {
		panic(err)
	}
	for _, f := range files {
		b, err := staticFiles.ReadFile(f)
		if err != nil {
			panic(err)
		}
		sum := sha256.Sum256(b)
		m[path.Base(f)] = "/" + f + "?v=" + hex.EncodeToString(sum[:6])
	}
	return m
}()

// asset is the URL of a static file.
func asset(name string) string {
	u, ok := assets[name]
	if !ok {
		panic("web: no static file " + name)
	}
	return u
}

// md renders staff-written text. Raw HTML in the source is dropped and
// dangerous link schemes are neutralised (goldmark's default).
var md = goldmark.New(goldmark.WithExtensions(extension.Table, extension.Strikethrough, extension.Linkify))

func markdown(s string) templ.Component {
	var b bytes.Buffer
	err := md.Convert([]byte(s), &b)
	return templ.Raw(b.String(), err)
}

func byteSize(n int64) string {
	switch {
	case n >= 1<<20:
		return fmt.Sprintf("%.1f MB", float64(n)/(1<<20))
	case n >= 1<<10:
		return fmt.Sprintf("%.0f KB", float64(n)/(1<<10))
	}
	return fmt.Sprintf("%d B", n)
}

// render writes a page around a component. It is rendered into a buffer
// first, so an error half-way never sends half a page.
func (c *reqCtx) render(title string, body templ.Component) error {
	flash := c.s.sessions.PopString(c, keyFlash)
	var b bytes.Buffer
	if err := layout(c, c.T(title), flash, body).Render(c, &b); err != nil {
		return fmt.Errorf("web: %s: %w", c.r.URL.Path, err)
	}
	h := c.w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", "no-store")
	if c.status != 0 {
		c.w.WriteHeader(c.status)
	}
	_, err := b.WriteTo(c.w)
	return ignoreGone(c, err)
}

// showForm renders a page that is just a form.
func (c *reqCtx) showForm(title string, f *form) error { return c.render(title, formView(c, f)) }

// showList renders a page that is mainly a table.
func (c *reqCtx) showList(title string, l listPage) error { return c.render(title, listView(c, l)) }

// ignoreGone drops write errors caused by the visitor closing the
// connection.
func ignoreGone(c *reqCtx, err error) error {
	if c.r.Context().Err() == nil {
		return err
	}
	return nil
}

func (c *reqCtx) settings() *core.Settings { return c.s.core.Settings() }

// adminArea reports whether the page belongs to the admin area.
func (c *reqCtx) adminArea() bool { return c.admin != nil && c.active("/admin/") }

// active reports whether the page lies in the section of a navigation
// entry: at path or, unless that is a start page, anywhere below it.
func (c *reqCtx) active(path string) bool {
	cur := c.r.URL.Path
	if path == "/admin" {
		return cur == path
	}
	return cur == strings.TrimSuffix(path, "/") || strings.HasPrefix(cur, strings.TrimSuffix(path, "/")+"/")
}

// currencies lists the currencies on offer, the default first.
func (c *reqCtx) currencies() []store.Currency {
	if c.curs == nil {
		var err error
		if c.curs, err = store.ListCurrencies(c, c.s.core.DB); err != nil {
			c.s.log.Error("list currencies", "err", err)
		}
	}
	return c.curs
}

// money formats an amount in a currency.
func (c *reqCtx) money(code string, a money.Amount) string {
	for _, cur := range c.currencies() {
		if cur.Code == code {
			return cur.Format(a)
		}
	}
	return a.String() + " " + code
}

// decimals is the number of decimals of a currency.
func (c *reqCtx) decimals(code string) int {
	for _, cur := range c.currencies() {
		if cur.Code == code {
			return int(cur.Decimals)
		}
	}
	return 2
}

// time shows a moment in the operator's time zone.
func (c *reqCtx) years(n int16) string {
	if n == 1 {
		return c.T("1 year")
	}
	return c.T("%d years", n)
}

func (c *reqCtx) time(t time.Time) string {
	if t.IsZero() {
		return "–"
	}
	return t.In(c.s.core.Location()).Format("2006-01-02 15:04")
}

// timep is time for moments that may not have come yet.
func (c *reqCtx) timep(t *time.Time) string {
	if t == nil {
		return c.time(time.Time{})
	}
	return c.time(*t)
}

// day shows a date, or a dash when there is none.
func day(d date.Date) string {
	if d.IsZero() {
		return "–"
	}
	return d.String()
}

// A table is a list as most admin pages show it.
type table struct {
	Cols  []string
	Rows  [][]cell
	Empty string
}

type cell struct {
	Text   string
	Href   string
	Badge  string // status shown as a coloured label
	Num    bool
	Post   string // renders a button posting to this path
	Phrase bool   // Text belongs to the interface and is translated
}

func text(s string) cell                   { return cell{Text: s} }
func num(v any) cell                       { return cell{Text: fmt.Sprint(v), Num: true} }
func amount(s string) cell                 { return cell{Text: s, Num: true} }
func badge(status string) cell             { return cell{Text: humanise(status), Badge: status} }
func link(s, href string, a ...any) cell   { return cell{Text: s, Href: fmt.Sprintf(href, a...)} }
func button(s, path string, a ...any) cell { return cell{Text: s, Post: fmt.Sprintf(path, a...)} }

func yes(b bool) cell {
	if b {
		return cell{Text: "Yes", Phrase: true}
	}
	return cell{}
}

func (t *table) add(cells ...cell) { t.Rows = append(t.Rows, cells) }

// listPage is a table with everything around it.
type listPage struct {
	Intro   string
	Filters []*field // GET form above the table
	Actions []cell   // links shown as buttons
	Table   table
	Pager   *pager
	Form    *form // add form below the table, for short records
}

// pager links the pages of a long list.
type pager struct {
	Page, Pages int
	Total       int64
	query       url.Values
	path        string
}

const perPage = 50

// paged reads the requested page number.
func (c *reqCtx) paged() (store.Page, int) {
	n, _ := strconv.Atoi(c.r.URL.Query().Get("page"))
	if n < 1 || n > 1_000_000 {
		n = 1
	}
	return store.Page{Limit: perPage, Offset: (n - 1) * perPage}, n
}

func (c *reqCtx) pager(n int, total int64) *pager {
	return &pager{Page: n, Pages: int((total + perPage - 1) / perPage), Total: total, query: c.r.URL.Query(), path: c.r.URL.Path}
}

// openPager is for logs, whose total is not counted: a full page means
// there may be another.
func (c *reqCtx) openPager(n, got int) *pager {
	p := c.pager(n, 0)
	p.Pages = n
	if got == perPage {
		p.Pages++
	}
	return p
}

// link is the address of page n with the current filters.
func (p *pager) link(n int) string {
	p.query.Set("page", strconv.Itoa(n))
	return p.path + "?" + p.query.Encode()
}

// filter builds a GET filter field from the query string.
func (c *reqCtx) filter(kind, name, label string, opts ...option) *field {
	return &field{Kind: kind, Name: name, Label: label, Value: c.r.URL.Query().Get(name), Options: opts}
}

func anyOf(label string, vals ...string) []option {
	return append([]option{{Label: label}}, choices(vals...)...)
}

// download sends a file to be saved, never displayed.
func (c *reqCtx) download(name, contentType string, body []byte) error {
	h := c.w.Header()
	h.Set("Content-Type", contentType)
	h.Set("Content-Disposition", contentDisposition("attachment", name))
	h.Set("Cache-Control", "no-store")
	_, err := c.w.Write(body)
	return ignoreGone(c, err)
}

func contentDisposition(kind, name string) string {
	ascii := strings.Map(func(r rune) rune {
		if r < ' ' || r > '~' || r == '"' || r == '\\' {
			return '_'
		}
		return r
	}, name)
	return fmt.Sprintf(`%s; filename="%s"; filename*=UTF-8''%s`, kind, ascii, url.PathEscape(name))
}

// urlf builds an address on this site.
func urlf(format string, args ...any) string { return fmt.Sprintf(format, args...) }

// query reads a parameter of the address.
func (c *reqCtx) query(name string) string { return c.r.URL.Query().Get(name) }

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

func acceptTypes(c *reqCtx) string { return strings.Join(c.settings().AttachmentTypes, ",") }

func taxLabel(c *reqCtx, name string, rate int32, inclusive bool) string {
	l := name + " " + formatRate(int64(rate)) + "%"
	if inclusive {
		l += " (" + c.T("included") + ")"
	}
	return l
}
