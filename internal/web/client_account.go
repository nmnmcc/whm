package web

import (
	"encoding/base64"
	"errors"

	"github.com/a-h/templ"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) account(c *reqCtx) error { return c.render("Your account", accountPage(c)) }

// clientInput is what a client's profile form starts from.
func clientInput(cl store.Client) core.ClientInput {
	return core.ClientInput{Email: cl.Email, FirstName: cl.FirstName, LastName: cl.LastName, Company: cl.Company,
		Address1: cl.Address1, Address2: cl.Address2, City: cl.City, State: cl.State, Postcode: cl.Postcode,
		Country: cl.Country, Phone: cl.Phone, TaxID: cl.TaxID, Currency: cl.Currency, MarketingOptIn: cl.MarketingOptIn}
}

func (s *Server) accountProfile(c *reqCtx) error {
	in := clientInput(*c.client)
	f := c.form("Save")
	f.profile(&in)
	if c.contact == nil {
		f.Password("current", "Current password", &in.Current).Complete("current-password").
			Hint("Needed only to change the e-mail address.")
	}
	f.Bool("marketing", "Send me news and offers", &in.MarketingOptIn)
	if f.Valid() {
		err := s.core.UpdateClient(c, c.actor(), c.client.ID, in, nil)
		if err == nil {
			c.flash("Your details have been saved.")
			return c.redirect("/account")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Your details", f)
}

func (s *Server) accountPassword(c *reqCtx) error {
	var current, next string
	f := c.form("Change password")
	f.Password("current", "Current password", &current).Complete("current-password")
	f.Password("password", "New password", &next).Req().Complete("new-password").Hint("At least 10 characters. Changing it signs you out everywhere else.")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		err := s.core.ChangePassword(c, c.actor(), core.Login{Client: *c.client, Contact: c.contact}, current, next)
		if err == nil {
			c.flash("Your password has been changed.")
			if c.actor().Kind == "admin" {
				return c.redirect("/account")
			}
			l, err := c.loadLogin(c.client.ID)
			if err != nil {
				return err
			}
			s.sessions.Put(c, keyStamp, stamp(l.PasswordHash()))
			return c.redirect("/account")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Change password", f)
}

func (s *Server) accountVerify(c *reqCtx) error {
	if c.client.EmailVerifiedAt != nil {
		return c.redirect("/")
	}
	if !s.logins.allow("verify:" + itoa(c.client.ID)) {
		return errTooMany
	}
	return c.do(s.core.SendVerification(c, c.client.ID), "/", "We have sent you a new link.")
}

// totpSetup is the page that enrols an authenticator app.
type totpSetup struct {
	Form   *form
	Image  templ.SafeURL // a data: URL, which templ would otherwise refuse
	Secret string
	Active bool
	Off    string // path of the page that turns it off
}

// setupTOTP runs enrolment for a client or an admin. The new secret waits
// in the session until a first code proves the app holds it.
func (c *reqCtx) setupTOTP(a core.Actor, kind string, id int64, account string, active bool, home string) error {
	d := totpSetup{Active: active, Off: c.r.URL.Path + "/off"}
	if active {
		return c.render("Two-factor login", totpPage(c, d))
	}
	// The same key on every visit: the app may already hold it.
	sm, key := c.s.sessions, urlf("totp:%s:%d", kind, id)
	url := sm.GetString(c, key)
	if url == "" {
		var err error
		if url, err = auth.NewTOTP(c.s.core.Settings().CompanyName, account); err != nil {
			return err
		}
		sm.Put(c, key, url)
	}
	var err error
	if d.Secret, err = auth.TOTPSecret(url); err != nil {
		return err
	}
	var code string
	d.Form = c.form("Turn on")
	d.Form.Text("code", "Six-digit code the app shows", &code).Req().Complete("one-time-code")
	if d.Form.Valid() {
		err := c.s.core.SetTOTP(c, a, kind, id, d.Secret, code)
		if err == nil {
			sm.Remove(c, key)
			c.flash("Two-factor login is on. You will need your app the next time you sign in.")
			return c.redirect("%s", home)
		}
		if !d.Form.Reject(err) {
			return err
		}
	}
	png, err := auth.TOTPImage(url)
	if err != nil {
		return err
	}
	d.Image = templ.SafeURL("data:image/png;base64," + base64.StdEncoding.EncodeToString(png))
	return c.render("Two-factor login", totpPage(c, d))
}

// dropTOTP turns two-factor login off after checking the password.
func (c *reqCtx) dropTOTP(a core.Actor, kind string, id int64, hash, home string) error {
	var pw string
	f := c.form("Turn off")
	f.Intro = "Enter your password to turn two-factor login off."
	f.Password("password", "Password", &pw).Req().Complete("current-password")
	if f.Valid() {
		if !c.s.logins.allow(c.ip()) {
			return errTooMany
		}
		if auth.VerifyPassword(hash, pw) == nil {
			if err := c.s.core.SetTOTP(c, a, kind, id, "", ""); err != nil {
				return err
			}
			c.flash("Two-factor login is off.")
			return c.redirect("%s", home)
		}
		f.Reject(core.Userf("the password is wrong"))
	}
	return c.showForm("Turn off two-factor login", f)
}

func (s *Server) accountTOTP(c *reqCtx) error {
	return c.setupTOTP(c.actor(), "client", c.client.ID, c.client.Email, c.client.TOTPSecret != "", "/account")
}

func (s *Server) accountTOTPOff(c *reqCtx) error {
	return c.dropTOTP(c.actor(), "client", c.client.ID, c.client.PasswordHash, "/account")
}

func (s *Server) accountContacts(c *reqCtx) error {
	cs, err := store.ListContacts(c, s.core.DB, c.client.ID)
	if err != nil {
		return err
	}
	return c.showList("Contacts", listPage{
		Intro:   "Contacts are people who receive copies of your mail or sign in with their own password and limited access.",
		Actions: []cell{{Text: "Add a contact", Href: "/account/contacts/new"}}, Table: contactTable(cs, "/account/contacts/%d")})
}

func contactTable(cs []store.Contact, href string) table {
	t := table{Cols: []string{"Name", "E-mail", "Signs in"}, Empty: "There are no contacts."}
	for _, ct := range cs {
		t.add(link(ct.FirstName+" "+ct.LastName, href, ct.ID), text(ct.Email), yes(ct.PasswordHash != ""))
	}
	return t
}

func (s *Server) accountContact(c *reqCtx) error {
	return c.editContact(c.actor(), c.client.ID, c.id("id"), "/account/contacts", urlf("/account/contacts/%d/delete", c.id("id")))
}

// editContact edits (or, for id 0, adds) a contact of a client.
func (c *reqCtx) editContact(a core.Actor, clientID, id int64, home, remove string) error {
	in := core.ContactInput{ClientID: clientID, ID: id}
	title := "Add a contact"
	f := c.form("Save")
	if id != 0 {
		ct, err := store.GetContact(c, c.s.core.DB, id)
		if err != nil {
			return err
		}
		if ct.ClientID != clientID {
			return core.ErrNotFound
		}
		in.Email, in.FirstName, in.LastName, in.Phone = ct.Email, ct.FirstName, ct.LastName, ct.Phone
		in.Permissions, in.EmailPrefs = ct.Permissions, ct.EmailPrefs
		title = "Edit contact"
		f.Delete = remove
	}
	f.Text("first_name", "First name", &in.FirstName).Req()
	f.Text("last_name", "Last name", &in.LastName).Req()
	f.Email("email", "E-mail address", &in.Email).Req()
	f.Text("phone", "Phone", &in.Phone)
	f.Checks("email_prefs", "Receives copies of", &in.EmailPrefs, []option{
		{Value: "general", Label: "General messages"}, {Value: "invoice", Label: "Invoices"}, {Value: "product", Label: "Services"},
		{Value: "domain", Label: "Domains"}, {Value: "support", Label: "Support tickets"}})
	f.Password("password", "Password", &in.Password).Complete("new-password").
		Hint("Set one to let this person sign in. Leave empty to keep the current one.")
	f.Checks("permissions", "May", &in.Permissions, []option{
		{Value: auth.ContactProfile, Label: "Edit account details"}, {Value: auth.ContactOrders, Label: "Place orders"},
		{Value: auth.ContactBilling, Label: "See and pay invoices"}, {Value: auth.ContactServices, Label: "Manage services"},
		{Value: auth.ContactDomains, Label: "Manage domains"}, {Value: auth.ContactSupport, Label: "Open tickets"}})
	if f.Valid() {
		_, err := c.s.core.SaveContact(c, a, in)
		if err == nil {
			c.flash("The contact has been saved.")
			return c.redirect("%s", home)
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm(title, f)
}

func (s *Server) accountContactDelete(c *reqCtx) error {
	if err := store.DeleteContact(c, s.core.DB, c.client.ID, c.id("id")); err != nil {
		return err
	}
	s.core.Audit(c, c.actor(), c.client.ID, "Deleted contact %d", c.id("id"))
	c.flash("The contact has been deleted.")
	return c.redirect("/account/contacts")
}

func (s *Server) accountPayMethods(c *reqCtx) error {
	pms, err := store.ListPayMethods(c, s.core.DB, c.client.ID)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Payment method", "Expires", ""}, Empty: "No payment method is stored."}
	for _, pm := range pms {
		t.add(text(pm.Label), text(pm.Expires), button("Remove", "/account/payment-methods/%d/delete", pm.ID))
	}
	return c.showList("Payment methods", listPage{Table: t,
		Intro: "Cards are stored by the payment processor, not by us. Pay an invoice by card to add one; it is then charged for renewals."})
}

func (s *Server) accountPayMethodDelete(c *reqCtx) error {
	if err := store.DeletePayMethod(c, s.core.DB, c.client.ID, c.id("id")); err != nil {
		return err
	}
	s.core.Audit(c, c.actor(), c.client.ID, "Removed a stored payment method")
	return c.do(nil, "/account/payment-methods", "The payment method has been removed.")
}

func (s *Server) accountCredit(c *reqCtx) error {
	cur, err := s.core.Currency(c, c.client.Currency)
	if err != nil {
		return err
	}
	var amount money.Amount
	f := c.form("Add funds")
	f.Money("amount", "Amount", &amount, int(cur.Decimals)).Req().Hint("You pay this now and use it for later invoices.")
	if f.Valid() {
		inv, err := s.core.AddFunds(c, c.actor(), c.client.ID, amount)
		if err == nil {
			return c.redirect("/invoices/%d", inv.ID)
		}
		if !f.Reject(err) {
			return err
		}
	}
	t, err := c.creditTable(c.client.ID, cur)
	if err != nil {
		return err
	}
	return c.render("Credit", creditPage(c, *c.client, f, t))
}

func (c *reqCtx) creditTable(clientID int64, cur store.Currency) (table, error) {
	t := table{Cols: []string{"Date", "Description", "Amount"}, Empty: "There have been no credit movements."}
	es, err := store.ListCredit(c, c.s.core.DB, clientID)
	for _, e := range es {
		t.add(text(c.time(e.CreatedAt)), text(e.Description), amount(cur.Format(e.Amount)))
	}
	return t, err
}

func (s *Server) accountEmails(c *reqCtx) error {
	pg, n := c.paged()
	es, err := store.ListEmailLog(c, s.core.DB, c.client.ID, pg)
	if err != nil {
		return err
	}
	t := table{Cols: []string{"Subject", "Sent"}, Empty: "We have not sent you any messages yet."}
	for _, e := range es {
		t.add(link(e.Subject, "/account/emails/%d", e.ID), text(c.time(e.CreatedAt)))
	}
	return c.showList("Messages from us", listPage{Table: t, Pager: c.openPager(n, len(es))})
}

func (s *Server) accountEmail(c *reqCtx) error {
	e, err := store.GetEmailLog(c, s.core.DB, c.id("id"))
	if err != nil {
		return err
	}
	if e.ClientID == nil || *e.ClientID != c.client.ID {
		return core.ErrNotFound
	}
	return c.render(e.Subject, emailPage(c, e))
}

func referralTable(rs []store.AffiliateReferralRow) table {
	t := table{Cols: []string{"Product", "Since", "Status"}, Empty: "There are no referrals yet."}
	for _, r := range rs {
		t.add(text(r.ProductName), text(day(r.CreatedAt)), badge(r.Status))
	}
	return t
}

type affiliateView struct {
	Affiliate *store.Affiliate // nil before joining
	URL       string
	Referrals []store.AffiliateReferralRow
	CanPayout bool
}

func (s *Server) accountAffiliate(c *reqCtx) error {
	if !s.core.Settings().AffiliatesEnabled {
		return core.ErrNotFound
	}
	if c.post() {
		_, err := s.core.JoinAffiliates(c, c.actor(), c.client.ID)
		return c.do(err, "/account/affiliate", "Welcome to the affiliate programme.")
	}
	var d affiliateView
	af, err := store.GetAffiliateByClient(c, s.core.DB, c.client.ID)
	if errors.Is(err, store.ErrNotFound) {
		return c.render("Affiliate programme", affiliatePage(c, d))
	}
	if err != nil {
		return err
	}
	if d.Referrals, err = store.AffiliateReferrals(c, s.core.DB, af.ID); err != nil {
		return err
	}
	d.Affiliate, d.URL = &af, s.core.URL("/a/"+af.Code)
	d.CanPayout = af.Balance > 0 && af.Balance >= s.core.Settings().AffiliatePayoutMin
	return c.render("Affiliate programme", affiliatePage(c, d))
}

func (s *Server) accountAffiliatePayout(c *reqCtx) error {
	af, err := store.GetAffiliateByClient(c, s.core.DB, c.client.ID)
	if err != nil {
		return err
	}
	return c.do(s.core.AffiliatePayout(c, c.actor(), af.ID), "/account/affiliate", "Your commission has been added to your credit.")
}
