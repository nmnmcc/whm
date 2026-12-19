package web

import (
	"errors"
	"fmt"
	"net/url"
	"slices"
	"strings"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

func (s *Server) clientRoutes() {
	s.handle("GET /{$}", s.home)
	s.handle("POST /language", s.setLanguage)
	s.handle("POST /currency", s.setCurrency)
	s.handle("GET /a/{code}", s.affiliateVisit)

	s.handle("/login", s.login)
	s.handle("/login/code", s.loginCode)
	s.handle("POST /logout", s.logout)
	s.handle("/register", s.register)
	s.handle("/forgot", s.forgot)
	s.handle("/reset/{token}", s.reset)
	s.handle("/verify/{token}", s.verify)

	s.handle("GET /store", s.store)
	s.handle("GET /store/{group}", s.store)
	s.handle("/order/{product}", s.configure)
	s.handle("GET /cart", s.showCart)
	s.handle("POST /cart/remove", s.cartRemove)
	s.handle("POST /cart/promo", s.cartPromo)
	s.handle("POST /cart/domain", s.cartDomain)
	s.member("/checkout", auth.ContactOrders, s.checkout)
	s.handle("GET /domain-search", s.domainSearch)

	s.member("GET /services", auth.ContactServices, s.services)
	s.member("GET /services/{id}", auth.ContactServices, s.service)
	s.member("POST /services/{id}/password", auth.ContactServices, s.servicePassword)
	s.member("POST /services/{id}/panel", auth.ContactServices, s.servicePanel)
	s.member("/services/{id}/cancel", auth.ContactServices, s.serviceCancel)
	s.member("/services/{id}/upgrade", auth.ContactOrders, s.serviceUpgrade)
	s.member("/services/{id}/options", auth.ContactOrders, s.serviceOptions)
	s.member("/services/{id}/addons", auth.ContactOrders, s.serviceAddons)

	s.member("GET /domains", auth.ContactDomains, s.domains)
	s.member("GET /domains/{id}", auth.ContactDomains, s.domain)
	s.member("POST /domains/{id}/nameservers", auth.ContactDomains, s.domainNameservers)
	s.member("POST /domains/{id}/lock", auth.ContactDomains, s.domainLock)
	s.member("POST /domains/{id}/epp", auth.ContactDomains, s.domainEPP)
	s.member("POST /domains/{id}/renewal", auth.ContactDomains, s.domainRenewal)

	s.member("GET /invoices", auth.ContactBilling, s.invoices)
	s.member("GET /invoices/{id}", auth.ContactBilling, s.invoice)
	s.member("GET /invoices/{id}/pdf", auth.ContactBilling, s.invoicePDF)
	s.member("POST /invoices/{id}/pay", auth.ContactBilling, s.invoicePay)
	s.member("POST /invoices/{id}/credit", auth.ContactBilling, s.invoiceCredit)
	s.member("GET /invoices/{id}/return/{gateway}", auth.ContactBilling, s.invoiceReturn)
	s.mux.HandleFunc("POST /gateway/{gateway}/webhook", s.webhook)
	s.member("GET /quotes", auth.ContactBilling, s.quotes)
	s.member("GET /quotes/{id}", auth.ContactBilling, s.quote)
	s.member("POST /quotes/{id}/accept", auth.ContactBilling, s.quoteAccept)
	s.member("POST /quotes/{id}/decline", auth.ContactBilling, s.quoteDecline)

	s.member("GET /tickets", auth.ContactSupport, s.tickets)
	s.handle("/tickets/new", s.ticketNew)
	s.handle("GET /tickets/{mask}", s.ticket)
	s.handle("POST /tickets/{mask}/reply", s.ticketReply)
	s.handle("POST /tickets/{mask}/close", s.ticketClose)
	s.handle("POST /tickets/{mask}/rate", s.ticketRate)
	s.handle("GET /tickets/{mask}/files/{file}", s.ticketFile)

	s.handle("GET /news/{id}", s.announcement)
	s.handle("GET /help", s.helpIndex)
	s.handle("GET /help/{id}", s.helpArticle)
	s.handle("POST /help/{id}/useful", s.helpUseful)
	s.handle("GET /status", s.status)

	s.member("GET /account", "", s.account)
	s.member("/account/profile", auth.ContactProfile, s.accountProfile)
	s.member("/account/password", "", s.accountPassword)
	s.member("POST /account/verify", auth.ContactProfile, s.accountVerify)
	s.owner("/account/two-factor", s.accountTOTP)
	s.owner("/account/two-factor/off", s.accountTOTPOff)
	s.owner("GET /account/contacts", s.accountContacts)
	s.owner("/account/contacts/{id}", s.accountContact)
	s.owner("POST /account/contacts/{id}/delete", s.accountContactDelete)
	s.member("GET /account/payment-methods", auth.ContactBilling, s.accountPayMethods)
	s.member("POST /account/payment-methods/{id}/delete", auth.ContactBilling, s.accountPayMethodDelete)
	s.member("/account/credit", auth.ContactBilling, s.accountCredit)
	s.member("GET /account/emails", auth.ContactProfile, s.accountEmails)
	s.member("GET /account/emails/{id}", auth.ContactProfile, s.accountEmail)
	s.member("/account/affiliate", auth.ContactBilling, s.accountAffiliate)
	s.member("POST /account/affiliate/payout", auth.ContactBilling, s.accountAffiliatePayout)
}

// may reports whether the signed-in client or contact holds a contact
// permission. The account owner holds all of them.
func (c *reqCtx) may(perm string) bool {
	return c.client != nil && (c.contact == nil || perm == "" || slices.Contains(c.contact.Permissions, perm))
}

// member registers a page for signed-in clients with a permission.
func (s *Server) member(pattern, perm string, h handler) {
	s.handle(pattern, func(c *reqCtx) error {
		if c.client == nil {
			return errNeedLogin
		}
		if !c.may(perm) {
			return core.ErrForbidden
		}
		return h(c)
	})
}

// owner registers a page for the account owner alone. Contacts never reach
// what could widen their own access.
func (s *Server) owner(pattern string, h handler) {
	s.member(pattern, "", func(c *reqCtx) error {
		if c.contact != nil {
			return core.ErrForbidden
		}
		return h(c)
	})
}

// dashboard is what a signed-in client sees first.
type dashboard struct {
	News       []store.Announcement
	Services   int64 // active ones
	Domains    int64
	Tickets    []store.TicketRow
	Unpaid     []store.Invoice
	Due        money.Amount
	Renewals   []store.ServiceRow
	Unverified bool
	Issues     []store.NetworkIssue
}

func (d dashboard) unpaidTable(c *reqCtx) table {
	t := table{Cols: []string{"Invoice", "Due", "Amount due", "Status"}}
	for _, i := range d.Unpaid {
		t.add(link(i.Ref(), "/invoices/%d", i.ID), text(day(i.DueOn)), amount(c.money(i.Currency, i.Balance())), invoiceBadge(i, c.s.core.Today()))
	}
	return t
}

func (d dashboard) renewalTable() table {
	t := table{Cols: []string{"Service", "Domain", "Next due"}}
	for _, s := range d.Renewals {
		t.add(link(s.ProductName, "/services/%d", s.ID), text(s.Domain), text(day(s.NextDue)))
	}
	return t
}

func (s *Server) home(c *reqCtx) error {
	news, err := store.ListAnnouncements(c, s.core.DB, false, 5)
	if err != nil {
		return err
	}
	if c.client == nil {
		groups, err := s.visibleGroups(c)
		if err != nil {
			return err
		}
		return c.render(c.settings().CompanyName, homePage(c, groups, news))
	}
	d := dashboard{News: news}
	one := store.Page{Limit: 5}
	if c.may(auth.ContactServices) {
		if d.Renewals, d.Services, err = store.ListServices(c, s.core.DB, store.ServiceFilter{ClientID: c.client.ID, Status: core.StatusActive}, one); err != nil {
			return err
		}
	}
	if c.may(auth.ContactDomains) {
		if _, d.Domains, err = store.ListDomains(c, s.core.DB, store.DomainFilter{ClientID: c.client.ID, Status: core.DomainActive}, one); err != nil {
			return err
		}
	}
	if c.may(auth.ContactSupport) {
		if d.Tickets, _, err = store.ListTickets(c, s.core.DB, store.TicketFilter{ClientID: c.client.ID, Status: "active"}, one); err != nil {
			return err
		}
	}
	if c.may(auth.ContactBilling) {
		if d.Unpaid, err = store.ClientUnpaidInvoices(c, s.core.DB, c.client.ID); err != nil {
			return err
		}
		for _, i := range d.Unpaid {
			d.Due += i.Balance()
		}
	}
	if d.Issues, err = store.ListNetworkIssues(c, s.core.DB, false); err != nil {
		return err
	}
	d.Unverified = c.client.EmailVerifiedAt == nil && s.core.Settings().RequireEmailVerification
	return c.render(c.T("Welcome, %s", c.client.FirstName), dashboardPage(c, d))
}

func (s *Server) setLanguage(c *reqCtx) error {
	l := c.r.FormValue("lang")
	if !knownLanguage(l) {
		return core.ErrNotFound
	}
	s.sessions.Put(c, keyLang, l)
	if c.client != nil && c.contact == nil && c.admin == nil {
		if err := store.SetClientLanguage(c, s.core.DB, c.client.ID, l); err != nil {
			return err
		}
	}
	return c.back("/")
}

const affiliateCookie = "aff"

// affiliateVisit remembers who referred a visitor and shows the store.
func (s *Server) affiliateVisit(c *reqCtx) error {
	af, err := store.GetAffiliateByCode(c, s.core.DB, c.r.PathValue("code"))
	if err == nil && s.core.Settings().AffiliatesEnabled {
		if err := store.CountAffiliateVisit(c, s.core.DB, af.ID); err != nil {
			return err
		}
		c.setCookie(affiliateCookie, af.Code, 90*24*3600)
	} else if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	return c.redirect("/store")
}

// signIn opens a session for a client login and returns to where the
// visitor was going.
func (c *reqCtx) signIn(l core.Login) error {
	sm := c.s.sessions
	// A new token: one planted before signing in is worthless afterwards.
	if err := sm.RenewToken(c); err != nil {
		return err
	}
	sm.Put(c, keyClient, l.Client.ID)
	sm.Remove(c, keyContact)
	if l.Contact != nil {
		sm.Put(c, keyContact, l.Contact.ID)
	}
	sm.Put(c, keyStamp, stamp(l.PasswordHash()))
	return c.goNext("/")
}

func (c *reqCtx) goNext(fallback string) error {
	next := c.s.sessions.PopString(c, keyNext)
	if u, err := url.Parse(next); err != nil || next == "" || u.Host != "" || !localPath(u.Path) ||
		strings.HasPrefix(u.Path, "/admin") != strings.HasPrefix(fallback, "/admin") {
		next = fallback
	}
	return c.redirect("%s", next)
}

const keyPending = "pending" // account whose password was right, awaiting its code

func (s *Server) login(c *reqCtx) error {
	if c.client != nil {
		return c.redirect("/")
	}
	var email, password string
	f := c.form("Sign in")
	f.Email("email", "E-mail address", &email).Req().Complete("username")
	f.Password("password", "Password", &password).Req().Complete("current-password")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		l, err := s.core.ClientLogin(c, email, password, c.ip())
		switch {
		case err == nil:
			return c.signIn(l)
		case errors.Is(err, core.ErrNeedTOTP):
			if err := s.sessions.RenewToken(c); err != nil {
				return err
			}
			s.sessions.Put(c, keyPending, l.Client.ID)
			return c.redirect("/login/code")
		case errors.Is(err, core.ErrBadLogin):
			f.Reject(core.Userf("%v", err))
		default:
			return err
		}
	}
	return c.render("Sign in", loginPage(c, f))
}

