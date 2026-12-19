package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"reflect"
	"slices"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/report"
	"github.com/nmnmcc/whm/internal/store"
)

// The JSON API gives programs what the admin area gives staff. A request
// carries an API key with HTTP basic authentication and acts with the
// permissions of the staff account behind the key:
//
//	curl -u identifier:secret https://billing.example.com/api/v1/clients
//
// Amounts are integers in the smallest unit of their currency, dates are
// "YYYY-MM-DD". PATCH changes the fields that are sent and leaves the rest.
// The table of routes is its own documentation: GET /api/v1 returns it.
type apiRoute struct {
	method, path string
	perm         auth.Perm // empty: any key
	about        string
	in           any      // zero value of what the body is decoded into
	query        []string // parameters of the address
	do           func(*reqCtx) (any, error)
}

// apiList is a page of records.
type apiList struct {
	Items any   `json:"items"`
	Total int64 `json:"total"`
}

const apiBase = "/api/v1"

func (s *Server) routesAPI() {
	routes := s.apiRoutes()
	for _, r := range routes {
		s.mux.HandleFunc(r.method+" "+apiBase+r.path, s.serveAPI(r))
	}
	s.mux.HandleFunc("GET "+apiBase+"/{$}", s.serveAPI(apiRoute{do: func(*reqCtx) (any, error) { return describe(routes), nil }}))
	s.mux.HandleFunc("GET "+apiBase, s.serveAPI(apiRoute{do: func(*reqCtx) (any, error) { return describe(routes), nil }}))
	s.mux.HandleFunc(apiBase+"/", s.serveAPI(apiRoute{do: func(*reqCtx) (any, error) { return nil, core.ErrNotFound }}))
}

// serveAPI authenticates a request, runs the route and encodes the answer.
func (s *Server) serveAPI(r apiRoute) http.HandlerFunc {
	return func(w http.ResponseWriter, req *http.Request) {
		c := &reqCtx{Context: req.Context(), s: s, w: w, r: req, lang: "en"}
		req.Body = http.MaxBytesReader(w, req.Body, 1<<20)
		v, err := c.callAPI(r)
		if err != nil {
			c.failAPI(err)
			return
		}
		if v == nil {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		status := http.StatusOK
		if r.method == http.MethodPost {
			status = http.StatusCreated
		}
		c.writeJSON(status, v)
	}
}

func (c *reqCtx) callAPI(r apiRoute) (any, error) {
	id, secret, ok := c.r.BasicAuth()
	if !ok {
		return nil, errNeedLogin
	}
	// Failures count against the address, so keys cannot be guessed at
	// speed; a working key is limited by itself.
	if !c.s.api.allow(id) {
		return nil, errTooMany
	}
	ad, err := c.s.core.APILogin(c, id, secret, c.s.clientIP(c.r))
	if errors.Is(err, core.ErrBadLogin) {
		if !c.s.logins.allow(c.ip()) {
			return nil, errTooMany
		}
		return nil, errNeedLogin
	}
	if err != nil {
		return nil, err
	}
	role, err := store.GetAdminRole(c, c.s.core.DB, ad.RoleID)
	if err != nil {
		return nil, err
	}
	c.admin, c.perms = &ad, role.Permissions
	if r.perm != "" && !c.can(r.perm) {
		return nil, core.ErrForbidden
	}
	return r.do(c)
}

func (c *reqCtx) writeJSON(status int, v any) {
	h := c.w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Cache-Control", "no-store")
	c.w.WriteHeader(status)
	if err := ignoreGone(c, json.NewEncoder(c.w).Encode(v)); err != nil {
		c.s.log.Error("api: encode", "path", c.r.URL.Path, "err", err)
	}
}

// errBadJSON wraps a body that could not be decoded.
type errBadJSON struct{ err error }

func (e errBadJSON) Error() string { return "malformed request: " + e.err.Error() }

func (c *reqCtx) failAPI(err error) {
	var ue *core.UserError
	var bad errBadJSON
	var tooBig *http.MaxBytesError
	status, msg := http.StatusInternalServerError, "internal error"
	switch {
	case errors.Is(err, context.Canceled) && c.r.Context().Err() != nil:
		return // the caller left
	case errors.Is(err, errNeedLogin):
		c.w.Header().Set("WWW-Authenticate", `Basic realm="API", charset="UTF-8"`)
		status, msg = http.StatusUnauthorized, "a valid API key is required"
	case errors.Is(err, core.ErrForbidden):
		status, msg = http.StatusForbidden, "the key's account lacks the permission for this"
	case errors.Is(err, core.ErrNotFound):
		status, msg = http.StatusNotFound, "not found"
	case errors.Is(err, errTooMany):
		c.w.Header().Set("Retry-After", "60")
		status, msg = http.StatusTooManyRequests, "too many requests"
	case errors.As(err, &tooBig):
		status, msg = http.StatusRequestEntityTooLarge, "the request is too large"
	case errors.As(err, &bad):
		status, msg = http.StatusBadRequest, bad.Error()
	case errors.As(err, &ue):
		status, msg = http.StatusUnprocessableEntity, ue.Error()
	default:
		c.s.log.Error("api request failed", "err", err, "method", c.r.Method, "path", c.r.URL.Path)
	}
	c.writeJSON(status, map[string]string{"error": msg})
}

// decode reads the body over v, so fields that are absent keep their value.
// Unknown fields are an error: a misspelt one must not pass silently.
func (c *reqCtx) decode(v any) error {
	d := json.NewDecoder(c.r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return err
		}
		return errBadJSON{err}
	}
	if d.More() {
		return errBadJSON{errors.New("more than one value")}
	}
	return nil
}

