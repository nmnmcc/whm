// Package web is the HTTP interface: the client area, the admin area and
// the JSON API. Handlers translate requests into calls to package core and
// results into pages; they hold no business rules.
//
// Pages are rendered on the server and work without JavaScript.
package web

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"runtime/debug"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/alexedwards/scs/pgxstore"
	"github.com/alexedwards/scs/v2"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/store"
)

//go:embed static
var staticFiles embed.FS

// Options configures New.
type Options struct {
	Core       *core.Core
	Log        *slog.Logger
	Secure     bool   // served over HTTPS: cookies get Secure, responses HSTS
	TrustProxy bool   // take the client address from X-Forwarded-For
	SourceURL  string // where users get the source code (AGPL section 13)
}

// Server serves the web interface.
type Server struct {
	core       *core.Core
	log        *slog.Logger
	sessions   *scs.SessionManager
	sessionDB  *pgxstore.PostgresStore
	logins     *limiter
	posts      *limiter
	api        *limiter
	mux        *http.ServeMux
	handler    http.Handler
	trustProxy bool
	secure     bool
	sourceURL  string
	entries    map[string][]entry // links of the admin sections' start pages
}

// New builds the web interface. Close it to stop its housekeeping.
func New(o Options) (*Server, error) {
	s := &Server{core: o.Core, log: o.Log, mux: http.NewServeMux(), trustProxy: o.TrustProxy,
		secure: o.Secure, sourceURL: o.SourceURL,
		logins: newLimiter(time.Minute/10, 10), posts: newLimiter(time.Second, 60), api: newLimiter(time.Second/20, 100)}

	s.sessionDB = pgxstore.NewWithCleanupInterval(o.Core.DB, 10*time.Minute)
	s.sessions = scs.New()
	s.sessions.Store = s.sessionDB
	s.sessions.Lifetime = 7 * 24 * time.Hour
	s.sessions.HashTokenInStore = true // a leaked table does not leak sessions
	s.sessions.Cookie.Name = "whm"
	s.sessions.Cookie.HttpOnly = true
	s.sessions.Cookie.Secure = o.Secure
	s.sessions.Cookie.SameSite = http.SameSiteLaxMode
	if o.Secure {
		s.sessions.Cookie.Name = "__Host-whm"
	}
	s.sessions.ErrorFunc = func(w http.ResponseWriter, r *http.Request, err error) {
		if r.Context().Err() != nil {
			return // the visitor left
		}
		s.log.Error("session", "err", err, "path", r.URL.Path)
		http.Error(w, "internal error", http.StatusInternalServerError)
	}

	static, err := fs.Sub(staticFiles, "static")
	if err != nil {
		return nil, err
	}
	files := http.StripPrefix("/static/", http.FileServerFS(static))
	s.mux.HandleFunc("GET /static/", func(w http.ResponseWriter, r *http.Request) {
		// Links carry a content hash, so what they point to never changes.
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		files.ServeHTTP(w, r)
	})
	s.mux.HandleFunc("GET /healthz", s.health)
	s.clientRoutes()
	s.adminRoutes()
	s.routesAPI()

	// Cross-site form posts are refused by the browser-set Origin and
	// Sec-Fetch-Site headers; payment processors send neither.
	s.handler = s.recover(s.headers(http.NewCrossOriginProtection().Handler(s.mux)))
	return s, nil
}

// Close stops background housekeeping.
func (s *Server) Close() { s.sessionDB.StopCleanup() }

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) { s.handler.ServeHTTP(w, r) }

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.core.DB.Ping(r.Context()); err != nil {
		http.Error(w, "database unavailable", http.StatusServiceUnavailable)
		return
	}
	_, _ = io.WriteString(w, "ok\n")
}

