package web

import (
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"

	"golang.org/x/text/language"
	"golang.org/x/text/language/display"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/registrar"
	"github.com/nmnmcc/whm/internal/store"
)

func (c *reqCtx) setCookie(name, value string, maxAge int) {
	//nolint:gosec // Secure is off only when the operator serves plain HTTP
	http.SetCookie(c.w, &http.Cookie{Name: name, Value: value, Path: "/", MaxAge: maxAge, HttpOnly: true,
		Secure: c.s.secure, SameSite: http.SameSiteLaxMode})
}

// regions lists every country, found by trying each two-letter code.
var regions = sync.OnceValue(func() []language.Region {
	var out []language.Region
	for a := 'A'; a <= 'Z'; a++ {
		for b := 'A'; b <= 'Z'; b++ {
			r, err := language.ParseRegion(string([]rune{a, b}))
			if err == nil && r.IsCountry() && r.String() == string([]rune{a, b}) && r.Canonicalize() == r {
				out = append(out, r)
			}
		}
	}
	return out
})

func countryOptions(lang string) []option {
	names := display.Regions(language.Make(lang))
	if names == nil {
		names = display.Regions(language.English)
	}
	out := []option{{Label: "Please choose"}}
	for _, r := range regions() {
		out = append(out, option{Value: r.String(), Label: names.Name(r)})
	}
	slices.SortStableFunc(out[1:], func(a, b option) int { return strings.Compare(a.Label, b.Label) })
	return out
}

func currencyOptions(cs []store.Currency) []option {
	out := make([]option, len(cs))
	for i, x := range cs {
		out[i] = option{Value: x.Code, Label: x.Code}
	}
	return out
}

// currency is the currency prices are shown in: the client's, or the one
// a guest chose, or the default.
func (c *reqCtx) currency() string {
	if c.client != nil {
		return c.client.Currency
	}
	cs := c.currencies()
	chosen := c.s.sessions.GetString(c, keyCur)
	if slices.ContainsFunc(cs, func(x store.Currency) bool { return x.Code == chosen }) {
		return chosen
	}
	if len(cs) > 0 {
		return cs[0].Code
	}
	return ""
}

func (s *Server) setCurrency(c *reqCtx) error {
	cur := c.r.FormValue("currency")
	if slices.ContainsFunc(c.currencies(), func(x store.Currency) bool { return x.Code == cur }) {
		s.sessions.Put(c, keyCur, cur)
	}
	return c.back("/store")
}

// shopper is the client prices are computed for; a guest is a client
// without an account.
func (c *reqCtx) shopper() store.Client {
	if c.client != nil {
		return *c.client
	}
	return store.Client{Currency: c.currency(), Status: "active"}
}

type cart struct{ core.Cart }

func (ct cart) size() int { return len(ct.Items) + len(ct.Domains) }

func (c *reqCtx) cart() cart {
	var ct cart
	if raw := c.s.sessions.GetString(c, keyCart); raw != "" {
		if err := json.Unmarshal([]byte(raw), &ct.Cart); err != nil {
			c.s.log.Error("cart", "err", err)
		}
	}
	return ct
}

func (c *reqCtx) saveCart(ct cart) error {
	if ct.size() > 50 {
		return core.Userf("too many items in one order")
	}
	b, err := json.Marshal(ct.Cart)
	if err != nil {
		return err
	}
	c.s.sessions.Put(c, keyCart, string(b))
	return nil
}

func (s *Server) visibleGroups(c *reqCtx) ([]store.ProductGroup, error) {
	gs, err := store.ListProductGroups(c, s.core.DB)
	return slices.DeleteFunc(gs, func(g store.ProductGroup) bool { return g.Hidden }), err
}

type offer struct {
	store.Product
	Price   *store.Price // cheapest way in; nil for free products
	SoldOut bool
}

type storefront struct {
	Groups   []store.ProductGroup
	Group    store.ProductGroup // the one shown
	Offers   []offer
	Currency string
}

