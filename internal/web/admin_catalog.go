package web

import (
	"errors"
	"maps"
	"slices"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// The forms below edit a record together with its prices.
type (
	pricedProduct struct {
		store.Product
		Prices []store.Price
	}
	pricedAddon struct {
		store.Addon
		Prices []store.Price
	}
	pricedTLD struct {
		store.TLD
		Prices []store.TLDPrice
	}
)

// adding reports whether the form of a record is for a new one.
func (c *reqCtx) adding() bool { return c.r.PathValue("key") == newKey }

// free returns an error for people if a record with a key they chose
// exists already; get looks for it.
func free[T any](_ T, err error) error {
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err == nil {
		return core.Userf("another record with this name or code already exists")
	}
	return err
}

func (c *reqCtx) moduleOptions(none string) []option {
	out := []option{{Label: none}}
	for name, m := range c.s.core.Modules {
		out = append(out, option{Value: name, Label: m.Label()})
	}
	sortOptions(out[1:])
	return out
}

var setupOptions = []option{{Value: "payment", Label: "When the first payment arrives"}, {Value: "order", Label: "As soon as it is ordered"},
	{Value: "accept", Label: "When staff accept the order"}, {Value: "never", Label: "Never, staff do it by hand"}}

func (s *Server) catalogRoutes() {
	const section = "/catalog"
	s.section(section, "Catalogue")
	pool := s.core.DB

	manage(s, records[store.ProductGroup]{section: section, path: "/catalog/groups", perm: auth.PermCatalog,
		title: "Product groups", one: "product group", about: "Sections of the store.",
		cols: []string{"Name", "Address", "Hidden"},
		list: func(c *reqCtx) ([]store.ProductGroup, error) { return store.ListProductGroups(c, pool) },
		key:  func(v store.ProductGroup) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.ProductGroup) []cell {
			return []cell{text(v.Name), text("/store/" + v.Slug), yes(v.Hidden)}
		},
		blank: func(*reqCtx) store.ProductGroup { return store.ProductGroup{} },
		fields: func(_ *reqCtx, f *form, v *store.ProductGroup) error {
			f.Text("name", "Name", &v.Name).Req()
			f.Text("slug", "Name in addresses", &v.Slug).Req().Hint("Small letters, digits and dashes.")
			f.Text("headline", "Headline", &v.Headline)
			f.Bool("hidden", "Hidden", &v.Hidden)
			number(f, "sort", "Position", &v.Sort)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.ProductGroup) (err error) {
			*v, err = store.SaveProductGroup(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.ProductGroup) error { return store.DeleteProductGroup(c, q, v.ID) },
	})

	manage(s, records[pricedProduct]{section: section, path: "/catalog/products", perm: auth.PermCatalog, stay: true,
		title: "Products", one: "product", about: "What clients can order.",
		cols: []string{"Name", "Kind", "Module", "Stock", "Status"},
		list: func(c *reqCtx) ([]pricedProduct, error) {
			ps, err := store.ListProducts(c, pool, 0)
			out := make([]pricedProduct, len(ps))
			for i, p := range ps {
				out[i].Product = p
			}
			return out, err
		},
		key: func(v pricedProduct) string { return idKey(v.ID) },
		row: func(c *reqCtx, v pricedProduct) []cell {
			stock, state := "", "active"
			if v.Stock != nil {
				stock = itoa(int64(*v.Stock))
			}
			switch {
			case v.Retired:
				state = "retired"
			case v.Hidden:
				state = "hidden"
			}
			return []cell{text(v.Name), text(c.T(humanise(v.Kind))), text(v.Module), num(stock), badge(state)}
		},
		blank: func(*reqCtx) pricedProduct {
			return pricedProduct{Product: store.Product{Kind: "hosting", PayType: "recurring", AutoSetup: "payment", Taxable: true, ProrataDay: 1}}
		},
		fields: s.productFields,
		save: func(c *reqCtx, q db.Q, v *pricedProduct) (err error) {
			v.Product, err = core.SaveProduct(c, q, v.Product, v.Prices)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v pricedProduct) error { return store.DeleteProduct(c, q, v.ID) },
	})

	manage(s, records[pricedAddon]{section: section, path: "/catalog/addons", perm: auth.PermCatalog,
		title: "Add-ons", one: "add-on", about: "Extras clients can order with a service.",
		cols: []string{"Name", "Retired"},
		list: func(c *reqCtx) ([]pricedAddon, error) {
			as, err := store.ListAddons(c, pool)
			out := make([]pricedAddon, len(as))
			for i, a := range as {
				out[i].Addon = a
			}
			return out, err
		},
		key: func(v pricedAddon) string { return idKey(v.ID) },
		row: func(c *reqCtx, v pricedAddon) []cell { return []cell{text(v.Name), yes(v.Retired)} },
		blank: func(*reqCtx) pricedAddon {
			return pricedAddon{Addon: store.Addon{Taxable: true, AutoSetup: "payment"}}
		},
		fields: func(c *reqCtx, f *form, v *pricedAddon) (err error) {
			products, err := c.productOptions("")
			if err != nil {
				return err
			}
			if v.ID != 0 {
				if v.Prices, err = store.AddonPrices(c, pool, v.ID); err != nil {
					return err
				}
			}
			f.Text("name", "Name", &v.Name).Req()
			f.Area("description", "Description", &v.Description)
			f.Refs("products", "Offered with", &v.Products, products)
			f.Select("auto_setup", "Set up", &v.AutoSetup, setupOptions)
			f.Bool("taxable", "Taxed", &v.Taxable)
			f.Bool("hidden", "Hidden", &v.Hidden)
			f.Bool("retired", "No longer for sale", &v.Retired)
			f.Prices("price", "Prices", &v.Prices)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *pricedAddon) (err error) {
			v.Addon, err = core.SaveAddon(c, q, v.Addon, v.Prices)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v pricedAddon) error { return store.DeleteAddon(c, q, v.ID) },
	})

	s.optionRoutes(section)

	manage(s, records[pricedTLD]{section: section, path: "/catalog/tlds", perm: auth.PermCatalog,
		title: "Domain extensions", one: "domain extension", about: "Domain names for sale and their prices.",
		cols: []string{"Extension", "Registrar", "Transfer code"},
		list: func(c *reqCtx) ([]pricedTLD, error) {
			ts, err := store.ListTLDs(c, pool)
			out := make([]pricedTLD, len(ts))
			for i, t := range ts {
				out[i].TLD = t
			}
			return out, err
		},
		key: func(v pricedTLD) string { return v.TLD.TLD },
		row: func(c *reqCtx, v pricedTLD) []cell {
			return []cell{text(v.TLD.TLD), text(v.Registrar), yes(v.EPPRequired)}
		},
		blank: func(*reqCtx) pricedTLD { return pricedTLD{TLD: store.TLD{EPPRequired: true}} },
		fields: func(c *reqCtx, f *form, v *pricedTLD) (err error) {
			if c.adding() {
				f.Text("tld", "Extension", &v.TLD.TLD).Req().Hint("For example .com or .co.uk.")
			} else if v.Prices, err = store.TLDPrices(c, pool, v.TLD.TLD, ""); err != nil {
				return err
			}
			f.Select("registrar", "Registrar", &v.Registrar, c.registrarOptions("None, staff do it by hand"))
			f.Bool("epp_required", "Transfers need a code", &v.EPPRequired)
			f.Bool("id_protection", "Contact details can be hidden", &v.IDProtection)
			f.Bool("dns_management", "DNS management", &v.DNSManagement)
			number(f, "grace_days", "Days it can be renewed after expiry", &v.GraceDays)
			number(f, "sort", "Position", &v.Sort)
			f.TLDPrices("price", "Prices", &v.Prices)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *pricedTLD) error {
			if c.adding() {
				v.TLD.TLD = "." + strings.Trim(strings.ToLower(v.TLD.TLD), ". ")
				if err := free(store.GetTLD(c, q, v.TLD.TLD)); err != nil {
					return err
				}
			}
			return core.SaveTLD(c, q, v.TLD, v.Prices)
		},
		remove: func(c *reqCtx, q db.Q, v pricedTLD) error { return store.DeleteTLD(c, q, v.TLD.TLD) },
	})

	manage(s, records[store.Promotion]{section: section, path: "/catalog/promotions", perm: auth.PermCatalog,
		title: "Promotions", one: "promotion", about: "Discount codes.",
		cols: []string{"Code", "Discount", "From", "Until", "Used"},
		list: func(c *reqCtx) ([]store.Promotion, error) { return store.ListPromotions(c, pool) },
		key:  func(v store.Promotion) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.Promotion) []cell {
			used := itoa(int64(v.Uses))
			if v.MaxUses != 0 {
				used += " / " + itoa(int64(v.MaxUses))
			}
			return []cell{text(v.Code), text(c.discount(v)), text(day(v.StartDate)), text(day(v.EndDate)), num(used)}
		},
		blank:  func(*reqCtx) store.Promotion { return store.Promotion{Kind: billing.PromoPercent} },
		fields: promotionFields,
		save: func(c *reqCtx, q db.Q, v *store.Promotion) (err error) {
			*v, err = core.SavePromotion(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.Promotion) error { return store.DeletePromotion(c, q, v.ID) },
	})
}

func (s *Server) productFields(c *reqCtx, f *form, v *pricedProduct) error {
	pool := s.core.DB
	groups, err := store.ListProductGroups(c, pool)
	if err != nil {
		return err
	}
	if len(groups) == 0 {
		return core.Userf("add a product group first")
	}
	if v.GroupID == 0 {
		v.GroupID = groups[0].ID
	}
	if v.ID != 0 {
		if v.Prices, err = store.ProductPrices(c, pool, v.ID); err != nil {
			return err
		}
	}
	products, err := c.productOptions("")
	if err != nil {
		return err
	}
	products = slices.DeleteFunc(products, func(o option) bool { return o.Value == itoa(v.ID) })
	tpls, err := store.ListEmailTemplates(c, pool)
	if err != nil {
		return err
	}
	welcome := []option{{Label: "None"}}
	for _, t := range tpls {
		if t.Kind == "product" {
			welcome = append(welcome, option{Value: t.Name, Label: humanise(t.Name)})
		}
	}
	servers, err := store.ListServers(c, pool)
	if err != nil {
		return err
	}
	farms := []option{{Label: "Any"}}
	for _, x := range servers {
		if x.GroupName != "" && !slices.ContainsFunc(farms, func(o option) bool { return o.Value == x.GroupName }) {
			farms = append(farms, option{Value: x.GroupName, Label: x.GroupName})
		}
	}

	f.Text("name", "Name", &v.Name).Req()
	f.Text("slug", "Name in addresses", &v.Slug).Req().Hint("Small letters, digits and dashes.")
	f.Ref("group", "Product group", &v.GroupID, refOptions(groups, "", func(g store.ProductGroup) (int64, string) { return g.ID, g.Name }))
	f.Select("kind", "Kind", &v.Kind, choices("hosting", "reseller", "server", "other"))
	f.Area("description", "Description", &v.Description).Hint("You can use Markdown.")
	number(f, "sort", "Position", &v.Sort)
	f.Bool("hidden", "Hidden", &v.Hidden).Hint("Not listed, but can be ordered by its address.")
	f.Bool("retired", "No longer for sale", &v.Retired)
	f.OptNumber("stock", "Stock", &v.Stock).Hint("Leave empty when there is no limit.")

	f.Section("Prices")
	f.Select("pay_type", "Payment", &v.PayType, []option{{Value: "recurring", Label: "Recurring"}, {Value: "onetime", Label: "One time"}, {Value: "free", Label: "Free"}})
	f.Bool("taxable", "Taxed", &v.Taxable)
	f.Prices("price", "Prices", &v.Prices).Hint("A billing cycle left empty is not for sale.")
	f.Bool("prorata", "Bill everyone on the same day of the month", &v.Prorata)
	number(f, "prorata_day", "Day of the month", &v.ProrataDay)
	number(f, "prorata_next", "Include the next month when ordered after day", &v.ProrataChargeNext).Hint("0 turns this off.")

	f.Section("Provisioning")
	f.Select("module", "Module", &v.Module, c.moduleOptions("None, staff do it by hand")).Hint("Save after changing it to see its settings.")
	if m := s.core.Modules[v.Module]; m != nil {
		v.ModuleConfig = maps.Clone(v.ModuleConfig)
		if v.ModuleConfig == nil {
			v.ModuleConfig = map[string]string{}
		}
		f.Plugin("module_", m.ProductFields(), v.ModuleConfig)
	}
	f.Select("server_group", "Server group", &v.ServerGroup, farms).Hint("New accounts go to the emptiest server of the group.")
	f.Select("auto_setup", "Set up", &v.AutoSetup, setupOptions)
	f.Bool("require_domain", "Needs a domain name", &v.RequireDomain)
	f.Select("welcome", "Welcome message", &v.WelcomeEmail, welcome)
	f.Refs("upgrades", "Clients may change to", &v.Upgrades, products)
	return nil
}

// optionRoutes registers configurable options: groups attached to
// products, options in a group, values of an option.
func (s *Server) optionRoutes(section string) {
	pool := s.core.DB
	group := func(c *reqCtx) (store.OptionGroup, []store.Option, error) {
		g, err := store.GetOptionGroup(c, pool, c.id("group"))
		if err != nil {
			return g, nil, err
		}
		opts, err := store.GroupOptions(c, pool, g.ID)
		return g, opts, err
	}

	manage(s, records[store.OptionGroup]{section: section, path: "/catalog/options", perm: auth.PermCatalog,
		title: "Configurable options", one: "option group", about: "Choices clients make when ordering, such as memory or location.",
		cols:  []string{"Name", "Products"},
		list:  func(c *reqCtx) ([]store.OptionGroup, error) { return store.ListOptionGroups(c, pool) },
		key:   func(v store.OptionGroup) string { return idKey(v.ID) },
		row:   func(c *reqCtx, v store.OptionGroup) []cell { return []cell{text(v.Name), num(len(v.Products))} },
		blank: func(*reqCtx) store.OptionGroup { return store.OptionGroup{} },
		fields: func(c *reqCtx, f *form, v *store.OptionGroup) error {
			products, err := c.productOptions("")
			if err != nil {
				return err
			}
			f.Text("name", "Name", &v.Name).Req()
			f.Text("description", "Description", &v.Description)
			f.Refs("products", "Products", &v.Products, products)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.OptionGroup) (err error) {
			*v, err = store.SaveOptionGroup(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.OptionGroup) error { return store.DeleteOptionGroup(c, q, v.ID) },
		extra: func(c *reqCtx, v store.OptionGroup) []cell {
			return []cell{{Text: "Options in this group", Href: urlf("/admin/catalog/options/%d/items", v.ID)}}
		},
		stay: true,
	})

	manage(s, records[store.Option]{path: "/catalog/options/{group}/items", perm: auth.PermCatalog,
		title: "Options", one: "option",
		cols: []string{"Name", "Kind", "Values", "Hidden"},
		list: func(c *reqCtx) ([]store.Option, error) {
			_, opts, err := group(c)
			return opts, err
		},
		key: func(v store.Option) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.Option) []cell {
			return []cell{text(v.Name), text(c.T(humanise(v.Kind))), num(len(v.Values)), yes(v.Hidden)}
		},
		blank: func(c *reqCtx) store.Option { return store.Option{GroupID: c.id("group"), Kind: "select"} },
		fields: func(c *reqCtx, f *form, v *store.Option) error {
			f.Text("name", "Name", &v.Name).Req()
			if c.adding() {
				f.Select("kind", "Kind", &v.Kind, []option{{Value: "select", Label: "One of several values"}, {Value: "toggle", Label: "On or off"}, {Value: "quantity", Label: "A quantity"}}).
					Hint("This cannot be changed later.")
			}
			if c.adding() || v.Kind == "quantity" {
				number(f, "min", "Smallest quantity", &v.MinQty)
				number(f, "max", "Largest quantity", &v.MaxQty)
			}
			f.Text("module_key", "Name the module knows it by", &v.ModuleKey)
			f.Bool("hidden", "Hidden", &v.Hidden)
			number(f, "sort", "Position", &v.Sort)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.Option) (err error) {
			*v, err = core.SaveOption(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.Option) error { return store.DeleteOption(c, q, v.ID) },
		extra: func(c *reqCtx, v store.Option) []cell {
			if v.Kind != "select" && len(v.Values) == 1 {
				return []cell{{Text: "Prices", Href: urlf("/admin/catalog/options/%d/items/%d/values/%d", v.GroupID, v.ID, v.Values[0].ID)}}
			}
			return []cell{{Text: "Values and prices", Href: urlf("/admin/catalog/options/%d/items/%d/values", v.GroupID, v.ID)}}
		},
		stay: true,
	})

	manage(s, records[store.OptionValue]{path: "/catalog/options/{group}/items/{option}/values", perm: auth.PermCatalog,
		title: "Values", one: "value",
		cols: []string{"Name", "Hidden"},
		list: func(c *reqCtx) ([]store.OptionValue, error) {
			_, opts, err := group(c)
			if err != nil {
				return nil, err
			}
			i := slices.IndexFunc(opts, func(o store.Option) bool { return o.ID == c.id("option") })
			if i < 0 {
				return nil, core.ErrNotFound
			}
			return opts[i].Values, nil
		},
		key:   func(v store.OptionValue) string { return idKey(v.ID) },
		row:   func(c *reqCtx, v store.OptionValue) []cell { return []cell{text(v.Name), yes(v.Hidden)} },
		blank: func(c *reqCtx) store.OptionValue { return store.OptionValue{OptionID: c.id("option")} },
		fields: func(_ *reqCtx, f *form, v *store.OptionValue) error {
			f.Text("name", "Name", &v.Name).Req()
			f.Text("module_value", "Value sent to the module", &v.ModuleValue)
			f.Bool("hidden", "Hidden", &v.Hidden)
			number(f, "sort", "Position", &v.Sort)
			f.Prices("price", "Prices", &v.Prices).Hint("Added to the price of the product. Empty means it costs nothing extra.")
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.OptionValue) (err error) {
			*v, err = store.SaveOptionValue(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.OptionValue) error { return store.DeleteOptionValue(c, q, v.ID) },
	})
}

// discount describes what a promotion takes off.
func (c *reqCtx) discount(p store.Promotion) string {
	switch p.Kind {
	case billing.PromoPercent:
		return formatRate(p.Value) + "%"
	case billing.PromoFreeSetup:
		return c.T("No setup fee")
	}
	cur := ""
	if p.Currency != nil {
		cur = *p.Currency
	}
	a := c.money(cur, money.Amount(p.Value))
	if p.Kind == billing.PromoOverride {
		return c.T("Costs %s", a)
	}
	return c.T("%s off", a)
}

func promotionFields(c *reqCtx, f *form, v *store.Promotion) error {
	products, err := c.productOptions("")
	if err != nil {
		return err
	}
	kind, cur := string(v.Kind), ""
	if v.Currency != nil {
		cur = *v.Currency
	}
	f.Text("code", "Code", &v.Code).Req()
	f.Select("kind", "Kind", &kind, []option{{Value: string(billing.PromoPercent), Label: "Percentage off"}, {Value: string(billing.PromoFixed), Label: "Amount off"},
		{Value: string(billing.PromoOverride), Label: "Fixed price"}, {Value: string(billing.PromoFreeSetup), Label: "No setup fee"}}).
		then(func() { v.Kind = billing.PromoKind(kind) })
	f.Select("currency", "Currency", &cur, append([]option{{Label: "None"}}, currencyOptions(c.currencies())...)).Hint("Needed when the discount is an amount of money.").
		then(func() {
			v.Currency = nil
			if cur != "" {
				v.Currency = &cur
			}
		})
	f.rateOrAmount("value", "Percentage or amount", &v.Value, func() (int, bool) {
		return c.decimals(cur), v.Kind == billing.PromoPercent
	})
	f.Bool("recurring", "Also on renewals", &v.Recurring)
	number(f, "recur_for", "Number of renewals", &v.RecurFor).Hint("0 means every renewal.")
	f.Section("Conditions")
	f.Refs("products", "Only for these products", &v.Products, products).Hint("None selected means all.")
	f.Checks("cycles", "Only for these billing cycles", &v.Cycles, cycleOptions(sellableCycles...)).Hint("None selected means all.")
	f.Date("start", "From", &v.StartDate)
	f.Date("end", "Until", &v.EndDate)
	number(f, "max_uses", "How often it can be used", &v.MaxUses).Hint("0 means there is no limit.")
	f.Bool("once", "Once per client", &v.OncePerClient)
	f.Bool("new_only", "New clients only", &v.NewClientsOnly)
	f.Area("notes", "Notes", &v.Notes).Hint("Only staff see this.")
	return nil
}