// headers sets the security headers of every response.
func (s *Server) headers(next http.Handler) http.Handler {
	// form-action must allow https: because paying redirects from a form
	// post to the processor's hosted page.
	const csp = "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; " +
		"form-action 'self' https:; base-uri 'none'; frame-ancestors 'none'"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", csp)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Permissions-Policy", "camera=(), geolocation=(), microphone=(), payment=()")
		h.Set("Cross-Origin-Opener-Policy", "same-origin")
		if s.secure {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) recover(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			v := recover()
			if v == nil {
				return
			}
			if err, ok := v.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(v)
			}
			s.log.Error("panic", "value", v, "method", r.Method, "path", r.URL.Path, "stack", string(debug.Stack()))
			http.Error(w, "internal error", http.StatusInternalServerError)
		}()
		next.ServeHTTP(w, r)
	})
}

// clientIP is the address the request came from.
func (s *Server) clientIP(r *http.Request) netip.Addr {
	if s.trustProxy {
		// The proxy appends the peer it saw; earlier entries are the
		// client's own claim and prove nothing.
		xff := r.Header.Values("X-Forwarded-For")
		if len(xff) > 0 {
			last := xff[len(xff)-1]
			if a, err := netip.ParseAddr(strings.TrimSpace(last[strings.LastIndexByte(last, ',')+1:])); err == nil {
				return a.Unmap()
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return netip.Addr{}
	}
	a, _ := netip.ParseAddr(host)
	return a.Unmap()
}

// Session keys.
const (
	keyClient  = "client"  // signed-in client ID
	keyContact = "contact" // contact ID when a contact signed in
	keyStamp   = "stamp"   // fingerprint of the credential used
	keySeen    = "seen"    // when a signed-in visitor was last here
	keyAdmin   = "admin"
	keyAdminOK = "admin_stamp"
	keyFlash   = "flash"
	keyCart    = "cart"
	keyCur     = "currency"
	keyLang    = "lang"
	keyNext    = "next" // where to go after signing in
)

// stampStaff stands in for the credential when staff are signed in as a
// client. It cannot be the stamp of a password, which is longer.
const stampStaff = "admin"

// stamp fingerprints a password hash. Sessions remember the stamp of the
// credential that opened them, so changing a password ends them all.
func stamp(hash string) string {
	h := sha256.Sum256([]byte(hash))
	return base64.RawStdEncoding.EncodeToString(h[:12])
}

// reqCtx is the state of one request, for handlers and templates.
type reqCtx struct {
	context.Context
	s       *Server
	w       http.ResponseWriter
	r       *http.Request
	client  *store.Client
	contact *store.Contact
	admin   *store.Admin
	perms   []string
	lang    string
	status  int // response status of the page; 0 means 200
	curs    []store.Currency
}

type handler func(*reqCtx) error

// Errors that end a request with a particular response.
var (
	errNeedLogin = errors.New("sign-in required")
	errTooMany   = errors.New("too many requests")
)

// handle registers a page. A pattern without a method is a form: shown by
// GET, submitted by POST. Sessions are loaded for pages only, not for
// static files, webhooks or the API.
func (s *Server) handle(pattern string, h handler) {
	if strings.HasPrefix(pattern, "/") {
		s.handle("GET "+pattern, h)
		s.handle("POST "+pattern, h)
		return
	}
	s.mux.Handle(pattern, s.sessions.LoadAndSave(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c := &reqCtx{Context: r.Context(), s: s, w: w, r: r}
		err := c.identify()
		if err == nil {
			err = c.admit()
		}
		if err == nil {
			err = h(c)
		}
		if err != nil {
			c.fail(err)
		}
	})))
}

// admit bounds the size and rate of what a request may send.
func (c *reqCtx) admit() error {
	if c.r.Method != http.MethodPost {
		return nil
	}
	if !c.s.posts.allow(c.ip()) {
		return errTooMany
	}
	limit := int64(1 << 20)
	if strings.HasPrefix(c.r.Header.Get("Content-Type"), "multipart/form-data") {
		limit += int64(c.s.core.Settings().AttachmentMaxMB) * 10 << 20
	}
	c.r.Body = http.MaxBytesReader(c.w, c.r.Body, limit)
	return nil
}

