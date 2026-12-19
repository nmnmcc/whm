package web

import (
	"context"
	"go/ast"
	"go/parser"
	"go/token"
	"log/slog"
	"maps"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"unicode"

	"github.com/riverqueue/river"

	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/gateway/banktransfer"
	"github.com/nmnmcc/whm/internal/gateway/stripe"
)

// phrases collects what the program says from its source: every string in
// this package that reads like text, what documents say, and every format
// given to Userf.
func phrases(t *testing.T) map[string]string {
	t.Helper()
	out := map[string]string{}
	text := regexp.MustCompile(`^[A-Z0-9%].*[a-z]|^[a-z-]+ [a-z]`)
	code := regexp.MustCompile(`[<>{}=]|^X-|^[A-Z][A-Za-z]+(-[A-Z][A-Za-z]*)+$|^(GET|POST|PATCH|DELETE) |^(%[a-z]|[^A-Za-z]|_)*$|^%s/|noreply|^%[.0-9]*[a-z] [KM]?B$|^field check$`)
	files, err := filepath.Glob("../*/*.go")
	if err != nil {
		t.Fatal(err)
	}
	for _, sub := range []string{"../gateway/*/*.go", "../registrar/*/*.go", "../provision/*/*.go"} {
		more, _ := filepath.Glob(sub)
		files = append(files, more...)
	}
	fset := token.NewFileSet()
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") || name == "../web/api.go" { // the API speaks English
			continue
		}
		f, err := parser.ParseFile(fset, name, nil, parser.SkipObjectResolution)
		if err != nil {
			t.Fatal(err)
		}
		add := func(e ast.Expr) {
			if l, ok := e.(*ast.BasicLit); ok && l.Kind == token.STRING {
				if s, err := strconv.Unquote(l.Value); err == nil && text.MatchString(s) && !code.MatchString(s) {
					out[s] = fset.Position(l.Pos()).String()
				}
			}
		}
		web := strings.HasPrefix(name, "../web/")
		var visit func(n ast.Node) bool
		visit = func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.CallExpr:
				fn := ""
				switch x := n.Fun.(type) {
				case *ast.SelectorExpr:
					fn = x.Sel.Name
				case *ast.Ident:
					fn = x.Name
				}
				switch fn {
				case "WriteString", "Error", "Warn", "Info", "Debug", "Errorf", "panic", "Audit":
					return false
				case "New": // an error is for visitors when it is a sentence
					if len(n.Args) == 1 {
						if l, ok := n.Args[0].(*ast.BasicLit); ok && !strings.HasSuffix(l.Value, `."`) {
							return false
						}
					}
				case "T": // a label on a document
					if l, ok := n.Args[0].(*ast.BasicLit); ok && !web {
						s, _ := strconv.Unquote(l.Value)
						out[s] = fset.Position(l.Pos()).String()
					}
				case "Change": // its text is for the activity log
					for _, a := range n.Args {
						if f, ok := a.(*ast.FuncLit); ok {
							ast.Inspect(f, visit)
						}
					}
					return false
				case "Userf":
					if l, ok := n.Args[0].(*ast.BasicLit); ok {
						if s, _ := strconv.Unquote(l.Value); s != "%v" {
							out[s] = fset.Position(l.Pos()).String()
						}
					}
				}
			case *ast.KeyValueExpr: // a setting of a plugin
				if k, ok := n.Key.(*ast.Ident); ok && !web && (k.Name == "Label" || k.Name == "Description") {
					if l, ok := n.Value.(*ast.BasicLit); ok {
						s, _ := strconv.Unquote(l.Value)
						out[s] = fset.Position(l.Pos()).String()
					}
				}
			case *ast.BasicLit:
				if web {
					add(n)
				}
			}
			return true
		}
		ast.Inspect(f, visit)
	}
	return out
}

func TestTranslations(t *testing.T) {
	ps := phrases(t)
	for _, code := range []int{400, 403, 404, 413, 422, 429, 500} {
		ps[http.StatusText(code)] = "server.go"
	}
	for _, g := range []gateway.Gateway{banktransfer.New(), stripe.New()} {
		ps[g.Label()] = g.Name()
	}
	// States are shown as the database names them.
	schema, err := os.ReadFile("../db/migrations/00001_schema.sql")
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range regexp.MustCompile(`(?:status|stage|priority) .*IN \(([^)]*)\)`).FindAllStringSubmatch(string(schema), -1) {
		for s := range strings.SplitSeq(m[1], ",") {
			ps[humanise(strings.Trim(s, "'"))] = "schema"
		}
	}
	for _, j := range []river.JobArgs{core.ProvisionArgs{}, core.DomainArgs{}, core.EmailArgs{}, core.ChargeArgs{}, core.DailyArgs{}} {
		ps[humanise(j.Kind())] = "jobs.go"
	}
	verbs := regexp.MustCompile(`%(\[\d\])?[a-z%]`)
	for code, m := range translations {
		missing := []string{}
		for p := range ps {
			if m[p] == "" {
				missing = append(missing, strconv.Quote(p)+"  "+ps[p])
			}
		}
		slices.Sort(missing)
		if len(missing) > 0 {
			t.Errorf("%s lacks %d phrases:\n%s", code, len(missing), strings.Join(missing, "\n"))
		}
		for p, s := range m {
			a, b := verbs.FindAllString(p, -1), verbs.FindAllString(s, -1)
			slices.Sort(a)
			slices.Sort(b)
			if !slices.Equal(a, b) && !strings.Contains(s, "%[") {
				t.Errorf("%s: %q and %q take different values", code, p, s)
			}
		}
	}
}

// untranslated is a log that keeps what the interface could not say.
type untranslated struct {
	slog.Handler
	mu   sync.Mutex
	seen map[string]string // phrase to where it was first met
	path string
}

func (u *untranslated) Enabled(context.Context, slog.Level) bool { return true }

func (u *untranslated) Handle(_ context.Context, r slog.Record) error {
	if r.Message == "no translation" {
		r.Attrs(func(a slog.Attr) bool {
			if a.Key == "text" {
				u.mu.Lock()
				defer u.mu.Unlock()
				if _, ok := u.seen[a.Value.String()]; !ok {
					u.seen[a.Value.String()] = u.path
				}
			}
			return true
		})
	}
	return nil
}

// Words that are put together while the program runs, such as states and
// billing cycles, only show up on the pages themselves.
func TestTranslatedPages(t *testing.T) {
	s := newSite(t)
	u := &untranslated{seen: map[string]string{}}
	s.web.log = slog.New(u)
	for _, b := range []*browser{s.asStaff(), s.asClient(), s.browser()} {
		b.post("/language", url.Values{"lang": {"zh-CN"}})
		b.crawl("/admin", func(p string) bool { u.path = p; return onlyAdmin(p) })
		b.crawl("/", func(p string) bool { u.path = p; return onlyClient(p) })
	}
	// Names and what people wrote stay as they are.
	names := regexp.MustCompile(`^(Ada.*|Root|Alpha|eu|USD|Business|Starter.*|Web hosting|Friends|First steps|Upload a site|We have moved|New site|` +
		`It is <b>broken</b>|Your invoice|My Hosting Company|example\.com|NameSilo|cPanel & WHM)$`)
	for _, p := range slices.Sorted(maps.Keys(u.seen)) {
		if !strings.ContainsFunc(p, func(r rune) bool { return unicode.Is(unicode.Han, r) }) && !names.MatchString(p) {
			t.Errorf("%s: %q is not translated", u.seen[p], p)
		}
	}
}
