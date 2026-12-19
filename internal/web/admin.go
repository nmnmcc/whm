package web

import (
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

// adminSection is an entry of the admin area's navigation, shown to staff
// who hold any of its permissions.
type adminSection struct {
	perms       []auth.Perm
	path, label string
}

var adminSections = []adminSection{
	{[]auth.Perm{auth.PermClients}, "/admin/clients", "Clients"},
	{[]auth.Perm{auth.PermOrders}, "/admin/orders", "Orders"},
	{[]auth.Perm{auth.PermServices}, "/admin/services", "Services"},
	{[]auth.Perm{auth.PermServices}, "/admin/domains", "Domains"},
	{[]auth.Perm{auth.PermServices}, "/admin/cancellations", "Cancellations"},
	{[]auth.Perm{auth.PermBilling}, "/admin/invoices", "Invoices"},
	{[]auth.Perm{auth.PermBilling}, "/admin/transactions", "Transactions"},
	{[]auth.Perm{auth.PermBilling}, "/admin/quotes", "Quotes"},
	{[]auth.Perm{auth.PermBilling}, "/admin/affiliates", "Affiliates"},
	{[]auth.Perm{auth.PermSupport}, "/admin/tickets", "Tickets"},
	{[]auth.Perm{auth.PermCatalog}, "/admin/catalog", "Catalogue"},
	{[]auth.Perm{auth.PermContent, auth.PermSupport}, "/admin/content", "Content"},
	{[]auth.Perm{auth.PermReports}, "/admin/reports", "Reports"},
	{[]auth.Perm{auth.PermLogs}, "/admin/logs", "Logs"},
	{[]auth.Perm{auth.PermSettings, auth.PermAdmins}, "/admin/setup", "Setup"},
}

// entry is a link on the start page of a section.
type entry struct {
	perm               auth.Perm
	path, title, about string
}

// staff registers a page of the admin area, for staff holding perm; with
// an empty perm, for all staff.
func (s *Server) staff(pattern string, perm auth.Perm, h handler) {
	method, path, ok := strings.Cut(pattern, " ")
	if ok {
		pattern = method + " /admin" + path
	} else {
		pattern = "/admin" + pattern
	}
	s.handle(pattern, func(c *reqCtx) error {
		if c.admin == nil {
			return errNeedLogin
		}
		if perm != "" && !c.can(perm) {
			return core.ErrForbidden
		}
		return h(c)
	})
}

// section registers the start page of a section, listing its entries.
func (s *Server) section(path, title string) {
	s.staff("GET "+path, "", func(c *reqCtx) error {
		var mine []entry
		for _, e := range s.entries[path] {
			if c.can(e.perm) {
				mine = append(mine, e)
			}
		}
		if len(mine) == 0 {
			return core.ErrForbidden
		}
		return c.render(title, sectionPage(c, mine))
	})
}

func (s *Server) addEntry(section string, e entry) {
	if s.entries == nil {
		s.entries = map[string][]entry{}
	}
	s.entries[section] = append(s.entries[section], e)
}

func (s *Server) adminRoutes() {
	s.handle("/admin/login", s.adminLogin)
	s.handle("/admin/login/code", s.adminLoginCode)
	s.handle("POST /admin/logout", s.adminLogout)
	s.staff("GET ", "", s.adminHome)
	s.staff("GET /search", "", s.adminSearch)
	s.staff("GET /profile", "", func(c *reqCtx) error { return c.render("Your account", adminProfilePage(c)) })
	s.staff("/profile/password", "", s.adminPassword)
	s.staff("/profile/two-factor", "", func(c *reqCtx) error {
		return c.setupTOTP(c.staff(), "admin", c.admin.ID, c.admin.Email, c.admin.TOTPSecret != "", "/admin/profile")
	})
	s.staff("/profile/two-factor/off", "", func(c *reqCtx) error {
		return c.dropTOTP(c.staff(), "admin", c.admin.ID, c.admin.PasswordHash, "/admin/profile")
	})
	s.clientAdminRoutes()
	s.orderAdminRoutes()
	s.billingAdminRoutes()
	s.ticketAdminRoutes()
	s.catalogRoutes()
	s.contentRoutes()
	s.reportRoutes()
	s.setupRoutes()
}

// canAny reports whether the admin holds any of perms.
func (c *reqCtx) canAny(perms []auth.Perm) bool { return slices.ContainsFunc(perms, c.can) }

// queryInt reads a numeric parameter of the address, 0 when absent.
func (c *reqCtx) queryInt(name string) int64 {
	n, _ := strconv.ParseInt(c.query(name), 10, 64)
	return max(n, 0)
}

const keyPendingAdmin = "pending_admin"

func (c *reqCtx) signInAdmin(a store.Admin) error {
	sm := c.s.sessions
	if err := sm.RenewToken(c); err != nil {
		return err
	}
	sm.Remove(c, keyPendingAdmin)
	sm.Put(c, keyAdmin, a.ID)
	c.seen()
	sm.Put(c, keyAdminOK, stamp(a.PasswordHash))
	return c.goNext("/admin")
}

func (s *Server) adminLogin(c *reqCtx) error {
	if c.admin != nil {
		return c.redirect("/admin")
	}
	var email, password string
	f := c.form("Sign in")
	f.Email("email", "E-mail address", &email).Req().Complete("username")
	f.Password("password", "Password", &password).Req().Complete("current-password")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		a, err := s.core.AdminLogin(c, email, password, c.ip())
		switch {
		case err == nil:
			return c.signInAdmin(a)
		case errors.Is(err, core.ErrNeedTOTP):
			if err := s.sessions.RenewToken(c); err != nil {
				return err
			}
			s.sessions.Put(c, keyPendingAdmin, a.ID)
			c.seen()
			return c.redirect("/admin/login/code")
		case errors.Is(err, core.ErrBadLogin):
			f.Reject(err)
		default:
			return err
		}
	}
	return c.showForm("Staff sign-in", f)
}