// A sign-in, finished or not, ends after idleTimeout without a request. The time of the last
// one is written down every idleStep only. The session manager can do this by
// itself, but with a write for every page: slow, and a page still loading
// while its visitor signs out would bring the session back.
const (
	idleTimeout = 12 * time.Hour
	idleStep    = 5 * time.Minute
)

func (c *reqCtx) seen() { c.s.sessions.Put(c, keySeen, c.s.core.Now().Unix()) }

func (c *reqCtx) endIdle() error {
	sm := c.s.sessions
	if !sm.Exists(c, keySeen) { // a guest
		return nil
	}
	idle := c.s.core.Now().Sub(time.Unix(sm.GetInt64(c, keySeen), 0))
	if idle > idleTimeout {
		return sm.Destroy(c)
	}
	if idle > idleStep {
		c.seen()
	}
	return nil
}

// identify loads who is signed in, dropping sessions whose account was
// closed, disabled or given a new password since.
func (c *reqCtx) identify() error {
	if err := c.endIdle(); err != nil {
		return err
	}
	sm, db := c.s.sessions, c.s.core.DB
	if id := sm.GetInt64(c, keyAdmin); id != 0 {
		a, err := store.GetAdmin(c, db, id)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		if err != nil || a.Disabled || sm.GetString(c, keyAdminOK) != stamp(a.PasswordHash) {
			sm.Remove(c, keyAdmin)
		} else {
			role, err := store.GetAdminRole(c, db, a.RoleID)
			if err != nil {
				return err
			}
			c.admin, c.perms = &a, role.Permissions
		}
	}
	if id := sm.GetInt64(c, keyClient); id != 0 {
		l, err := c.loadLogin(id)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		// Staff signed in as a client hold no client credential.
		byStaff := c.admin != nil && sm.GetString(c, keyStamp) == stampStaff
		if err != nil || l.Client.Status == "closed" && !byStaff || !byStaff && sm.GetString(c, keyStamp) != stamp(l.PasswordHash()) {
			sm.Remove(c, keyClient)
			sm.Remove(c, keyContact)
		} else {
			c.client, c.contact = &l.Client, l.Contact
		}
	}
	c.lang = c.language()
	return nil
}

func (c *reqCtx) loadLogin(id int64) (core.Login, error) {
	var l core.Login
	var err error
	if l.Client, err = store.GetClient(c, c.s.core.DB, id); err != nil {
		return l, err
	}
	if cid := c.s.sessions.GetInt64(c, keyContact); cid != 0 {
		ct, err := store.GetContact(c, c.s.core.DB, cid)
		if err != nil {
			return l, err
		}
		if ct.ClientID != l.Client.ID {
			return l, store.ErrNotFound
		}
		l.Contact = &ct
	}
	return l, nil
}

func (c *reqCtx) ip() string { return c.s.clientIP(c.r).String() }

// actor identifies the signed-in client (or staff acting as one) for the
// audit log.
func (c *reqCtx) actor() core.Actor {
	if c.s.sessions.GetString(c, keyStamp) == stampStaff && c.admin != nil {
		return core.Actor{Kind: "admin", ID: c.admin.ID, IP: c.ip()}
	}
	if c.client != nil {
		return core.Actor{Kind: "client", ID: c.client.ID, IP: c.ip()}
	}
	return core.Actor{Kind: "guest", IP: c.ip()}
}

// staff identifies the signed-in administrator for the audit log.
func (c *reqCtx) staff() core.Actor { return core.Actor{Kind: "admin", ID: c.admin.ID, IP: c.ip()} }

func (c *reqCtx) can(p auth.Perm) bool { return auth.Has(c.perms, p) }