func (s *Server) loginCode(c *reqCtx) error {
	id := s.sessions.GetInt64(c, keyPending)
	if id == 0 {
		return c.redirect("/login")
	}
	var code string
	f := c.form("Sign in")
	f.Text("code", "Six-digit code from your authenticator app", &code).Req().Complete("one-time-code")
	if f.Valid() {
		if !s.logins.allow(c.ip()) || !s.logins.allow(fmt.Sprintf("client:%d", id)) {
			return errTooMany
		}
		l, err := s.core.ClientTOTP(c, id, code, c.ip())
		if err == nil {
			s.sessions.Remove(c, keyPending)
			return c.signIn(l)
		}
		if !errors.Is(err, core.ErrBadCode) {
			return err
		}
		f.Reject(core.Userf("%v", err))
	}
	return c.showForm("Two-factor login", f)
}

// logout ends the client's part of the session; staff stay signed in.
func (s *Server) logout(c *reqCtx) error {
	if c.admin == nil {
		if err := s.sessions.Destroy(c); err != nil {
			return err
		}
		return c.redirect("/")
	}
	for _, k := range []string{keyClient, keyContact, keyStamp, keyCart} {
		s.sessions.Remove(c, k)
	}
	return c.redirect("/")
}

// profile adds the contact details of a client to a form.
func (f *form) profile(in *core.ClientInput) {
	f.Text("first_name", "First name", &in.FirstName).Req().Complete("given-name")
	f.Text("last_name", "Last name", &in.LastName).Req().Complete("family-name")
	f.Text("company", "Company", &in.Company).Complete("organization")
	if f.c.contact == nil {
		f.Email("email", "E-mail address", &in.Email).Req().Complete("email")
	}
	f.Text("phone", "Phone", &in.Phone).Complete("tel").Hint("With country code, such as +44 20 7946 0000.")
	f.Text("address1", "Address", &in.Address1).Complete("address-line1")
	f.Text("address2", "Address, second line", &in.Address2).Complete("address-line2")
	f.Text("city", "City", &in.City).Complete("address-level2")
	f.Text("state", "State or province", &in.State).Complete("address-level1")
	f.Text("postcode", "Postal code", &in.Postcode).Complete("postal-code")
	f.Select("country", "Country", &in.Country, countryOptions(f.c.lang))
	f.Text("tax_id", "Tax ID", &in.TaxID)
}