func (s *Server) adminLoginCode(c *reqCtx) error {
	id := s.sessions.GetInt64(c, keyPendingAdmin)
	if id == 0 {
		return c.redirect("/admin/login")
	}
	var code string
	f := c.form("Sign in")
	f.Text("code", "Six-digit code from your authenticator app", &code).Req().Complete("one-time-code")
	if f.Valid() {
		if !s.logins.allow(c.ip()) || !s.logins.allow(fmt.Sprintf("admin:%d", id)) {
			return errTooMany
		}
		a, err := s.core.AdminTOTP(c, id, code, c.ip())
		if err == nil {
			return c.signInAdmin(a)
		}
		if !errors.Is(err, core.ErrBadCode) {
			return err
		}
		f.Reject(err)
	}
	return c.showForm("Two-factor login", f)
}

func (s *Server) adminLogout(c *reqCtx) error {
	if err := s.sessions.Destroy(c); err != nil {
		return err
	}
	return c.redirect("/admin/login")
}

func (s *Server) adminPassword(c *reqCtx) error {
	var current, next string
	f := c.form("Change password")
	f.Password("current", "Current password", &current).Req().Complete("current-password")
	f.Password("password", "New password", &next).Req().Complete("new-password").Hint("At least 10 characters. Changing it signs you out everywhere else.")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		err := s.core.ChangeAdminPassword(c, c.staff(), *c.admin, current, next)
		if err == nil {
			a, err := store.GetAdmin(c, s.core.DB, c.admin.ID)
			if err != nil {
				return err
			}
			s.sessions.Put(c, keyAdminOK, stamp(a.PasswordHash))
			c.flash("Your password has been changed.")
			return c.redirect("/admin/profile")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Change password", f)
}

type adminOverview struct {
	store.Overview
	Income   []store.Income
	Tickets  table
	Activity table
}

func (s *Server) adminHome(c *reqCtx) error {
	var d adminOverview
	var err error
	today := s.core.Today()
	if d.Overview, err = store.GetOverview(c, s.core.DB, today); err != nil {
		return err
	}
	if c.can(auth.PermReports) {
		if d.Income, err = store.IncomeSince(c, s.core.DB, today, c.settings().Timezone); err != nil {
			return err
		}
	}
	if c.can(auth.PermSupport) {
		f := store.TicketFilter{Status: "active"}
		if f.Departments, err = store.AdminDepartments(c, s.core.DB, c.admin.ID); err != nil {
			return err
		}
		rows, _, err := store.ListTickets(c, s.core.DB, f, store.Page{Limit: 10})
		if err != nil {
			return err
		}
		d.Tickets = c.staffTicketTable(rows)
	}
	if c.can(auth.PermLogs) {
		as, err := store.ListActivity(c, s.core.DB, 0, store.Page{Limit: 10})
		if err != nil {
			return err
		}
		d.Activity = c.activityTable(as)
	}
	return c.render("Dashboard", adminHomePage(c, d))
}

type searchResult struct {
	Title string
	Table table
}

func (s *Server) adminSearch(c *reqCtx) error {
	q := strings.TrimPrefix(strings.TrimSpace(c.query("q")), "#")
	if q == "" {
		return c.redirect("/admin")
	}
	few := store.Page{Limit: 10}
	var out []searchResult
	add := func(title string, t table) {
		if len(t.Rows) > 0 {
			out = append(out, searchResult{title, t})
		}
	}
	if c.can(auth.PermClients) {
		rows, _, err := store.ListClients(c, s.core.DB, store.ClientFilter{Search: q}, few)
		if err != nil {
			return err
		}
		add("Clients", c.clientTable(rows))
	}
	if c.can(auth.PermServices) {
		svcs, _, err := store.ListServices(c, s.core.DB, store.ServiceFilter{Search: q}, few)
		if err != nil {
			return err
		}
		add("Services", c.staffServiceTable(svcs))
		ds, _, err := store.ListDomains(c, s.core.DB, store.DomainFilter{Search: q}, few)
		if err != nil {
			return err
		}
		add("Domains", c.staffDomainTable(ds))
	}
	if c.can(auth.PermBilling) {
		rows, _, err := store.ListInvoices(c, s.core.DB, store.InvoiceFilter{Search: q}, few)
		if err != nil {
			return err
		}
		add("Invoices", c.staffInvoiceTable(rows))
	}
	if c.can(auth.PermSupport) {
		f := store.TicketFilter{Search: q}
		var err error
		if f.Departments, err = store.AdminDepartments(c, s.core.DB, c.admin.ID); err != nil {
			return err
		}
		rows, _, err := store.ListTickets(c, s.core.DB, f, few)
		if err != nil {
			return err
		}
		add("Tickets", c.staffTicketTable(rows))
	}
	return c.render("Search", searchPage(c, q, out))
}

// told is do for commands to a server, registrar or processor.
func (c *reqCtx) told(err error, fallback, success string) error {
	return c.do(explained(err), fallback, success)
}

// records is a kind of record staff manage as a list and a form: products,
// currencies, announcements and so on. The zero value of optional fields
// means the feature is absent.
type records[T any] struct {
	section string    // section whose start page links here; empty for nested records
	path    string    // below /admin; may contain wildcards of parent records
	perm    auth.Perm // needed for all of it
	title   string    // plural
	one     string    // singular, as in "Add a product"
	about   string

	cols []string
	list func(c *reqCtx) ([]T, error)
	row  func(c *reqCtx, v T) []cell // the first cell becomes the link to the form
	key  func(v T) string            // identifies a record in the address

	blank  func(c *reqCtx) T // a new record; nil when none can be added
	fields func(c *reqCtx, f *form, v *T) error
	// One of the two: save stores v in a transaction that also writes the
	// audit log; apply calls a kernel operation that does both itself.
	save   func(c *reqCtx, q db.Q, v *T) error
	apply  func(c *reqCtx, v *T) error
	remove func(c *reqCtx, q db.Q, v T) error // nil when they cannot be deleted
	extra  func(c *reqCtx, v T) []cell        // further links and buttons of a saved record
	fixed  func(v T) bool                     // tells which records cannot be deleted; nil when all can
	stay   bool                               // return to the form after saving
}

// newKey is the address of the form for a new record.
const newKey = "new"

// manage registers the pages of a kind of record.
func manage[T any](s *Server, r records[T]) {
	if r.section != "" {
		s.addEntry(r.section, entry{r.perm, "/admin" + r.path, r.title, r.about})
	}
	find := func(c *reqCtx) (T, error) {
		var zero T
		all, err := r.list(c)
		if err != nil {
			return zero, err
		}
		i := slices.IndexFunc(all, func(v T) bool { return r.key(v) == c.r.PathValue("key") })
		if i < 0 {
			return zero, core.ErrNotFound
		}
		return all[i], nil
	}
	// base is the address of the list, with parent records filled in.
	base := func(c *reqCtx) string {
		parts := strings.Split(r.path, "/")
		for i, p := range parts {
			if strings.HasPrefix(p, "{") {
				parts[i] = c.r.PathValue(strings.Trim(p, "{}"))
			}
		}
		return "/admin" + strings.Join(parts, "/")
	}

	s.staff("GET "+r.path, r.perm, func(c *reqCtx) error {
		all, err := r.list(c)
		if err != nil {
			return err
		}
		p := listPage{Intro: r.about, Table: table{Cols: r.cols}}
		if r.blank != nil {
			p.Actions = []cell{{Text: c.T("New %s", c.T(r.one)), Href: base(c) + "/" + newKey}}
		}
		for _, v := range all {
			row := r.row(c, v)
			row[0].Href = base(c) + "/" + r.key(v)
			p.Table.add(row...)
		}
		return c.showList(r.title, p)
	})

	s.staff(r.path+"/{key}", r.perm, func(c *reqCtx) error {
		var v T
		title := c.T("Edit %s", c.T(r.one))
		f := c.form("Save")
		var extra []cell
		if c.r.PathValue("key") == newKey {
			if r.blank == nil {
				return core.ErrNotFound
			}
			v, title = r.blank(c), c.T("New %s", c.T(r.one))
		} else {
			var err error
			if v, err = find(c); err != nil {
				return err
			}
			if r.extra != nil {
				extra = r.extra(c, v)
			}
			if r.remove != nil && (r.fixed == nil || !r.fixed(v)) {
				f.Delete = base(c) + "/" + r.key(v) + "/delete"
			}
		}
		if err := r.fields(c, f, &v); err != nil {
			return err
		}
		if f.Valid() {
			var err error
			if r.apply != nil {
				err = r.apply(c, &v)
			} else {
				err = s.core.Change(c, c.staff(), func(q db.Q) error { return r.save(c, q, &v) }, "Saved %s %s", r.one, lazy(func() string { return r.key(v) }))
			}
			if err == nil {
				c.flash("Saved.")
				if r.stay {
					return c.redirect("%s/%s", base(c), r.key(v))
				}
				return c.redirect("%s", base(c))
			}
			if !f.Reject(err) {
				return err
			}
		}
		return c.render(title, recordPage(c, extra, f))
	})

	if r.remove != nil {
		s.staff("POST "+r.path+"/{key}/delete", r.perm, func(c *reqCtx) error {
			v, err := find(c)
			if err != nil {
				return err
			}
			err = s.core.Change(c, c.staff(), func(q db.Q) error { return r.remove(c, q, v) }, "Deleted %s %s", r.one, r.key(v))
			if err != nil {
				return c.do(err, base(c), "")
			}
			c.flash("Deleted.")
			return c.redirect("%s", base(c))
		})
	}
}

// lazy is text computed when it is printed: the key of a new record is
// known only once it is saved.
type lazy func() string

func (l lazy) String() string { return l() }

// idKey is the key of records with a numeric ID.
func idKey(id int64) string {
	if id == 0 {
		return newKey
	}
	return itoa(id)
}