// id parses a numeric path element; 0 (also for "new") means none.
func (c *reqCtx) id(name string) int64 {
	n, err := strconv.ParseInt(c.r.PathValue(name), 10, 64)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

// formInt reads a numeric form value, 0 when absent or malformed.
func (c *reqCtx) formInt(name string) int64 {
	n, err := strconv.ParseInt(c.r.FormValue(name), 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func (c *reqCtx) post() bool { return c.r.Method == http.MethodPost }

// redirect sends the browser to a path of this site with GET.
func (c *reqCtx) redirect(format string, args ...any) error {
	path := format
	if len(args) > 0 {
		path = fmt.Sprintf(format, args...)
	}
	http.Redirect(c.w, c.r, path, http.StatusSeeOther)
	return nil
}

// back returns to the page the form was on.
func (c *reqCtx) back(fallback string) error {
	if u, err := url.Parse(c.r.Referer()); err == nil && u.Host == c.r.Host && localPath(u.Path) {
		return c.redirect("%s", u.RequestURI())
	}
	return c.redirect("%s", fallback)
}

// localPath reports whether p is safe to redirect to: a path on this site,
// not "//host" or "/\host", which browsers take for another site.
func localPath(p string) bool {
	return strings.HasPrefix(p, "/") && !strings.HasPrefix(p, "//") && !strings.ContainsAny(p, "\\\r\n")
}

// flash stores a message for the next page.
func (c *reqCtx) flash(msg string, args ...any) {
	c.s.sessions.Put(c, keyFlash, c.T(msg, args...))
}

// flashError stores an error for the next page if it is meant for users;
// any other error is returned for the caller to fail with.
func (c *reqCtx) flashError(err error) error {
	var ue *core.UserError
	if !errors.As(err, &ue) {
		return err
	}
	c.s.sessions.Put(c, keyFlash, "!"+c.explain(ue))
	return nil
}

// do runs an action, reports its outcome in a flash message and returns to
// the page it was started from.
func (c *reqCtx) do(err error, fallback, success string, args ...any) error {
	if err != nil {
		if err = c.flashError(err); err != nil {
			return err
		}
	} else {
		c.flash(success, args...)
	}
	return c.back(fallback)
}

func sentence(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	if n == 0 {
		return s
	}
	return string(unicode.ToUpper(r)) + s[n:]
}

// fail answers a request that ended in err. Details of unexpected errors
// go to the log, not to the visitor.
func (c *reqCtx) fail(err error) {
	var ue *core.UserError
	var tooBig *http.MaxBytesError
	status, msg := http.StatusInternalServerError, c.T("Something went wrong on our side. Please try again later.")
	switch {
	case errors.Is(err, context.Canceled) && c.r.Context().Err() != nil:
		return // the visitor left
	case errors.Is(err, errNeedLogin):
		if c.r.Method == http.MethodGet {
			c.s.sessions.Put(c, keyNext, c.r.URL.RequestURI())
		}
		if strings.HasPrefix(c.r.URL.Path, "/admin") {
			_ = c.redirect("/admin/login")
		} else {
			_ = c.redirect("/login")
		}
		return
	case errors.Is(err, core.ErrNotFound):
		status, msg = http.StatusNotFound, c.T("We could not find that page.")
	case errors.Is(err, core.ErrForbidden):
		status, msg = http.StatusForbidden, c.T("You do not have permission to do that.")
	case errors.Is(err, errTooMany):
		c.w.Header().Set("Retry-After", "60")
		status, msg = http.StatusTooManyRequests, c.T("Too many attempts. Please wait a minute and try again.")
	case errors.As(err, &ue):
		status, msg = http.StatusUnprocessableEntity, c.explain(ue)
	case errors.As(err, &tooBig):
		status, msg = http.StatusRequestEntityTooLarge, c.T("That is more data than we accept.")
	default:
		c.s.log.Error("request failed", "err", err, "method", c.r.Method, "path", c.r.URL.Path)
	}
	c.status = status
	if err := c.render(http.StatusText(status), errorPage(c, msg)); err != nil {
		c.s.log.Error("error page", "err", err)
	}
}