func (s *Server) register(c *reqCtx) error {
	if c.client != nil {
		return c.redirect("/")
	}
	if !s.core.Settings().AllowRegistration {
		return core.Userf("registration is closed")
	}
	in := core.ClientInput{Currency: c.currency()}
	f := c.form("Create account")
	f.profile(&in)
	if cs := c.currencies(); len(cs) > 1 {
		f.Select("currency", "Currency", &in.Currency, currencyOptions(cs)).Hint("It cannot change once you have an invoice.")
	}
	f.Password("password", "Password", &in.Password).Req().Complete("new-password").Hint("At least 10 characters.")
	f.Bool("marketing", "Send me news and offers", &in.MarketingOptIn)
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		cl, err := s.core.Register(c, c.actor(), in)
		if err == nil {
			return c.signIn(core.Login{Client: cl})
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Create an account", f)
}

func (s *Server) forgot(c *reqCtx) error {
	var email string
	f := c.form("Send reset link")
	f.Intro = "Enter your e-mail address and we will send you a link to set a new password."
	f.Email("email", "E-mail address", &email).Req().Complete("username")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		if err := s.core.RequestPasswordReset(c, email); err != nil {
			return err
		}
		// The same answer whether or not the account exists.
		c.flash("If an account uses that address, a reset link is on its way.")
		return c.redirect("/login")
	}
	return c.showForm("Reset your password", f)
}