func (s *Server) store(c *reqCtx) error {
	groups, err := s.visibleGroups(c)
	if err != nil {
		return err
	}
	d := storefront{Groups: groups, Currency: c.currency()}
	title := "Store"
	if slug := c.r.PathValue("group"); slug != "" {
		// Hidden groups stay reachable by their address.
		if d.Group, err = store.GetProductGroupBySlug(c, s.core.DB, slug); err != nil {
			return err
		}
	} else if len(groups) > 0 {
		d.Group = groups[0]
	}
	if d.Group.ID == 0 {
		return c.render(title, storePage(c, d))
	}
	title = d.Group.Name
	products, err := store.ListProducts(c, s.core.DB, d.Group.ID)
	if err != nil {
		return err
	}
	prices, err := store.AllProductPrices(c, s.core.DB, d.Currency)
	if err != nil {
		return err
	}
	for _, p := range products {
		if p.Hidden || p.Retired {
			continue
		}
		o := offer{Product: p, SoldOut: p.Stock != nil && *p.Stock <= 0}
		for _, pp := range prices {
			if pp.ProductID == p.ID && (p.PayType == "recurring") == pp.Cycle.Recurring() &&
				(o.Price == nil || pp.Cycle.Months() < o.Price.Cycle.Months()) {
				o.Price = &pp.Price
			}
		}
		if o.Price == nil && p.PayType != "free" {
			continue // not sold in this currency
		}
		d.Offers = append(d.Offers, o)
	}
	return c.render(title, storePage(c, d))
}

// configuration is a product with the choices made so far.
type configuration struct {
	Product  store.Product
	Currency string
	Prices   []store.Price
	Cycle    billing.Cycle
	Options  []shownOption
	Addons   []shownAddon
	Domain   string
	Error    string
}

// configure shows a product's options and puts it in the cart.
func (s *Server) configure(c *reqCtx) error {
	id, err := strconv.ParseInt(c.r.PathValue("product"), 10, 64)
	if err != nil {
		return core.ErrNotFound
	}
	p, err := store.GetProduct(c, s.core.DB, id)
	if err != nil {
		return err
	}
	if p.Retired {
		return core.ErrNotFound
	}
	cur := c.currency()
	prices, err := store.ProductPrices(c, s.core.DB, p.ID)
	if err != nil {
		return err
	}
	prices = slices.DeleteFunc(prices, func(x store.Price) bool {
		return x.Currency != cur || x.Cycle.Recurring() != (p.PayType == "recurring")
	})
	slices.SortFunc(prices, func(a, b store.Price) int { return a.Cycle.Months() - b.Cycle.Months() })
	if len(prices) == 0 && p.PayType != "free" {
		return core.Userf("%s is not available in %s", p.Name, cur)
	}
	opts, err := store.ProductOptions(c, s.core.DB, p.ID)
	if err != nil {
		return err
	}
	addons, err := store.AddonsForProduct(c, s.core.DB, p.ID)
	if err != nil {
		return err
	}
	d := configuration{Product: p, Currency: cur, Prices: prices, Domain: c.r.FormValue("domain")}
	d.Cycle = billing.Cycle(c.r.FormValue("cycle"))
	if !slices.ContainsFunc(prices, func(x store.Price) bool { return x.Cycle == d.Cycle }) && len(prices) > 0 {
		d.Cycle = prices[0].Cycle
	}
	item := core.CartItem{ProductID: p.ID, Cycle: d.Cycle, Domain: d.Domain, Options: map[int64]int64{}}
	if d.Options, err = c.chooseOptions(opts, cur, d.Cycle, nil); err != nil {
		return err
	}
	for _, o := range d.Options {
		item.Options[o.ID] = o.Chosen
	}
	chosen := c.r.PostForm["addon"]
	for _, a := range addons {
		ps, err := store.AddonPrices(c, s.core.DB, a.ID)
		if err != nil {
			return err
		}
		for _, x := range ps {
			if x.Currency == cur && (x.Cycle == d.Cycle || x.Cycle == billing.OneTime) {
				sa := shownAddon{Addon: a, Price: x, On: slices.Contains(chosen, strconv.FormatInt(a.ID, 10))}
				if sa.On {
					item.Addons = append(item.Addons, a.ID)
				}
				d.Addons = append(d.Addons, sa)
				break
			}
		}
	}
	// "update" redraws the page with the prices of another billing cycle.
	if c.post() && c.r.PostFormValue("update") == "" {
		ct := c.cart()
		ct.Items = append(ct.Items, item)
		_, err := s.core.PriceCart(c, c.shopper(), core.Cart{Items: []core.CartItem{item}})
		if err == nil {
			err = c.saveCart(ct)
		}
		if err == nil {
			return c.redirect("/cart")
		}
		var ue *core.UserError
		if !errors.As(err, &ue) {
			return err
		}
		d.Error = sentence(ue.Msg)
		c.status = http.StatusUnprocessableEntity
	}
	return c.render(p.Name, configurePage(c, d))
}

