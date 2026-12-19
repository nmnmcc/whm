package web

import (
	"errors"
	"fmt"
	"net/netip"
	"slices"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/store"
)

// integration is a payment gateway or registrar as staff configure it.
type integration struct {
	kind, name, label string
	fields            []plugin.Field
	state             core.PluginState
}

type serverForm struct {
	store.Server
	secret string
}

type adminForm struct {
	core.AdminInput
	account store.Admin
}

func (s *Server) setupRoutes() {
	const section = "/setup"
	s.addEntry(section, entry{auth.PermSettings, "/admin/setup/settings", "Settings", "Your company, billing rules, tax, support and automation."})
	s.staff("/setup/settings", auth.PermSettings, s.adminSettings)
	s.section(section, "Setup")
	pool := s.core.DB

	s.integrations(section, "gateway", "/setup/gateways", "Payment methods", "payment method", "How clients can pay.", func() []integration {
		var out []integration
		for name, g := range s.core.Gateways {
			out = append(out, integration{kind: "gateway", name: name, label: g.Label(), fields: g.Fields()})
		}
		return out
	})
	s.integrations(section, "registrar", "/setup/registrars", "Registrars", "registrar", "Where domain names are registered.", func() []integration {
		var out []integration
		for name, r := range s.core.Registrars {
			out = append(out, integration{kind: "registrar", name: name, label: r.Label(), fields: r.Fields()})
		}
		return out
	})

	manage(s, records[serverForm]{section: section, path: "/setup/servers", perm: auth.PermSettings, stay: true,
		title: "Servers", one: "server", about: "Control panels that accounts are created on.",
		cols: []string{"Name", "Module", "Host name", "Group", "Disabled"},
		list: func(c *reqCtx) ([]serverForm, error) {
			ss, err := store.ListServers(c, pool)
			out := make([]serverForm, len(ss))
			for i, x := range ss {
				out[i].Server = x
			}
			return out, err
		},
		key: func(v serverForm) string { return idKey(v.ID) },
		row: func(_ *reqCtx, v serverForm) []cell {
			return []cell{text(v.Name), text(v.Module), text(v.Hostname), text(v.GroupName), yes(v.Disabled)}
		},
		blank: func(*reqCtx) serverForm { return serverForm{Server: store.Server{Secure: true}} },
		fields: func(c *reqCtx, f *form, v *serverForm) error {
			f.Text("name", "Name", &v.Name).Req()
			f.Select("module", "Module", &v.Module, c.moduleOptions("Please choose"))
			f.Text("hostname", "Host name", &v.Hostname).Req()
			f.Text("ip", "IP address", &v.IP)
			number(f, "port", "Port", &v.Port).Hint("0 means the usual port of the control panel.")
			f.Bool("secure", "Check the certificate", &v.Secure).Hint("Turn this off only for a panel with a self-signed certificate on a network you trust.")
			f.Text("username", "Username", &v.Username).Complete("off")
			f.Password("secret", "Password or API token", &v.secret).Complete("off").Hint("Leave empty to keep the current one.")
			f.Lines("nameservers", "Nameservers", &v.Nameservers)
			number(f, "max_accounts", "Largest number of accounts", &v.MaxAccounts).Hint("0 means there is no limit.")
			f.Text("group", "Server group", &v.GroupName).Hint("Products choose a server from a group.")
			f.Bool("disabled", "Disabled", &v.Disabled).Hint("Takes no new accounts.")
			return nil
		},
		apply: func(c *reqCtx, v *serverForm) (err error) {
			v.Server, err = s.core.SaveServer(c, c.staff(), v.Server, v.secret)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v serverForm) error { return store.DeleteServer(c, q, v.ID) },
		extra: func(_ *reqCtx, v serverForm) []cell {
			return []cell{button("Test the connection", "/admin/setup/servers/%d/test", v.ID),
				link("Accounts on this server", "/admin/services?server=%d", v.ID)}
		},
	})
	s.staff("POST /setup/servers/{id}/test", auth.PermSettings, func(c *reqCtx) error {
		return c.told(s.core.TestServer(c, c.id("id")), "/admin/setup/servers", "The server answers and accepts the credentials.")
	})

	manage(s, records[store.Currency]{section: section, path: "/setup/currencies", perm: auth.PermSettings,
		title: "Currencies", one: "currency", about: "What clients can be billed in.",
		cols: []string{"Code", "Example", "Exchange rate", "Default"},
		list: func(c *reqCtx) ([]store.Currency, error) { return store.ListCurrencies(c, pool) },
		key:  func(v store.Currency) string { return v.Code },
		row: func(_ *reqCtx, v store.Currency) []cell {
			return []cell{text(v.Code), text(v.Format(123456)), num(v.Rate), yes(v.IsDefault)}
		},
		blank: func(*reqCtx) store.Currency { return store.Currency{Decimals: 2, Rate: 1} },
		fields: func(c *reqCtx, f *form, v *store.Currency) error {
			if c.adding() {
				f.Text("code", "Code", &v.Code).Req().Hint("The three-letter ISO code, such as EUR.")
			}
			f.Text("prefix", "Before the amount", &v.Prefix)
			f.Text("suffix", "After the amount", &v.Suffix)
			number(f, "decimals", "Decimals", &v.Decimals)
			rate := strconv.FormatFloat(v.Rate, 'f', -1, 64)
			f.Text("rate", "Exchange rate", &rate).Hint("How much one unit of the default currency is worth. Only used in reports; clients pay the prices you set.").then(func() {
				v.Rate, _ = strconv.ParseFloat(rate, 64) // 0 is refused below
			})
			f.Bool("default", "Default currency", &v.IsDefault)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.Currency) error {
			if v.Rate <= 0 {
				return core.Userf("the exchange rate must be a number above zero")
			}
			v.Code = strings.ToUpper(v.Code)
			if c.adding() && slices.ContainsFunc(c.currencies(), func(x store.Currency) bool { return x.Code == v.Code }) {
				return core.Userf("another record with this name or code already exists")
			}
			return core.SaveCurrency(c, q, *v)
		},
		remove: func(c *reqCtx, q db.Q, v store.Currency) error {
			err := store.DeleteCurrency(c, q, v.Code)
			if errors.Is(err, store.ErrNotFound) {
				return core.Userf("this is still in use and cannot be deleted")
			}
			return err
		},
	})

	manage(s, records[store.TaxRule]{section: section, path: "/setup/tax", perm: auth.PermSettings,
		title: "Tax rules", one: "tax rule", about: "Rates by country and state. Turn tax on in the settings.",
		cols: []string{"Name", "Level", "Country", "State or province", "Rate"},
		list: func(c *reqCtx) ([]store.TaxRule, error) { return store.ListTaxRules(c, pool) },
		key:  func(v store.TaxRule) string { return idKey(v.ID) },
		row: func(_ *reqCtx, v store.TaxRule) []cell {
			return []cell{text(v.Name), num(v.Level), text(v.Country), text(v.State), num(formatRate(int64(v.Rate)) + "%")}
		},
		blank: func(*reqCtx) store.TaxRule { return store.TaxRule{Level: 1} },
		fields: func(c *reqCtx, f *form, v *store.TaxRule) error {
			where := countryOptions(c.lang)
			where[0].Label = "Everywhere else"
			level := strconv.Itoa(int(v.Level))
			f.Text("name", "Name", &v.Name).Req().Hint("Shown on invoices, such as VAT.")
			percent(f, "rate", "Rate in percent", &v.Rate).Req()
			f.Select("country", "Country", &v.Country, where)
			f.Text("state", "State or province", &v.State).Hint("Leave empty for the whole country.")
			f.Select("level", "Level", &level, []option{{Value: "1", Label: "First tax"}, {Value: "2", Label: "Second tax, charged as well"}}).
				Hint("For places with two taxes. The most precise rule of each level applies.").then(func() {
				v.Level = 1
				if level == "2" {
					v.Level = 2
				}
			})
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.TaxRule) (err error) {
			if v.State != "" && v.Country == "" {
				return core.Userf("a state needs a country")
			}
			*v, err = store.SaveTaxRule(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.TaxRule) error { return store.DeleteTaxRule(c, q, v.ID) },
	})

	manage(s, records[store.Department]{section: section, path: "/setup/departments", perm: auth.PermSettings,
		title: "Support departments", one: "department", about: "Where tickets go.",
		cols: []string{"Name", "E-mail", "Clients only", "Hidden"},
		list: func(c *reqCtx) ([]store.Department, error) { return store.ListDepartments(c, pool) },
		key:  func(v store.Department) string { return idKey(v.ID) },
		row: func(_ *reqCtx, v store.Department) []cell {
			return []cell{text(v.Name), text(v.Email), yes(v.ClientsOnly), yes(v.Hidden)}
		},
		blank: func(*reqCtx) store.Department { return store.Department{} },
		fields: func(_ *reqCtx, f *form, v *store.Department) error {
			f.Text("name", "Name", &v.Name).Req()
			f.Text("description", "Description", &v.Description)
			f.Email("email", "E-mail address", &v.Email).Hint("Mail to this address opens tickets once your mail server hands it to “whm receive”.")
			f.Bool("clients_only", "Clients only", &v.ClientsOnly).Hint("Visitors without an account cannot choose it.")
			f.Bool("hidden", "Hidden", &v.Hidden)
			number(f, "sort", "Position", &v.Sort)
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.Department) (err error) {
			*v, err = store.SaveDepartment(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.Department) error { return store.DeleteDepartment(c, q, v.ID) },
	})

	manage(s, records[store.ClientGroup]{section: section, path: "/setup/client-groups", perm: auth.PermSettings,
		title: "Client groups", one: "client group", about: "Labels for clients, with an optional discount.",
		cols: []string{"Name", "Discount"},
		list: func(c *reqCtx) ([]store.ClientGroup, error) { return store.ListClientGroups(c, pool) },
		key:  func(v store.ClientGroup) string { return idKey(v.ID) },
		row: func(_ *reqCtx, v store.ClientGroup) []cell {
			return []cell{text(v.Name), num(formatRate(int64(v.Discount)) + "%")}
		},
		blank: func(*reqCtx) store.ClientGroup { return store.ClientGroup{} },
		fields: func(_ *reqCtx, f *form, v *store.ClientGroup) error {
			f.Text("name", "Name", &v.Name).Req()
			percent(f, "discount", "Discount in percent", &v.Discount).Hint("Taken off every order.")
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.ClientGroup) (err error) {
			*v, err = store.SaveClientGroup(c, q, *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.ClientGroup) error { return store.DeleteClientGroup(c, q, v.ID) },
	})

	manage(s, records[store.EmailTemplate]{section: section, path: "/setup/templates", perm: auth.PermSettings,
		title: "E-mail templates", one: "template", about: "What the messages to clients and staff say.",
		cols: []string{"Name", "Subject", "Kind", "Disabled"},
		list: func(c *reqCtx) ([]store.EmailTemplate, error) { return store.ListEmailTemplates(c, pool) },
		key:  func(v store.EmailTemplate) string { return v.Name },
		row: func(c *reqCtx, v store.EmailTemplate) []cell {
			return []cell{text(v.Name), text(v.Subject), text(c.T(humanise(v.Kind))), yes(v.Disabled)}
		},
		blank: func(*reqCtx) store.EmailTemplate { return store.EmailTemplate{} },
		fields: func(c *reqCtx, f *form, v *store.EmailTemplate) error {
			if c.adding() {
				f.Intro = "New templates can be used as the welcome message of a product."
				f.Text("name", "Name", &v.Name).Req().Hint("Small letters, digits and underscores.")
			}
			f.Text("subject", "Subject", &v.Subject).Req()
			f.Area("body", "Text", &v.Body).Req().Hint("Words in {{double braces}} are filled in when the message is sent.")
			f.Bool("disabled", "Disabled", &v.Disabled).Hint("Messages of this kind are not sent.")
			return nil
		},
		save: func(c *reqCtx, q db.Q, v *store.EmailTemplate) error {
			if c.adding() {
				if strings.Trim(v.Name, "abcdefghijklmnopqrstuvwxyz0123456789_") != "" || v.Name == newKey {
					return core.Userf("the name may contain small letters, digits and underscores only")
				}
				if err := free(store.GetEmailTemplate(c, q, v.Name)); err != nil {
					return err
				}
			}
			return core.SaveEmailTemplate(c, q, *v)
		},
		remove: func(c *reqCtx, q db.Q, v store.EmailTemplate) error { return store.DeleteEmailTemplate(c, q, v.Name) },
		fixed:  func(v store.EmailTemplate) bool { return !v.Custom },
	})

	s.staffRoutes(section)
}

// integrations registers the pages that configure one kind of plugin.
func (s *Server) integrations(section, kind, path, title, one, about string, all func() []integration) {
	manage(s, records[integration]{section: section, path: path, perm: auth.PermSettings, title: title, one: one, about: about,
		cols: []string{"Name", "Enabled"},
		list: func(c *reqCtx) ([]integration, error) {
			out := all()
			slices.SortFunc(out, func(a, b integration) int { return strings.Compare(a.label, b.label) })
			for i := range out {
				var err error
				if out[i].state, err = s.core.PluginConfig(c, s.core.DB, kind, out[i].name, out[i].fields); err != nil {
					return nil, err
				}
			}
			return out, nil
		},
		key: func(v integration) string { return v.name },
		row: func(_ *reqCtx, v integration) []cell { return []cell{text(v.label), yes(v.state.Enabled)} },
		fields: func(c *reqCtx, f *form, v *integration) error {
			f.Intro = v.label
			f.Bool("enabled", "Enabled", &v.state.Enabled)
			f.Plugin("config_", v.fields, v.state.Config)
			if _, ok := s.core.Gateways[v.name].(gateway.WebhookHandler); ok && kind == "gateway" {
				f.Section("Notifications")
				f.Note("Address for the processor's notifications (webhook)", s.core.URL("/gateway/"+v.name+"/webhook"))
			}
			return nil
		},
		apply: func(c *reqCtx, v *integration) error {
			return s.core.SavePluginConfig(c, c.staff(), kind, v.name, v.fields, v.state)
		},
	})
}

var permLabels = map[auth.Perm]string{
	auth.PermAll: "Everything", auth.PermClients: "Clients", auth.PermClientsDelete: "Close client accounts", auth.PermOrders: "Orders",
	auth.PermBilling: "Invoices and payments", auth.PermRefunds: "Refunds", auth.PermServices: "Services and domains", auth.PermSupport: "Support tickets",
	auth.PermCatalog: "Catalogue", auth.PermContent: "Content", auth.PermReports: "Reports", auth.PermSettings: "Setup", auth.PermAdmins: "Staff accounts and API keys",
	auth.PermLogs: "Logs",
}

// staffRoutes registers staff accounts, their roles and API keys.
func (s *Server) staffRoutes(section string) {
	pool := s.core.DB

	manage(s, records[adminForm]{section: section, path: "/setup/staff", perm: auth.PermAdmins,
		title: "Staff", one: "staff account", about: "Who may sign in here.",
		cols: []string{"Name", "E-mail", "Last sign-in", "Two-factor login", "Disabled"},
		list: func(c *reqCtx) ([]adminForm, error) {
			as, err := store.ListAdmins(c, pool)
			out := make([]adminForm, len(as))
			for i, a := range as {
				out[i] = adminForm{core.AdminInput{ID: a.ID, RoleID: a.RoleID, Email: a.Email, Name: a.Name, Disabled: a.Disabled}, a}
			}
			return out, err
		},
		key: func(v adminForm) string { return idKey(v.ID) },
		row: func(c *reqCtx, v adminForm) []cell {
			return []cell{text(v.Name), text(v.Email), text(c.timep(v.account.LastLoginAt)), yes(v.account.TOTPSecret != ""), yes(v.Disabled)}
		},
		blank: func(*reqCtx) adminForm { return adminForm{} },
		fields: func(c *reqCtx, f *form, v *adminForm) error {
			roles, err := store.ListAdminRoles(c, pool)
			if err != nil {
				return err
			}
			ds, err := store.ListDepartments(c, pool)
			if err != nil {
				return err
			}
			if v.ID != 0 {
				if v.Depts, err = store.AdminDepartments(c, pool, v.ID); err != nil {
					return err
				}
			} else if len(roles) > 0 {
				v.RoleID = roles[len(roles)-1].ID
			}
			f.Text("name", "Name", &v.Name).Req().Hint("Clients see it on your replies.")
			f.Email("email", "E-mail address", &v.Email).Req()
			pw := f.Password("password", "Password", &v.Password).Complete("new-password")
			if v.ID == 0 {
				pw.Req().Hint("At least 10 characters.")
			} else {
				pw.Hint("Leave empty to keep the current one.")
			}
			f.Ref("role", "Role", &v.RoleID, refOptions(roles, "", func(r store.AdminRole) (int64, string) { return r.ID, r.Name }))
			f.Refs("departments", "Support departments", &v.Depts, departmentOptions(ds, "")).Hint("None selected means all.")
			f.Bool("disabled", "Disabled", &v.Disabled)
			return nil
		},
		apply: func(c *reqCtx, v *adminForm) (err error) {
			v.account, err = s.core.SaveAdmin(c, c.staff(), v.AdminInput)
			if err == nil && v.account.ID == c.admin.ID {
				// A new password ends all sessions but the one it was set in.
				s.sessions.Put(c, keyAdminOK, stamp(v.account.PasswordHash))
			}
			return err
		},
		extra: func(_ *reqCtx, v adminForm) []cell {
			if v.account.TOTPSecret == "" {
				return nil
			}
			return []cell{button("Turn off two-factor login", "/admin/setup/staff/%d/two-factor-off", v.ID)}
		},
	})
	s.staff("POST /setup/staff/{id}/two-factor-off", auth.PermAdmins, func(c *reqCtx) error {
		return c.do(s.core.SetTOTP(c, c.staff(), "admin", c.id("id"), "", ""), "/admin/setup/staff", "Two-factor login is off.")
	})

	manage(s, records[store.AdminRole]{section: section, path: "/setup/roles", perm: auth.PermAdmins,
		title: "Roles", one: "role", about: "What staff are allowed to do.",
		cols: []string{"Name", "May use"},
		list: func(c *reqCtx) ([]store.AdminRole, error) { return store.ListAdminRoles(c, pool) },
		key:  func(v store.AdminRole) string { return idKey(v.ID) },
		row: func(c *reqCtx, v store.AdminRole) []cell {
			names := make([]string, len(v.Permissions))
			for i, p := range v.Permissions {
				names[i] = c.T(permLabels[auth.Perm(p)])
			}
			return []cell{text(v.Name), text(strings.Join(names, ", "))}
		},
		blank: func(*reqCtx) store.AdminRole { return store.AdminRole{} },
		fields: func(_ *reqCtx, f *form, v *store.AdminRole) error {
			var perms []option
			for _, p := range append([]auth.Perm{auth.PermAll}, auth.AllPerms...) {
				perms = append(perms, option{Value: string(p), Label: permLabels[p]})
			}
			f.Text("name", "Name", &v.Name).Req()
			f.Checks("permissions", "May use", &v.Permissions, perms)
			return nil
		},
		apply: func(c *reqCtx, v *store.AdminRole) (err error) {
			*v, err = s.core.SaveRole(c, c.staff(), *v)
			return err
		},
		remove: func(c *reqCtx, q db.Q, v store.AdminRole) error { return store.DeleteAdminRole(c, q, v.ID) },
	})

	s.addEntry(section, entry{auth.PermAdmins, "/admin/setup/api-keys", "API keys", "Access for programs."})
	s.staff("GET /setup/api-keys", auth.PermAdmins, s.adminAPIKeys)
	s.staff("/setup/api-keys/new", auth.PermAdmins, s.adminAPIKeyNew)
	s.staff("POST /setup/api-keys/{id}/delete", auth.PermAdmins, func(c *reqCtx) error {
		err := s.core.Change(c, c.staff(), func(q db.Q) error { return store.DeleteAPIKey(c, q, c.id("id")) }, "Deleted API key %d", c.id("id"))
		return c.do(err, "/admin/setup/api-keys", "The key no longer works.")
	})
}

func (s *Server) adminAPIKeys(c *reqCtx) error {
	ks, err := store.ListAPIKeys(c, s.core.DB)
	if err != nil {
		return err
	}
	as, err := store.ListAdmins(c, s.core.DB)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Description", "Identifier", "Acts as", "Addresses", "Last used", ""}, Empty: "There are no keys."}
	for _, k := range ks {
		who := ""
		if i := slices.IndexFunc(as, func(a store.Admin) bool { return a.ID == k.AdminID }); i >= 0 {
			who = as[i].Name
		}
		t.add(text(k.Description), text(k.Identifier), text(who), text(strings.Trim(fmt.Sprint(k.AllowedIPs), "[]")),
			text(c.timep(k.LastUsedAt)), button("Delete", "/admin/setup/api-keys/%d/delete", k.ID))
	}
	return c.showList("API keys", listPage{Table: t, Intro: "A key acts with the permissions of the staff account it belongs to. The API describes itself at /api/v1.",
		Actions: []cell{{Text: "Add a key", Href: "/admin/setup/api-keys/new"}}})
}

func (s *Server) adminAPIKeyNew(c *reqCtx) error {
	as, err := store.ListAdmins(c, s.core.DB)
	if err != nil {
		return err
	}
	owner, desc := c.admin.ID, ""
	var ips []string
	f := c.form("Create key")
	f.Text("description", "Description", &desc).Req().Hint("What the key is for.")
	f.Ref("admin", "Acts as", &owner, refOptions(as, "", func(a store.Admin) (int64, string) { return a.ID, a.Name }))
	f.Lines("ips", "Allowed addresses", &ips).Hint("One address or network per line, such as 192.0.2.0/24. Empty means any.")
	if f.Valid() {
		nets, err := parseNetworks(ips)
		var id, secret string
		if err == nil {
			id, secret, err = s.core.CreateAPIKey(c, c.staff(), owner, desc, nets)
		}
		if err == nil {
			return c.render("API key", secretPage(c, "Copy the key now. It is not stored and cannot be shown again.", c.T("Key"), id+":"+secret))
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Add a key", f)
}

// parseNetworks reads addresses and networks in CIDR notation.
func parseNetworks(lines []string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for _, l := range lines {
		if a, err := netip.ParseAddr(l); err == nil {
			out = append(out, netip.PrefixFrom(a.Unmap(), a.Unmap().BitLen()))
			continue
		}
		p, err := netip.ParsePrefix(l)
		if err != nil {
			return nil, core.Userf("%q is not an address or network", l)
		}
		out = append(out, p.Masked())
	}
	return out, nil
}

// days edits a list of numbers of days.
func (f *form) days(name, label string, v *[]int) *field {
	cur := strings.Trim(fmt.Sprint(*v), "[]")
	return f.add("text", name, label, cur, func(s string) error {
		out := []int{}
		for _, w := range strings.FieldsFunc(s, func(r rune) bool { return r == ' ' || r == ',' }) {
			n, err := strconv.Atoi(w)
			if err != nil || n < 0 || n > 3650 {
				return errors.New("Please enter numbers of days, such as 1 3 7.") //nolint:staticcheck // shown to the user as a sentence
			}
			out = append(out, n)
		}
		*v = out
		return nil
	})
}

func (s *Server) adminSettings(c *reqCtx) error {
	v := *s.core.Settings()
	v.OverdueNoticeDays, v.AttachmentTypes = slices.Clone(v.OverdueNoticeDays), slices.Clone(v.AttachmentTypes)
	decimals := 2
	if cs := c.currencies(); len(cs) > 0 {
		decimals = int(cs[0].Decimals)
	}
	f := c.form("Save")
	f.Section("Company")
	f.Text("company", "Company name", &v.CompanyName).Req()
	f.Email("email", "E-mail address", &v.CompanyEmail).Hint("Sender of your messages. Notices to staff go here as well.")
	f.Area("address", "Address", &v.CompanyAddress).Hint("Printed on invoices.")
	f.Text("tax_id", "Tax number", &v.CompanyTaxID)
	f.Text("timezone", "Time zone", &v.Timezone).Req().Hint("Such as Europe/Berlin. Days are counted in it.")
	f.Text("url", "Address of this site", &v.SystemURL).Hint("Used in messages when it differs from the one the server was started with.")
	f.Text("terms", "Address of your terms of service", &v.TermsURL)

	f.Section("Invoices")
	f.Text("invoice_prefix", "Start of invoice numbers", &v.InvoicePrefix)
	number(f, "invoice_days", "Send renewal invoices this many days before they are due", &v.InvoiceDaysBefore)
	number(f, "reminder_days", "Remind of unpaid invoices this many days before they are due", &v.ReminderDaysBefore).Hint("0 turns this off.")
	f.days("overdue_days", "Send overdue notices this many days after the due date", &v.OverdueNoticeDays)
	f.Bool("auto_credit", "Pay new invoices from credit", &v.AutoApplyCredit)
	number(f, "charge_days", "Charge stored cards this many days before the due date", &v.AutoChargeDaysBefore)
	number(f, "late_fee_days", "Add a late fee this many days after the due date", &v.LateFeeDays).Hint("0 turns this off.")
	f.Bool("late_fee_percent", "The late fee is a percentage", &v.LateFeePercent)
	f.rateOrAmount("late_fee", "Late fee", &v.LateFee, func() (int, bool) { return decimals, v.LateFeePercent })

	f.Section("Overdue services")
	f.Bool("suspend", "Suspend overdue services", &v.AutoSuspend)
	number(f, "suspend_days", "Days after the due date", &v.SuspendDays)
	f.Bool("unsuspend", "Unsuspend them when paid", &v.AutoUnsuspend)
	f.Bool("terminate", "Terminate services that stay unpaid", &v.AutoTerminate).Hint("This deletes the client's data.")
	number(f, "terminate_days", "Days after the due date until termination", &v.TerminateDays)
	number(f, "cancel_orders", "Cancel unpaid orders after this many days", &v.CancelUnpaidOrderDays).Hint("0 turns this off.")

	f.Section("Orders and accounts")
	f.Bool("registration", "Visitors may create accounts", &v.AllowRegistration)
	f.Bool("verify_email", "Clients must confirm their e-mail address before ordering", &v.RequireEmailVerification)
	f.Bool("auto_accept", "Accept paid orders automatically", &v.OrderAutoAccept)
	f.Bool("downgrade_credit", "Credit the difference when a client moves to a cheaper plan", &v.CreditOnDowngrade)
	f.Bool("client_cancel", "Clients may cancel services themselves", &v.ClientCanCancel)

	f.Section("Tax")
	f.Bool("tax", "Charge tax", &v.TaxEnabled)
	f.Bool("tax_inclusive", "Prices include tax", &v.TaxInclusive)
	f.Bool("tax_compound", "The second tax is charged on the first as well", &v.TaxCompound)
	f.Bool("tax_domains", "Domain names are taxed", &v.TaxDomains)
	f.Bool("tax_late_fees", "Late fees are taxed", &v.TaxLateFees)

	f.Section("Affiliates")
	f.Bool("affiliates", "Clients can earn commission for referring others", &v.AffiliatesEnabled)
	f.Bool("affiliate_percent", "The commission is a percentage", &v.AffiliatePercent)
	f.rateOrAmount("affiliate_commission", "Commission", &v.AffiliateCommission, func() (int, bool) { return decimals, v.AffiliatePercent })
	number(f, "affiliate_days", "Days until a commission is available", &v.AffiliateMaturityDays)
	f.Money("affiliate_min", "Smallest amount that can be withdrawn", &v.AffiliatePayoutMin, decimals)

	f.Section("Support")
	number(f, "ticket_hours", "Close answered tickets after this many hours", &v.TicketAutoCloseHours).Hint("0 turns this off.")
	f.Lines("attachment_types", "File types that can be attached", &v.AttachmentTypes)
	number(f, "attachment_mb", "Largest attachment in MB", &v.AttachmentMaxMB)

	f.Section("Automation")
	number(f, "cron_hour", "Hour of the daily billing run", &v.CronHour).Hint("0 to 23, in your time zone.")
	number(f, "domain_hours", "Hours between checks of a domain with its registrar", &v.DomainSyncHours)
	if f.Valid() {
		err := s.core.SaveSettings(c, c.staff(), v)
		if err == nil {
			c.flash("Saved.")
			return c.redirect("/admin/setup/settings")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Settings", f)
}