func (s *Server) reset(c *reqCtx) error {
	var pw string
	f := c.form("Set password")
	f.Password("password", "New password", &pw).Req().Complete("new-password").Hint("At least 10 characters.")
	if f.Valid() {
		if !s.logins.allow(c.ip()) {
			return errTooMany
		}
		err := s.core.ResetPassword(c, c.r.PathValue("token"), pw)
		if err == nil {
			c.flash("Your password has been changed. You can sign in now.")
			return c.redirect("/login")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Choose a new password", f)
}

// verify asks for a click, so that mail scanners following links do not
// consume the token.
func (s *Server) verify(c *reqCtx) error {
	f := c.form("Confirm")
	f.Intro = "Press the button to confirm your e-mail address."
	if f.Valid() {
		err := s.core.VerifyEmail(c, c.r.PathValue("token"))
		if err == nil {
			c.flash("Thank you, your e-mail address is confirmed.")
			return c.redirect("/")
		}
		if !f.Reject(err) {
			return err
		}
	}
	return c.showForm("Confirm your e-mail address", f)
}

// owned returns v if it belongs to the signed-in client; anything else
// does not exist as far as the client is concerned.
func owned[T any](c *reqCtx, clientID int64, v T, err error) (T, error) {
	var zero T
	if err != nil {
		return zero, err
	}
	if clientID != c.client.ID {
		return zero, core.ErrNotFound
	}
	return v, nil
}

func overdue(i store.Invoice, today date.Date) bool {
	return i.Status == core.InvoiceUnpaid && i.DueOn.Before(today)
}

func invoiceBadge(i store.Invoice, today date.Date) cell {
	if overdue(i, today) {
		return cell{Text: "Overdue", Badge: "overdue"}
	}
	return badge(i.Status)
}