type shownOption struct {
	store.Option
	Chosen int64
	Values []shownValue
}

// field is the name of the option's form field.
func (o shownOption) field() string { return "option_" + strconv.FormatInt(o.ID, 10) }

type shownValue struct {
	ID          int64
	Name        string
	Price, Once money.Amount
}

// label names a choice with what it adds to the price.
func (v shownValue) label(c *reqCtx, cur string) string {
	l := v.Name
	if v.Price != 0 {
		l += " (+" + c.money(cur, v.Price) + ")"
	}
	if v.Once != 0 {
		l += " (" + c.T("plus %s setup", c.money(cur, v.Once)) + ")"
	}
	return l
}

type shownAddon struct {
	store.Addon
	Price store.Price
	On    bool
}

// chooseOptions lists the options of a product with what the form says, or
// else what the service has, or else the default.
func (c *reqCtx) chooseOptions(opts []store.Option, cur string, cy billing.Cycle, held map[string]int64) ([]shownOption, error) {
	var out []shownOption
	for _, o := range opts {
		has, ok := held[strconv.FormatInt(o.ID, 10)]
		if o.Hidden && !ok {
			continue
		}
		so := showOption(o, cur, cy, has)
		if len(so.Values) == 0 && o.Kind != "quantity" {
			continue
		}
		switch {
		case ok:
			so.Chosen = has
		case o.Kind == "quantity":
			so.Chosen = int64(o.MinQty)
		case o.Kind == "select":
			so.Chosen = so.Values[0].ID
		}
		if raw := c.r.PostFormValue(so.field()); raw != "" {
			var err error
			if so.Chosen, err = strconv.ParseInt(raw, 10, 64); err != nil {
				return nil, core.Userf("invalid choice for %s", o.Name)
			}
		}
		out = append(out, so)
	}
	return out, nil
}

// showOption prices the choices of an option. A value that is no longer
// offered is only shown to those who have it.
func showOption(o store.Option, cur string, cy billing.Cycle, held int64) shownOption {
	so := shownOption{Option: o}
	for _, v := range o.Values {
		if v.Hidden && v.ID != held {
			continue
		}
		sv := shownValue{ID: v.ID, Name: v.Name}
		for _, p := range v.Prices {
			if p.Currency == cur && p.Cycle == cy {
				sv.Price, sv.Once = p.Price, p.SetupFee
			}
		}
		so.Values = append(so.Values, sv)
	}
	return so
}

type cartView struct {
	Quote *core.CartQuote
	Cart  cart
	Names map[int64]string // product names by ID
	Error string
}

// priced returns the cart with its prices, or with the reason it cannot
// be ordered as it stands.
func (c *reqCtx) priced() (cartView, error) {
	v := cartView{Cart: c.cart(), Names: map[int64]string{}}
	if v.Cart.size() == 0 {
		return v, nil
	}
	for _, it := range v.Cart.Items {
		p, err := store.GetProduct(c, c.s.core.DB, it.ProductID)
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			return v, err
		}
		v.Names[it.ProductID] = p.Name
	}
	q, err := c.s.core.PriceCart(c, c.shopper(), v.Cart.Cart)
	var ue *core.UserError
	if errors.As(err, &ue) {
		v.Error = sentence(ue.Msg)
		return v, nil
	}
	if err != nil {
		return v, err
	}
	v.Quote = &q
	return v, nil
}