// apiPage reads page and per_page.
func (c *reqCtx) apiPage() store.Page {
	p := store.Page{Limit: int(min(c.queryInt("per_page"), 500))}.Clamp()
	p.Offset = int(min(max(c.queryInt("page"), 1)-1, 1_000_000)) * p.Limit
	return p
}

// listed wraps the result of a list query.
func listed[T any](rows []T, total int64, err error) (any, error) {
	if rows == nil {
		rows = []T{} // [] rather than null
	}
	return apiList{rows, total}, err
}

func every[T any](rows []T, err error) (any, error) { return listed(rows, int64(len(rows)), err) }

// done is the answer of an operation that returns nothing.
func done(err error) (any, error) { return nil, err }

// describe turns the route table into documentation.
func describe(routes []apiRoute) any {
	type doc struct {
		Method     string    `json:"method"`
		Path       string    `json:"path"`
		Permission auth.Perm `json:"permission,omitempty"`
		About      string    `json:"about"`
		Query      []string  `json:"query,omitempty"`
		Body       any       `json:"body,omitempty"`
	}
	out := make([]doc, len(routes))
	for i, r := range routes {
		out[i] = doc{Method: r.method, Path: apiBase + r.path, Permission: r.perm, About: r.about, Query: r.query}
		if r.in != nil {
			out[i].Body = shape(reflect.TypeOf(r.in))
		}
	}
	return map[string]any{"routes": out,
		"notes": []string{"Amounts are integers in the smallest unit of their currency.", "Rates are integers in 1/100000.",
			"PATCH changes the fields that are sent and leaves the rest.", "Lists take page and per_page (at most 500)."}}
}

// shape describes the JSON form of a type by example.
func shape(t reflect.Type) any {
	switch t {
	case reflect.TypeFor[money.Amount]():
		return "amount"
	case reflect.TypeFor[date.Date]():
		return "date"
	case reflect.TypeFor[time.Time]():
		return "time"
	}
	switch t.Kind() {
	case reflect.Pointer:
		if s, ok := shape(t.Elem()).(string); ok {
			return s + " or null"
		}
		return shape(t.Elem())
	case reflect.Slice:
		return []any{shape(t.Elem())}
	case reflect.Map:
		return map[string]any{"…": shape(t.Elem())}
	case reflect.Struct:
		m := map[string]any{}
		for f := range t.Fields() {
			name, _, _ := strings.Cut(f.Tag.Get("json"), ",")
			switch {
			case name == "-" || !f.IsExported():
			case f.Anonymous && name == "":
				if inner, ok := shape(f.Type).(map[string]any); ok {
					for k, v := range inner {
						m[k] = v
					}
				}
			default:
				m[name] = shape(f.Type)
			}
		}
		return m
	case reflect.String:
		return "string"
	case reflect.Bool:
		return "boolean"
	case reflect.Float64:
		return "number"
	}
	return "integer"
}