func (s *Server) showCart(c *reqCtx) error {
	v, err := c.priced()
	if err != nil {
		return err
	}
	return c.render("Your cart", cartPage(c, v))
}

// cartRemove drops a line: item=N for products, domain=N for domains.
func (s *Server) cartRemove(c *reqCtx) error {
	ct := c.cart()
	if i, err := strconv.Atoi(c.r.PostFormValue("item")); err == nil && i >= 0 && i < len(ct.Items) {
		ct.Items = slices.Delete(ct.Items, i, i+1)
	}
	if i, err := strconv.Atoi(c.r.PostFormValue("domain")); err == nil && i >= 0 && i < len(ct.Domains) {
		ct.Domains = slices.Delete(ct.Domains, i, i+1)
	}
	if err := c.saveCart(ct); err != nil {
		return err
	}
	return c.redirect("/cart")
}

func (s *Server) cartPromo(c *reqCtx) error {
	ct := c.cart()
	ct.PromoCode = strings.TrimSpace(c.r.PostFormValue("code"))
	if len(ct.PromoCode) > 100 {
		ct.PromoCode = ""
	}
	if err := c.saveCart(ct); err != nil {
		return err
	}
	return c.redirect("/cart")
}

func (s *Server) cartDomain(c *reqCtx) error {
	d := core.CartDomain{Name: strings.ToLower(strings.TrimSpace(c.r.PostFormValue("name"))),
		Transfer: c.r.PostFormValue("transfer") != "", EPPCode: strings.TrimSpace(c.r.PostFormValue("epp")),
		IDProtection: c.r.PostFormValue("id_protection") != "", Years: int(c.formInt("years"))}
	ct := c.cart()
	if slices.ContainsFunc(ct.Domains, func(x core.CartDomain) bool { return x.Name == d.Name }) {
		return c.redirect("/cart")
	}
	if _, err := s.core.PriceCart(c, c.shopper(), core.Cart{Domains: []core.CartDomain{d}}); err != nil {
		return c.do(err, "/domain-search", "")
	}
	ct.Domains = append(ct.Domains, d)
	if err := c.saveCart(ct); err != nil {
		return c.do(err, "/domain-search", "")
	}
	return c.redirect("/cart")
}

type checkout struct {
	cartView
	Gateways []option
	Notes    string
	Terms    string
}

func (s *Server) checkout(c *reqCtx) error {
	v, err := c.priced()
	if err != nil {
		return err
	}
	if v.Quote == nil {
		return c.redirect("/cart")
	}
	gws := s.core.EnabledGateways(c)
	d := checkout{cartView: v, Terms: c.settings().TermsURL}
	chosen := c.r.PostFormValue("gateway")
	for _, g := range gws {
		d.Gateways = append(d.Gateways, option{Value: g.Name(), Label: g.Label(), On: g.Name() == chosen})
	}
	if c.post() {
		d.Notes = c.r.PostFormValue("notes")
		if d.Terms != "" && c.r.PostFormValue("terms") == "" {
			err = core.Userf("please accept the terms of service")
		} else {
			in := core.PlaceOrderInput{ClientID: c.client.ID, Cart: v.Cart.Cart, Gateway: chosen, IP: c.ip(), Notes: d.Notes}
			if ck, cerr := c.r.Cookie(affiliateCookie); cerr == nil {
				in.Referrer = ck.Value
			}
			var inv *store.Invoice
			if _, inv, err = s.core.PlaceOrder(c, c.actor(), in); err == nil {
				s.sessions.Remove(c, keyCart)
				c.flash("Thank you, your order has been placed.")
				if inv != nil && c.may("billing") {
					return c.redirect("/invoices/%d", inv.ID)
				}
				return c.redirect("/")
			}
		}
		var ue *core.UserError
		if !errors.As(err, &ue) {
			return err
		}
		d.Error = sentence(ue.Msg)
		c.status = http.StatusUnprocessableEntity
	}
	return c.render("Checkout", checkoutPage(c, d))
}