// What the API reads and writes where the kernel's own types do not fit.
type (
	apiClient struct {
		core.ClientInput
		Status        string `json:"status"`
		GroupID       *int64 `json:"group_id"`
		TaxExempt     bool   `json:"tax_exempt"`
		LateFeeExempt bool   `json:"late_fee_exempt"`
		OverdueExempt bool   `json:"overdue_exempt"`
		Notes         string `json:"notes"`
	}
	apiCredit struct {
		Amount      money.Amount `json:"amount"`
		Description string       `json:"description"`
	}
	apiMessage struct {
		Subject string `json:"subject"`
		Body    string `json:"body"`
	}
	apiProduct struct {
		store.Product
		Prices []store.Price `json:"prices"`
	}
	apiAddon struct {
		AddonID int64 `json:"addon_id"`
	}
	apiCommand struct {
		Action string `json:"action"`
		Reason string `json:"reason,omitempty"`
	}
	apiNameservers struct {
		Nameservers []string `json:"nameservers"`
	}
	apiInvoice struct {
		store.Invoice
		Items        []store.InvoiceItem `json:"items"`
		Transactions []store.Transaction `json:"transactions"`
	}
	apiAmount struct {
		Amount money.Amount `json:"amount"`
	}
	apiQuote struct {
		store.Quote
		Items []store.QuoteItem `json:"items"`
	}
	apiTicket struct {
		store.Ticket
		Replies []store.TicketReplyRow `json:"replies"`
	}
	apiService struct {
		store.Service
		Addons []store.ServiceAddon `json:"addons"`
	}
)

func (s *Server) apiRoutes() []apiRoute {
	k, pool := s.core, s.core.DB
	get, post, patch, del := http.MethodGet, http.MethodPost, http.MethodPatch, http.MethodDelete
	page := []string{"page", "per_page"}
	with := func(params ...string) []string { return append(params, page...) }

	return slices.Concat(
		[]apiRoute{
			{get, "/overview", auth.PermReports, "Counts of what needs attention", nil, nil, func(c *reqCtx) (any, error) {
				return store.GetOverview(c, pool, k.Today())
			}},
			{get, "/activity", auth.PermLogs, "The audit log, newest first", nil, with("client"), func(c *reqCtx) (any, error) {
				return every(store.ListActivity(c, pool, c.queryInt("client"), c.apiPage()))
			}},
			{get, "/reports/{name}", auth.PermReports, "Run a report over a period", nil, []string{"from", "until"}, apiReport},
			{get, "/currencies", "", "Currencies on offer", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListCurrencies(c, pool)) }},
			{get, "/departments", auth.PermSupport, "Support departments", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListDepartments(c, pool)) }},
			{get, "/servers", auth.PermSettings, "Servers, without their credentials", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListServers(c, pool)) }},
		},

		// Clients.
		[]apiRoute{
			{get, "/clients", auth.PermClients, "Find clients", nil, with("search", "status", "group"), func(c *reqCtx) (any, error) {
				return listed(store.ListClients(c, pool, store.ClientFilter{Search: c.query("search"), Status: c.query("status"), GroupID: c.queryInt("group")}, c.apiPage()))
			}},
			{post, "/clients", auth.PermClients, "Create a client", core.ClientInput{}, nil, func(c *reqCtx) (any, error) {
				var in core.ClientInput
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				return k.Register(c, c.staff(), in)
			}},
			{get, "/clients/{id}", auth.PermClients, "One client", nil, nil, func(c *reqCtx) (any, error) { return store.GetClient(c, pool, c.id("id")) }},
			{patch, "/clients/{id}", auth.PermClients, "Change a client", apiClient{}, nil, func(c *reqCtx) (any, error) {
				cl, err := store.GetClient(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				in := apiClient{clientInput(cl), cl.Status, cl.GroupID, cl.TaxExempt, cl.LateFeeExempt, cl.OverdueExempt, cl.Notes}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				if in.Status == "closed" && cl.Status != "closed" && !c.can(auth.PermClientsDelete) {
					return nil, core.ErrForbidden
				}
				cl.Status, cl.GroupID, cl.TaxExempt, cl.LateFeeExempt, cl.OverdueExempt, cl.Notes = in.Status, in.GroupID, in.TaxExempt, in.LateFeeExempt, in.OverdueExempt, in.Notes
				if err := k.UpdateClient(c, c.staff(), cl.ID, in.ClientInput, &cl); err != nil {
					return nil, err
				}
				return store.GetClient(c, pool, cl.ID)
			}},
			{get, "/clients/{id}/contacts", auth.PermClients, "Contacts of a client", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListContacts(c, pool, c.id("id"))) }},
			{post, "/clients/{id}/contacts", auth.PermClients, "Add a contact", core.ContactInput{}, nil, func(c *reqCtx) (any, error) {
				var in core.ContactInput
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.ClientID = c.id("id")
				return k.SaveContact(c, c.staff(), in)
			}},
			{get, "/clients/{id}/credit", auth.PermBilling, "Credit history of a client", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListCredit(c, pool, c.id("id"))) }},
			{post, "/clients/{id}/credit", auth.PermBilling, "Add credit, or remove it with a negative amount", apiCredit{}, nil, func(c *reqCtx) (any, error) {
				var in apiCredit
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				return done(k.AdjustCredit(c, c.staff(), c.id("id"), in.Amount, in.Description))
			}},
			{post, "/clients/{id}/messages", auth.PermClients, "Write to a client", apiMessage{}, nil, func(c *reqCtx) (any, error) {
				var in apiMessage
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				return done(k.SendMessage(c, c.staff(), []int64{c.id("id")}, in.Subject, in.Body))
			}},
		},

		// Catalogue and orders.
		[]apiRoute{
			{get, "/products", "", "Products, without their prices", nil, []string{"group"}, func(c *reqCtx) (any, error) { return every(store.ListProducts(c, pool, c.queryInt("group"))) }},
			{get, "/products/{id}", "", "One product with its prices", nil, nil, func(c *reqCtx) (any, error) { return c.apiProduct(c.id("id")) }},
			{post, "/products", auth.PermCatalog, "Create a product", apiProduct{}, nil, func(c *reqCtx) (any, error) {
				return c.saveAPIProduct(apiProduct{Product: store.Product{Kind: "hosting", PayType: "recurring", AutoSetup: "payment", Taxable: true, ProrataDay: 1}})
			}},
			{patch, "/products/{id}", auth.PermCatalog, "Change a product; prices, when sent, replace all prices", apiProduct{}, nil, func(c *reqCtx) (any, error) {
				p, err := c.apiProduct(c.id("id"))
				if err != nil {
					return nil, err
				}
				return c.saveAPIProduct(p)
			}},
			{get, "/promotions", auth.PermCatalog, "Discount codes", nil, nil, func(c *reqCtx) (any, error) { return every(store.ListPromotions(c, pool)) }},
			{post, "/promotions", auth.PermCatalog, "Create a discount code", store.Promotion{}, nil, func(c *reqCtx) (any, error) {
				var p store.Promotion
				if err := c.decode(&p); err != nil {
					return nil, err
				}
				p.ID, p.Uses = 0, 0
				err := k.Change(c, c.staff(), func(q db.Q) (err error) {
					p, err = core.SavePromotion(c, q, p)
					return err
				}, "Saved promotion %s", lazy(func() string { return p.Code }))
				return p, err
			}},
			{get, "/orders", auth.PermOrders, "Find orders", nil, with("status", "client"), func(c *reqCtx) (any, error) {
				return listed(store.ListOrders(c, pool, c.query("status"), c.queryInt("client"), c.apiPage()))
			}},
			{post, "/orders", auth.PermOrders, "Order for a client", core.PlaceOrderInput{}, nil, func(c *reqCtx) (any, error) {
				in := core.PlaceOrderInput{IP: c.ip()}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				o, _, err := k.PlaceOrder(c, c.staff(), in)
				return o, err
			}},
			{get, "/orders/{id}", auth.PermOrders, "One order", nil, nil, func(c *reqCtx) (any, error) { return store.GetOrder(c, pool, c.id("id")) }},
			{post, "/orders/{id}/accept", auth.PermOrders, "Accept a pending order", nil, nil, func(c *reqCtx) (any, error) { return done(k.AcceptOrder(c, c.staff(), c.id("id"))) }},
			{post, "/orders/{id}/cancel", auth.PermOrders, "Cancel an order and what it created", nil, nil, func(c *reqCtx) (any, error) {
				return done(k.CancelOrder(c, c.staff(), c.id("id"), false))
			}},
			{post, "/orders/{id}/fraud", auth.PermOrders, "Cancel an order as fraud", nil, nil, func(c *reqCtx) (any, error) {
				return done(k.CancelOrder(c, c.staff(), c.id("id"), true))
			}},
		},

		// Services and domains.
		[]apiRoute{
			{get, "/services", auth.PermServices, "Find services", nil, with("search", "status", "client", "product", "server"), func(c *reqCtx) (any, error) {
				return listed(store.ListServices(c, pool, store.ServiceFilter{Search: c.query("search"), Status: c.query("status"), ClientID: c.queryInt("client"),
					ProductID: c.queryInt("product"), ServerID: c.queryInt("server")}, c.apiPage()))
			}},
			{get, "/services/{id}", auth.PermServices, "One service with its add-ons", nil, nil, func(c *reqCtx) (any, error) { return c.apiService(c.id("id")) }},
			{patch, "/services/{id}", auth.PermServices, "Change the record of a service, not the account on the server", core.ServiceUpdate{}, nil, func(c *reqCtx) (any, error) {
				v, err := store.GetService(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				u := serviceUpdate(v)
				if err := c.decode(&u); err != nil {
					return nil, err
				}
				if err := k.UpdateService(c, c.staff(), u); err != nil {
					return nil, err
				}
				return c.apiService(v.ID)
			}},
			{post, "/services/{id}/command", auth.PermServices, "Act on the server: create, suspend, unsuspend, terminate, changepackage or changepassword", apiCommand{}, nil, func(c *reqCtx) (any, error) {
				var in apiCommand
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				v, err := store.GetService(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				if !slices.Contains(serviceCommands(v.Status), in.Action) {
					return nil, core.Userf("%q does not apply to a service that is %s", in.Action, v.Status)
				}
				return done(explained(k.RunModule(c, c.staff(), v.ID, in.Action, in.Reason)))
			}},
			{get, "/services/{id}/usage", auth.PermServices, "Disk space and traffic, asked from the server", nil, nil, func(c *reqCtx) (any, error) {
				u, err := k.ServiceUsage(c, c.id("id"))
				return u, explained(err)
			}},
			{get, "/services/{id}/upgrades", auth.PermServices, "Plans and billing cycles the service can change to, with prices", nil, nil, func(c *reqCtx) (any, error) {
				return every(k.UpgradeOffers(c, c.id("id")))
			}},
			{post, "/services/{id}/upgrade", auth.PermOrders, "Change plan, billing cycle or options; the result is the invoice to pay first, or null", core.UpgradeInput{}, nil, func(c *reqCtx) (any, error) {
				in := core.UpgradeInput{ServiceID: c.id("id")}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				inv, err := k.Upgrade(c, c.staff(), in)
				return map[string]any{"invoice": inv}, err
			}},
			{post, "/services/{id}/addons", auth.PermOrders, "Order an add-on for a running service; the result is its invoice", apiAddon{}, nil, func(c *reqCtx) (any, error) {
				var in apiAddon
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				return k.OrderAddon(c, c.staff(), c.id("id"), in.AddonID)
			}},
			{get, "/domains", auth.PermServices, "Find domains", nil, with("search", "status", "client"), func(c *reqCtx) (any, error) {
				return listed(store.ListDomains(c, pool, store.DomainFilter{Search: c.query("search"), Status: c.query("status"), ClientID: c.queryInt("client")}, c.apiPage()))
			}},
			{get, "/domains/{id}", auth.PermServices, "One domain", nil, nil, func(c *reqCtx) (any, error) { return store.GetDomain(c, pool, c.id("id")) }},
			{patch, "/domains/{id}", auth.PermServices, "Change the record of a domain, not its registration", core.DomainUpdate{}, nil, func(c *reqCtx) (any, error) {
				d, err := store.GetDomain(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				u := domainUpdate(d)
				if err := c.decode(&u); err != nil {
					return nil, err
				}
				if err := k.UpdateDomain(c, c.staff(), u); err != nil {
					return nil, err
				}
				return store.GetDomain(c, pool, d.ID)
			}},
			{post, "/domains/{id}/command", auth.PermServices, "Act at the registrar: register, transfer, renew or sync", apiCommand{}, nil, func(c *reqCtx) (any, error) {
				var in apiCommand
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				d, err := store.GetDomain(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				if !slices.ContainsFunc(registrarCommands(d), func(o option) bool { return o.Value == in.Action }) {
					return nil, core.Userf("%q does not apply to a domain that is %s", in.Action, d.Status)
				}
				return done(explained(k.RunRegistrar(c, c.staff(), d.ID, in.Action)))
			}},
			{post, "/domains/{id}/nameservers", auth.PermServices, "Change the nameservers at the registrar", apiNameservers{}, nil, func(c *reqCtx) (any, error) {
				var in apiNameservers
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				return done(explained(k.SetNameservers(c, c.staff(), c.id("id"), in.Nameservers)))
			}},
		},

		// Billing.
		[]apiRoute{
			{get, "/invoices", auth.PermBilling, "Find invoices", nil, with("search", "status", "client"), func(c *reqCtx) (any, error) {
				f := store.InvoiceFilter{Search: c.query("search"), Status: c.query("status"), ClientID: c.queryInt("client"), Today: k.Today()}
				if f.Status == "overdue" {
					f.Status, f.Overdue = "", true
				}
				return listed(store.ListInvoices(c, pool, f, c.apiPage()))
			}},
			{post, "/invoices", auth.PermBilling, "Create an invoice", core.CreateInvoiceInput{}, nil, func(c *reqCtx) (any, error) {
				in := core.CreateInvoiceInput{DueOn: k.Today()}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				inv, err := k.CreateInvoice(c, c.staff(), in)
				if err != nil {
					return nil, err
				}
				return c.apiInvoice(inv.ID)
			}},
			{get, "/invoices/{id}", auth.PermBilling, "One invoice with its lines and payments", nil, nil, func(c *reqCtx) (any, error) { return c.apiInvoice(c.id("id")) }},
			{patch, "/invoices/{id}", auth.PermBilling, "Change the lines, due date or notes of an invoice that is not paid", core.EditInvoiceInput{}, nil, func(c *reqCtx) (any, error) {
				inv, err := store.GetInvoice(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				in := core.EditInvoiceInput{DueOn: inv.DueOn, Notes: inv.Notes}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.ID = inv.ID
				if err := k.EditInvoice(c, c.staff(), in); err != nil {
					return nil, err
				}
				return c.apiInvoice(inv.ID)
			}},
			{post, "/invoices/{id}/publish", auth.PermBilling, "Send a draft to the client", nil, nil, func(c *reqCtx) (any, error) {
				return done(k.PublishInvoice(c, c.staff(), c.id("id"), true))
			}},
			{post, "/invoices/{id}/cancel", auth.PermBilling, "Cancel an unpaid invoice", nil, nil, func(c *reqCtx) (any, error) { return done(k.CancelInvoice(c, c.staff(), c.id("id"))) }},
			{post, "/invoices/{id}/payments", auth.PermBilling, "Record a payment; a reference is never counted twice", core.PaymentInput{}, nil, func(c *reqCtx) (any, error) {
				inv, err := store.GetInvoice(c, pool, c.id("id"))
				if err != nil {
					return nil, err
				}
				in := core.PaymentInput{Amount: inv.Balance(), Currency: inv.Currency}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.InvoiceID = inv.ID
				if _, err := k.ApplyPayment(c, c.staff(), in); err != nil {
					return nil, err
				}
				return c.apiInvoice(inv.ID)
			}},
			{post, "/invoices/{id}/credit", auth.PermBilling, "Pay an invoice from the client's credit", apiAmount{}, nil, func(c *reqCtx) (any, error) {
				var in apiAmount
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				if err := k.ApplyCredit(c, c.staff(), c.id("id"), in.Amount); err != nil {
					return nil, err
				}
				return c.apiInvoice(c.id("id"))
			}},
			{post, "/invoices/{id}/capture", auth.PermBilling, "Charge the client's stored payment method", nil, nil, func(c *reqCtx) (any, error) {
				return done(explained(k.Capture(c, c.staff(), c.id("id"))))
			}},
			{get, "/transactions", auth.PermBilling, "Payments and refunds", nil, with("client"), func(c *reqCtx) (any, error) {
				return listed(store.ListTransactions(c, pool, c.queryInt("client"), c.apiPage()))
			}},
			{post, "/transactions/{id}/refund", auth.PermRefunds, "Refund a payment", core.RefundInput{}, nil, func(c *reqCtx) (any, error) {
				var in core.RefundInput
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.TransactionID = c.id("id")
				return done(explained(k.Refund(c, c.staff(), in)))
			}},
			{get, "/quotes", auth.PermBilling, "Quotes", nil, []string{"client"}, func(c *reqCtx) (any, error) { return every(store.ListQuotes(c, pool, c.queryInt("client"))) }},
			{post, "/quotes", auth.PermBilling, "Create a quote", core.QuoteInput{}, nil, func(c *reqCtx) (any, error) {
				in := core.QuoteInput{ValidUntil: k.Today().AddDays(30)}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				q, err := k.SaveQuote(c, c.staff(), in)
				if err != nil {
					return nil, err
				}
				return c.apiQuote(q.ID)
			}},
			{get, "/quotes/{id}", auth.PermBilling, "One quote with its lines", nil, nil, func(c *reqCtx) (any, error) { return c.apiQuote(c.id("id")) }},
			{post, "/quotes/{id}/send", auth.PermBilling, "Send a quote to the client", nil, nil, func(c *reqCtx) (any, error) { return done(k.SendQuote(c, c.staff(), c.id("id"))) }},
			{del, "/quotes/{id}", auth.PermBilling, "Delete a quote", nil, nil, func(c *reqCtx) (any, error) {
				return done(k.Change(c, c.staff(), func(q db.Q) error { return store.DeleteQuote(c, q, c.id("id")) }, "Deleted quote %d", c.id("id")))
			}},
		},

		// Support.
		[]apiRoute{
			{get, "/tickets", auth.PermSupport, "Find tickets", nil, with("search", "status", "client", "department", "assigned_to"), func(c *reqCtx) (any, error) {
				_, ids, err := c.myDepartments()
				if err != nil {
					return nil, err
				}
				return listed(store.ListTickets(c, pool, store.TicketFilter{Search: c.query("search"), Status: c.query("status"), ClientID: c.queryInt("client"),
					DepartmentID: c.queryInt("department"), AssignedTo: c.queryInt("assigned_to"), Departments: ids}, c.apiPage()))
			}},
			{post, "/tickets", auth.PermSupport, "Open a ticket for a client", core.OpenTicketInput{}, nil, func(c *reqCtx) (any, error) {
				in := core.OpenTicketInput{Priority: "medium"}
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.ByAdmin = c.admin.ID
				t, err := k.OpenTicket(c, c.staff(), in)
				return t, err
			}},
			{get, "/tickets/{id}", auth.PermSupport, "One ticket with its messages", nil, nil, func(c *reqCtx) (any, error) { return c.apiTicket() }},
			{patch, "/tickets/{id}", auth.PermSupport, "Change how a ticket is filed", core.TicketUpdate{}, nil, func(c *reqCtx) (any, error) {
				t, err := c.staffTicket()
				if err != nil {
					return nil, err
				}
				u := ticketUpdate(t)
				if err := c.decode(&u); err != nil {
					return nil, err
				}
				if err := k.UpdateTicket(c, c.staff(), u); err != nil {
					return nil, err
				}
				return store.GetTicket(c, pool, t.ID)
			}},
			{post, "/tickets/{id}/replies", auth.PermSupport, "Answer a ticket, or add a staff note", core.ReplyInput{}, nil, func(c *reqCtx) (any, error) {
				t, err := c.staffTicket()
				if err != nil {
					return nil, err
				}
				var in core.ReplyInput
				if err := c.decode(&in); err != nil {
					return nil, err
				}
				in.TicketID, in.AdminID = t.ID, c.admin.ID
				if err := k.ReplyTicket(c, c.staff(), in); err != nil {
					return nil, err
				}
				return c.apiTicket()
			}},
			{post, "/tickets/{id}/close", auth.PermSupport, "Close a ticket", nil, nil, func(c *reqCtx) (any, error) {
				t, err := c.staffTicket()
				if err != nil {
					return nil, err
				}
				return done(k.CloseTicket(c, c.staff(), t.ID))
			}},
		},
	)
}

func apiReport(c *reqCtx) (any, error) {
	r, ok := report.Find(c.r.PathValue("name"))
	if !ok {
		return nil, core.ErrNotFound
	}
	from, until := c.reportPeriod()
	rows, err := r.Run(c, c.s.core.DB, from, until.AddDays(1), c.settings().Timezone)
	return map[string]any{"title": r.Title, "columns": r.Cols, "rows": rows}, err
}

func (c *reqCtx) apiProduct(id int64) (apiProduct, error) {
	p, err := store.GetProduct(c, c.s.core.DB, id)
	if err != nil {
		return apiProduct{}, err
	}
	prices, err := store.ProductPrices(c, c.s.core.DB, id)
	return apiProduct{p, prices}, err
}

func (c *reqCtx) saveAPIProduct(p apiProduct) (any, error) {
	id := p.ID
	if err := c.decode(&p); err != nil {
		return nil, err
	}
	p.ID = id
	for _, pr := range p.Prices {
		if !slices.Contains(sellableCycles, pr.Cycle) && pr.Cycle != billing.Free {
			return nil, core.Userf("%q is not a billing cycle", pr.Cycle)
		}
	}
	err := c.s.core.Change(c, c.staff(), func(q db.Q) (err error) {
		p.Product, err = core.SaveProduct(c, q, p.Product, p.Prices)
		return err
	}, "Saved product %s", lazy(func() string { return itoa(p.ID) }))
	return p, err
}

func (c *reqCtx) apiService(id int64) (any, error) {
	v, err := store.GetService(c, c.s.core.DB, id)
	if err != nil {
		return nil, err
	}
	as, err := store.ListServiceAddons(c, c.s.core.DB, id)
	return apiService{v, as}, err
}

func (c *reqCtx) apiInvoice(id int64) (any, error) {
	inv, err := store.GetInvoice(c, c.s.core.DB, id)
	if err != nil {
		return nil, err
	}
	v, err := c.invoiceView(inv)
	return apiInvoice{v.Invoice, v.Items, v.Transactions}, err
}

func (c *reqCtx) apiQuote(id int64) (any, error) {
	q, err := store.GetQuote(c, c.s.core.DB, id)
	if err != nil {
		return nil, err
	}
	items, err := store.QuoteItems(c, c.s.core.DB, id)
	return apiQuote{q, items}, err
}

func (c *reqCtx) apiTicket() (any, error) {
	t, err := c.staffTicket()
	if err != nil {
		return nil, err
	}
	rs, err := store.TicketReplies(c, c.s.core.DB, t.ID, true)
	return apiTicket{t, rs}, err
}

// explained lets staff read what a server, registrar or processor answered:
// errors that are not about a missing record become user errors.
func explained(err error) error {
	var ue *core.UserError
	if err == nil || errors.As(err, &ue) || errors.Is(err, core.ErrNotFound) || errors.Is(err, context.Canceled) {
		return err
	}
	return core.Userf("%v", err)
}