type domainOffer struct {
	Name      string
	Available bool
	Premium   bool
	Prices    []store.TLDPrice // register or transfer prices per period
	TLD       store.TLD
}

type domainResults struct {
	Query    string
	Currency string
	Error    string
	Results  []domainOffer
	Prices   []store.TLDPrice // one-year price list
}

// domainSearch checks a name under every TLD on sale, the one typed first.
func (s *Server) domainSearch(c *reqCtx) error {
	cur := c.currency()
	tlds, err := store.ListTLDs(c, s.core.DB)
	if err != nil {
		return err
	}
	prices, err := store.AllTLDPrices(c, s.core.DB, cur)
	if err != nil {
		return err
	}
	d := domainResults{Query: strings.ToLower(strings.TrimSpace(c.r.URL.Query().Get("q"))), Currency: cur}
	byTLD := map[string][]store.TLDPrice{}
	for _, p := range prices {
		byTLD[p.TLD] = append(byTLD[p.TLD], p)
		if p.Years == 1 {
			d.Prices = append(d.Prices, p)
		}
	}
	if d.Query == "" {
		return c.render("Find a domain", domainSearchPage(c, d))
	}
	if !s.logins.allow("domains:" + c.ip()) {
		return errTooMany
	}
	names := domainCandidates(d.Query, tlds)
	if len(names) == 0 || registrar.CheckName(names[0]) != nil {
		d.Error = "Please enter a domain name, such as example.com."
		return c.render("Find a domain", domainSearchPage(c, d))
	}
	found, err := s.core.CheckDomains(c, names)
	var ue *core.UserError
	if errors.As(err, &ue) {
		d.Error = sentence(ue.Msg)
		return c.render("Find a domain", domainSearchPage(c, d))
	}
	if err != nil {
		return err
	}
	for _, n := range names {
		i := slices.IndexFunc(found, func(a registrar.Availability) bool { return a.Name == n })
		if i < 0 {
			continue
		}
		o := domainOffer{Name: n, Available: found[i].Available, Premium: found[i].Premium}
		for _, t := range tlds {
			if strings.HasSuffix(n, t.TLD) && len(t.TLD) > len(o.TLD.TLD) {
				o.TLD, o.Prices = t, byTLD[t.TLD]
			}
		}
		d.Results = append(d.Results, o)
	}
	return c.render("Find a domain", domainSearchPage(c, d))
}

// domainCandidates lists the names to check for what a visitor typed.
func domainCandidates(q string, tlds []store.TLD) []string {
	label, full := q, ""
	for _, t := range tlds {
		if strings.HasSuffix(q, t.TLD) && len(q) > len(t.TLD) && len(q)-len(t.TLD) < len(label) {
			label, full = strings.TrimSuffix(q, t.TLD), q
		}
	}
	if full == "" {
		label, _, _ = strings.Cut(q, ".")
	}
	var out []string
	if full != "" {
		out = append(out, full)
	}
	for _, t := range tlds {
		if n := label + t.TLD; n != full && len(out) < 12 {
			out = append(out, n)
		}
	}
	return out
}

func tldTable(c *reqCtx, prices []store.TLDPrice) table {
	t := table{Cols: []string{"Ending", "Register", "Transfer", "Renew"}}
	for _, p := range prices {
		row := []cell{text(p.TLD)}
		for _, a := range []*money.Amount{p.Register, p.Transfer, p.Renew} {
			if a == nil {
				row = append(row, cell{})
			} else {
				row = append(row, amount(c.money(p.Currency, *a)))
			}
		}
		t.add(row...)
	}
	return t
}
