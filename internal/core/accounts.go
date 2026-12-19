package core

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

func checkNewPassword(pw string) error {
	if auth.CheckNewPassword(pw) != nil {
		return Userf("a password must have %d to %d characters", auth.MinPasswordLen, auth.MaxPasswordLen)
	}
	return nil
}

// ErrBadLogin is returned for any authentication failure; callers must not
// reveal which part was wrong.
var ErrBadLogin = Userf("invalid e-mail address or password")

// ErrBadCode is returned for a wrong, expired or reused one-time code.
var ErrBadCode = Userf("invalid one-time code")

// ErrNeedTOTP means the password was right and a one-time code is needed.
var ErrNeedTOTP = errors.New("one-time code required")

// ClientInput is the editable profile of a client.
type ClientInput struct {
	Email          string `json:"email"`
	Password       string `json:"password"`
	FirstName      string `json:"first_name"`
	LastName       string `json:"last_name"`
	Company        string `json:"company"`
	Address1       string `json:"address1"`
	Address2       string `json:"address2"`
	City           string `json:"city"`
	State          string `json:"state"`
	Postcode       string `json:"postcode"`
	Country        string `json:"country"`
	Phone          string `json:"phone"`
	TaxID          string `json:"tax_id"`
	Currency       string `json:"currency"`
	MarketingOptIn bool   `json:"marketing_opt_in"`
	Current        string `json:"-"` // current password; clients need it to change their address
}

func (in *ClientInput) normalise() error {
	f := []*string{&in.Email, &in.FirstName, &in.LastName, &in.Company, &in.Address1, &in.Address2, &in.City,
		&in.State, &in.Postcode, &in.Phone, &in.TaxID}
	for _, p := range f {
		*p = cleanLine(*p)
		if len(*p) > 200 {
			return Userf("a field is too long")
		}
	}
	in.Country = strings.ToUpper(cleanLine(in.Country))
	addr, err := mail.ParseAddress(in.Email)
	if err != nil || addr.Address != in.Email {
		return Userf("please enter a valid e-mail address")
	}
	if in.FirstName == "" || in.LastName == "" {
		return Userf("first and last name are required")
	}
	if in.Country != "" && (len(in.Country) != 2 || in.Country[0] < 'A' || in.Country[0] > 'Z' || in.Country[1] < 'A' || in.Country[1] > 'Z') {
		return Userf("country must be a two-letter code")
	}
	return nil
}

// Register creates a client account. Staff (a.Kind == "admin") may create
// accounts without a password and when public registration is closed.
func (c *Core) Register(ctx context.Context, a Actor, in ClientInput) (store.Client, error) {
	var cl store.Client
	if a.Kind != "admin" && !c.Settings().AllowRegistration {
		return cl, Userf("registration is closed")
	}
	if err := in.normalise(); err != nil {
		return cl, err
	}
	var hash string
	if in.Password != "" || a.Kind != "admin" {
		if err := checkNewPassword(in.Password); err != nil {
			return cl, err
		}
		var err error
		if hash, err = auth.HashPassword(in.Password); err != nil {
			return cl, err
		}
	}
	if in.Currency == "" {
		cs := c.currencies(ctx)
		if len(cs) == 0 {
			return cl, fmt.Errorf("core: no currency configured")
		}
		in.Currency = cs[0].Code
	}
	if _, err := c.Currency(ctx, in.Currency); err != nil {
		return cl, Userf("unknown currency")
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		var err error
		cl, err = store.CreateClient(ctx, tx, store.Client{Email: in.Email, PasswordHash: hash, FirstName: in.FirstName,
			LastName: in.LastName, Company: in.Company, Address1: in.Address1, Address2: in.Address2, City: in.City,
			State: in.State, Postcode: in.Postcode, Country: in.Country, Phone: in.Phone, TaxID: in.TaxID,
			Currency: in.Currency, Status: "active", MarketingOptIn: in.MarketingOptIn})
		if db.IsUniqueViolation(err, "clients_email") {
			return Userf("an account with this e-mail address already exists")
		}
		if err != nil {
			return err
		}
		if err := c.audit(ctx, tx, a, cl.ID, "Created client account %s", cl.Email); err != nil {
			return err
		}
		return c.email(ctx, tx, EmailArgs{Template: "client_welcome", ClientID: cl.ID})
	})
	if err == nil && a.Kind != "admin" && c.Settings().RequireEmailVerification {
		err = c.SendVerification(ctx, cl.ID)
	}
	return cl, err
}

// UpdateClient saves profile changes. Clients cannot change their
// currency once they have invoices; staff can change status and flags too.
func (c *Core) UpdateClient(ctx context.Context, a Actor, id int64, in ClientInput, staff *store.Client) error {
	if err := in.normalise(); err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, id)
		if err != nil {
			return err
		}
		emailChanged := !strings.EqualFold(cl.Email, in.Email)
		// Whoever controls the address can reset the password, so an
		// unattended session must not be enough to change it.
		if emailChanged && a.Kind != "admin" && auth.VerifyPassword(cl.PasswordHash, in.Current) != nil {
			return Userf("enter your current password to change the e-mail address")
		}
		cl.Email, cl.FirstName, cl.LastName, cl.Company = in.Email, in.FirstName, in.LastName, in.Company
		cl.Address1, cl.Address2, cl.City, cl.State = in.Address1, in.Address2, in.City, in.State
		cl.Postcode, cl.Country, cl.Phone, cl.TaxID, cl.MarketingOptIn = in.Postcode, in.Country, in.Phone, in.TaxID, in.MarketingOptIn
		if in.Currency != "" && in.Currency != cl.Currency {
			var n int64
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM invoices WHERE client_id=$1`, id).Scan(&n); err != nil {
				return err
			}
			if n > 0 {
				return Userf("the currency cannot change once invoices exist")
			}
			if _, err := c.Currency(ctx, in.Currency); err != nil {
				return Userf("unknown currency")
			}
			cl.Currency = in.Currency
		}
		if staff != nil {
			cl.Status, cl.GroupID, cl.Notes = staff.Status, staff.GroupID, staff.Notes
			cl.TaxExempt, cl.LateFeeExempt, cl.OverdueExempt = staff.TaxExempt, staff.LateFeeExempt, staff.OverdueExempt
		}
		err = store.UpdateClient(ctx, tx, cl)
		if db.IsUniqueViolation(err, "clients_email") {
			return Userf("another account uses this e-mail address")
		}
		if err != nil {
			return err
		}
		if emailChanged {
			if _, err := tx.Exec(ctx, `UPDATE clients SET email_verified_at=NULL WHERE id=$1`, id); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, id, "Updated client profile")
	})
}

// Login is who signed in to the client area: the account owner, or one of
// the account's contacts.
type Login struct {
	Client  store.Client
	Contact *store.Contact
}

// PasswordHash is the stored hash of the credential that signed in.
func (l Login) PasswordHash() string {
	if l.Contact != nil {
		return l.Contact.PasswordHash
	}
	return l.Client.PasswordHash
}

// ClientLogin checks the credentials of an account owner or contact. On
// ErrNeedTOTP the password was right: the returned login is complete only
// after ClientTOTP accepts a code.
func (c *Core) ClientLogin(ctx context.Context, email, password, ip string) (Login, error) {
	l, err := c.findLogin(ctx, email)
	if errors.Is(err, store.ErrNotFound) {
		_ = auth.VerifyPassword("", password) // equalise timing; always a mismatch
		return Login{}, ErrBadLogin
	}
	if err != nil {
		return Login{}, err
	}
	a := Actor{Kind: "client", ID: l.Client.ID, IP: ip}
	who := l.Client.Email
	if l.Contact != nil {
		who = l.Contact.Email
	}
	if auth.VerifyPassword(l.PasswordHash(), password) != nil {
		c.Audit(ctx, a, l.Client.ID, "Failed login of %s", who)
		return Login{}, ErrBadLogin
	}
	if l.Client.Status == "closed" {
		return Login{}, ErrBadLogin
	}
	if l.Contact == nil && auth.NeedsRehash(l.Client.PasswordHash) {
		if h, err := auth.HashPassword(password); err == nil && store.SetClientPassword(ctx, c.DB, l.Client.ID, h) == nil {
			l.Client.PasswordHash = h
		}
	}
	if l.Contact == nil && l.Client.TOTPSecret != "" {
		return l, ErrNeedTOTP
	}
	return l, c.clientSignedIn(ctx, l, ip)
}

// ClientTOTP completes the login of a client whose password was accepted.
func (c *Core) ClientTOTP(ctx context.Context, id int64, code, ip string) (Login, error) {
	cl, err := store.GetClient(ctx, c.DB, id)
	if err != nil {
		return Login{}, err
	}
	a := Actor{Kind: "client", ID: id, IP: ip}
	if cl.Status == "closed" || !c.useTOTP(ctx, a.String(), cl.TOTPSecret, code) {
		c.Audit(ctx, a, id, "Failed two-factor code")
		return Login{}, ErrBadCode
	}
	l := Login{Client: cl}
	return l, c.clientSignedIn(ctx, l, ip)
}

func (c *Core) clientSignedIn(ctx context.Context, l Login, ip string) error {
	who := l.Client.Email
	if l.Contact != nil {
		who = l.Contact.Email
	} else if err := store.TouchClientLogin(ctx, c.DB, l.Client.ID); err != nil {
		return err
	}
	c.Audit(ctx, Actor{Kind: "client", ID: l.Client.ID, IP: ip}, l.Client.ID, "%s logged in", who)
	return nil
}

func (c *Core) findLogin(ctx context.Context, email string) (Login, error) {
	cl, err := store.GetClientByEmail(ctx, c.DB, email)
	if err == nil || !errors.Is(err, store.ErrNotFound) {
		return Login{Client: cl}, err
	}
	ct, err := store.GetContactByEmail(ctx, c.DB, email)
	if err != nil {
		return Login{}, err
	}
	cl, err = store.GetClient(ctx, c.DB, ct.ClientID)
	return Login{Client: cl, Contact: &ct}, err
}

// useTOTP checks a one-time code and burns it, so a code seen over
// someone's shoulder or captured in transit cannot be used a second time.
func (c *Core) useTOTP(ctx context.Context, subject, secret, code string) bool {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if secret == "" || !auth.CheckTOTP(secret, code) {
		return false
	}
	digest := auth.Digest(subject + ":" + code)
	// The entry outlives every time step in which the code is accepted.
	return store.PutToken(ctx, c.DB, digest, "totp", subject, 3*time.Minute) == nil
}

// SetTOTP turns two-factor login on (after checking a first code against
// the new secret) or, with an empty secret, off. a must be the client or
// admin whose login it is, or an admin resetting someone else's.
func (c *Core) SetTOTP(ctx context.Context, a Actor, kind string, id int64, secret, code string) error {
	if secret != "" && !auth.CheckTOTP(secret, strings.TrimSpace(code)) {
		return Userf("the code does not match; check the clock of your device and try again")
	}
	set, clientID := store.SetClientTOTP, id
	if kind == "admin" {
		if err := c.mayGrantAdmin(ctx, c.DB, a, id); err != nil {
			return err
		}
		set, clientID = store.SetAdminTOTP, 0
	}
	if err := set(ctx, c.DB, id, secret); err != nil {
		return err
	}
	state := "Enabled"
	if secret == "" {
		state = "Disabled"
	}
	c.Audit(ctx, a, clientID, "%s two-factor login", state)
	return nil
}

// ContactInput creates or edits a client's contact.
type ContactInput struct {
	ID          int64    `json:"-"`
	ClientID    int64    `json:"-"`
	Email       string   `json:"email"`
	FirstName   string   `json:"first_name"`
	LastName    string   `json:"last_name"`
	Phone       string   `json:"phone"`
	Password    string   `json:"password"` // empty keeps the current one; a contact without one cannot sign in
	Permissions []string `json:"permissions"`
	EmailPrefs  []string `json:"email_prefs"`
}

// SaveContact creates or updates a contact.
func (c *Core) SaveContact(ctx context.Context, a Actor, in ContactInput) (store.Contact, error) {
	var ct store.Contact
	p := ClientInput{Email: in.Email, FirstName: in.FirstName, LastName: in.LastName, Phone: in.Phone}
	if err := p.normalise(); err != nil {
		return ct, err
	}
	for _, x := range in.Permissions {
		if !contains(auth.ContactPerms, x) {
			return ct, Userf("unknown permission %q", x)
		}
	}
	for _, x := range in.EmailPrefs {
		if !contains(auth.ContactEmailKinds, x) {
			return ct, Userf("unknown e-mail kind %q", x)
		}
	}
	var hash string
	if in.Password != "" {
		if err := checkNewPassword(in.Password); err != nil {
			return ct, err
		}
		var err error
		if hash, err = auth.HashPassword(in.Password); err != nil {
			return ct, err
		}
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		if _, err := store.GetClientByEmail(ctx, tx, p.Email); err == nil {
			return Userf("an account with this e-mail address already exists")
		} else if !errors.Is(err, store.ErrNotFound) {
			return err
		}
		var err error
		ct, err = store.SaveContact(ctx, tx, store.Contact{ID: in.ID, ClientID: in.ClientID, Email: p.Email,
			FirstName: p.FirstName, LastName: p.LastName, Phone: p.Phone, PasswordHash: hash,
			Permissions: notNil(in.Permissions), EmailPrefs: notNil(in.EmailPrefs)})
		if db.IsUniqueViolation(err, "contacts_email") {
			return Userf("another contact uses this e-mail address")
		}
		if err != nil {
			return err
		}
		return c.audit(ctx, tx, a, in.ClientID, "Saved contact %s", ct.Email)
	})
	return ct, err
}

// ChangePassword changes the password of an account owner or contact after
// checking the current one, which staff (a.Kind "admin") need not know.
func (c *Core) ChangePassword(ctx context.Context, a Actor, l Login, current, next string) error {
	if a.Kind != "admin" && auth.VerifyPassword(l.PasswordHash(), current) != nil {
		return Userf("the current password is wrong")
	}
	if err := checkNewPassword(next); err != nil {
		return err
	}
	h, err := auth.HashPassword(next)
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		who := l.Client.Email
		if l.Contact != nil {
			ct := *l.Contact
			ct.PasswordHash, who = h, ct.Email
			if _, err := store.SaveContact(ctx, tx, ct); err != nil {
				return err
			}
		} else if err := store.SetClientPassword(ctx, tx, l.Client.ID, h); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, l.Client.ID, "Changed password of %s", who)
	})
}

const (
	purposeReset  = "reset"
	purposeVerify = "verify"
)

// RequestPasswordReset e-mails a one-time reset link if the address belongs
// to a client. It reports nothing either way, so it cannot be used to probe
// for accounts.
func (c *Core) RequestPasswordReset(ctx context.Context, email string) error {
	l, err := c.findLogin(ctx, email)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err // a database failure, the same whatever the address
	}
	cl := l.Client
	if cl.Status == "closed" {
		return nil
	}
	subject, to := "client:"+strconv.FormatInt(cl.ID, 10), []string(nil)
	if l.Contact != nil {
		subject, to = "contact:"+strconv.FormatInt(l.Contact.ID, 10), []string{l.Contact.Email}
	}
	tok, digest := auth.Token()
	return c.tx(ctx, func(tx db.Tx) error {
		if err := store.PutToken(ctx, tx, digest, purposeReset, subject, time.Hour); err != nil {
			return err
		}
		return c.email(ctx, tx, EmailArgs{Template: "password_reset", ClientID: cl.ID, To: to,
			Vars: map[string]string{"link": c.publicURL() + "/reset/" + tok}})
	})
}

// ResetPassword consumes a reset token and sets a new password.
func (c *Core) ResetPassword(ctx context.Context, token, password string) error {
	if err := checkNewPassword(password); err != nil {
		return err
	}
	h, err := auth.HashPassword(password)
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		subj, err := store.TakeToken(ctx, tx, auth.Digest(token), purposeReset)
		if err != nil {
			return Userf("this link is invalid or has expired")
		}
		kind, num, _ := strings.Cut(subj, ":")
		id, err := strconv.ParseInt(num, 10, 64)
		if err != nil {
			return err
		}
		// One reset ends every other outstanding reset link.
		if err := store.DropTokens(ctx, tx, purposeReset, subj); err != nil {
			return err
		}
		if kind == "contact" {
			ct, err := store.GetContact(ctx, tx, id)
			if err != nil {
				return err
			}
			ct.PasswordHash = h
			if _, err := store.SaveContact(ctx, tx, ct); err != nil {
				return err
			}
			return c.audit(ctx, tx, Actor{Kind: "client", ID: ct.ClientID}, ct.ClientID, "Contact %s reset their password by e-mail", ct.Email)
		}
		if err := store.SetClientPassword(ctx, tx, id, h); err != nil {
			return err
		}
		// Resetting by e-mail proves control of the address.
		if err := store.MarkClientEmailVerified(ctx, tx, id); err != nil && !errors.Is(err, store.ErrNotFound) {
			return err
		}
		return c.audit(ctx, tx, Actor{Kind: "client", ID: id}, id, "Reset password by e-mail")
	})
}

// SendVerification e-mails an address-verification link.
func (c *Core) SendVerification(ctx context.Context, clientID int64) error {
	tok, digest := auth.Token()
	return c.tx(ctx, func(tx db.Tx) error {
		if err := store.PutToken(ctx, tx, digest, purposeVerify, "client:"+strconv.FormatInt(clientID, 10), 24*time.Hour); err != nil {
			return err
		}
		return c.email(ctx, tx, EmailArgs{Template: "email_verify", ClientID: clientID,
			Vars: map[string]string{"link": c.publicURL() + "/verify/" + tok}})
	})
}

// VerifyEmail consumes a verification token.
func (c *Core) VerifyEmail(ctx context.Context, token string) error {
	return c.tx(ctx, func(tx db.Tx) error {
		subj, err := store.TakeToken(ctx, tx, auth.Digest(token), purposeVerify)
		if err != nil {
			return Userf("this link is invalid or has expired")
		}
		id, err := strconv.ParseInt(strings.TrimPrefix(subj, "client:"), 10, 64)
		if err != nil {
			return err
		}
		err = store.MarkClientEmailVerified(ctx, tx, id)
		if errors.Is(err, store.ErrNotFound) {
			return nil
		}
		return err
	})
}

// ChangeAdminPassword changes an admin's own password after checking the
// current one.
func (c *Core) ChangeAdminPassword(ctx context.Context, a Actor, ad store.Admin, current, next string) error {
	if auth.VerifyPassword(ad.PasswordHash, current) != nil {
		return Userf("the current password is wrong")
	}
	if err := checkNewPassword(next); err != nil {
		return err
	}
	h, err := auth.HashPassword(next)
	if err != nil {
		return err
	}
	ad.PasswordHash = h
	if _, err := store.SaveAdmin(ctx, c.DB, ad); err != nil {
		return err
	}
	c.Audit(ctx, a, 0, "Changed own password")
	return nil
}

// AdminLogin checks staff credentials. On ErrNeedTOTP the password was
// right and AdminTOTP completes the login.
func (c *Core) AdminLogin(ctx context.Context, email, password, ip string) (store.Admin, error) {
	ad, err := store.GetAdminByEmail(ctx, c.DB, email)
	if errors.Is(err, store.ErrNotFound) {
		_ = auth.VerifyPassword("", password) // equalise timing; always a mismatch
		return ad, ErrBadLogin
	}
	if err != nil {
		return ad, err
	}
	if auth.VerifyPassword(ad.PasswordHash, password) != nil || ad.Disabled {
		c.Audit(ctx, Actor{Kind: "admin", ID: ad.ID, IP: ip}, 0, "Failed admin login")
		return store.Admin{}, ErrBadLogin
	}
	if ad.TOTPSecret != "" {
		return ad, ErrNeedTOTP
	}
	return ad, c.adminSignedIn(ctx, ad, ip)
}

// AdminTOTP completes the login of an admin whose password was accepted.
func (c *Core) AdminTOTP(ctx context.Context, id int64, code, ip string) (store.Admin, error) {
	ad, err := store.GetAdmin(ctx, c.DB, id)
	if err != nil {
		return ad, err
	}
	a := Actor{Kind: "admin", ID: id, IP: ip}
	if ad.Disabled || !c.useTOTP(ctx, a.String(), ad.TOTPSecret, code) {
		c.Audit(ctx, a, 0, "Failed admin two-factor code")
		return store.Admin{}, ErrBadCode
	}
	return ad, c.adminSignedIn(ctx, ad, ip)
}

func (c *Core) adminSignedIn(ctx context.Context, ad store.Admin, ip string) error {
	c.Audit(ctx, Actor{Kind: "admin", ID: ad.ID, IP: ip}, 0, "Admin logged in")
	return store.TouchAdminLogin(ctx, c.DB, ad.ID)
}

// mayGrant checks that a may act on an account or role holding perms:
// whoever manages staff cannot give out, take over or edit more power than
// they hold themselves.
func (c *Core) mayGrant(ctx context.Context, q db.Q, a Actor, perms []string) error {
	if a.Kind != "admin" {
		return nil
	}
	self, err := store.GetAdmin(ctx, q, a.ID)
	if err != nil {
		return err
	}
	role, err := store.GetAdminRole(ctx, q, self.RoleID)
	if err != nil {
		return err
	}
	if !auth.Covers(role.Permissions, perms) {
		return Userf("this involves permissions you do not hold yourself")
	}
	return nil
}

// mayGrantAdmin is mayGrant for the role of an existing admin.
func (c *Core) mayGrantAdmin(ctx context.Context, q db.Q, a Actor, adminID int64) error {
	ad, err := store.GetAdmin(ctx, q, adminID)
	if err != nil {
		return err
	}
	role, err := store.GetAdminRole(ctx, q, ad.RoleID)
	if err != nil {
		return err
	}
	return c.mayGrant(ctx, q, a, role.Permissions)
}

// SaveRole creates or updates a staff role.
func (c *Core) SaveRole(ctx context.Context, a Actor, r store.AdminRole) (store.AdminRole, error) {
	r.Name = cleanLine(r.Name)
	if r.Name == "" {
		return r, Userf("a role needs a name")
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		if r.ID != 0 {
			old, err := store.GetAdminRole(ctx, tx, r.ID)
			if err != nil {
				return err
			}
			if err := c.mayGrant(ctx, tx, a, old.Permissions); err != nil {
				return err
			}
		}
		if err := c.mayGrant(ctx, tx, a, r.Permissions); err != nil {
			return err
		}
		var err error
		r, err = store.SaveAdminRole(ctx, tx, r)
		if db.IsUniqueViolation(err, "") {
			return Userf("another role has this name")
		}
		if err != nil {
			return err
		}
		// Editing one's own role must not lock the last administrator out.
		var n int64
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM admins a JOIN admin_roles r ON r.id=a.role_id
			WHERE NOT a.disabled AND 'all' = ANY(r.permissions)`).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			return Userf("at least one administrator must keep full access")
		}
		return c.audit(ctx, tx, a, 0, "Saved role %s", r.Name)
	})
	return r, err
}

// AdminInput creates or edits a staff account.
type AdminInput struct {
	ID       int64
	RoleID   int64
	Email    string
	Name     string
	Password string
	Disabled bool
	Depts    []int64
}

// SaveAdmin creates or updates a staff account.
func (c *Core) SaveAdmin(ctx context.Context, a Actor, in AdminInput) (store.Admin, error) {
	var ad store.Admin
	in.Email, in.Name = cleanLine(in.Email), cleanLine(in.Name)
	if _, err := mail.ParseAddress(in.Email); err != nil || in.Name == "" {
		return ad, Userf("a name and a valid e-mail address are required")
	}
	var hash string
	if in.Password != "" || in.ID == 0 {
		if err := checkNewPassword(in.Password); err != nil {
			return ad, err
		}
		var err error
		if hash, err = auth.HashPassword(in.Password); err != nil {
			return ad, err
		}
	}
	if in.ID != 0 && in.ID == a.ID && a.Kind == "admin" && in.Disabled {
		return ad, Userf("you cannot disable your own account")
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		role, err := store.GetAdminRole(ctx, tx, in.RoleID)
		if err != nil {
			return err
		}
		if err := c.mayGrant(ctx, tx, a, role.Permissions); err != nil {
			return err
		}
		if in.ID != 0 {
			if err := c.mayGrantAdmin(ctx, tx, a, in.ID); err != nil {
				return err
			}
			cur, err := store.GetAdmin(ctx, tx, in.ID)
			if err != nil {
				return err
			}
			if in.ID == a.ID && a.Kind == "admin" && cur.RoleID != in.RoleID {
				return Userf("you cannot change your own role")
			}
		}
		ad, err = store.SaveAdmin(ctx, tx, store.Admin{ID: in.ID, RoleID: in.RoleID, Email: in.Email, Name: in.Name,
			PasswordHash: hash, Disabled: in.Disabled})
		if db.IsUniqueViolation(err, "admins_email") {
			return Userf("another admin uses this e-mail address")
		}
		if err != nil {
			return err
		}
		if err := store.SetAdminDepartments(ctx, tx, ad.ID, in.Depts); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, 0, "Saved admin account %s", ad.Email)
	})
	return ad, err
}

// Bootstrap creates the first administrator, a full-access role, a default
// currency, a support department and the e-mail templates. It is a no-op
// once an admin exists.
func (c *Core) Bootstrap(ctx context.Context, email, name, password, currency string) error {
	if err := c.InstallDefaultTemplates(ctx); err != nil {
		return err
	}
	n, err := store.CountAdmins(ctx, c.DB)
	if err != nil || n > 0 {
		return err
	}
	if currency == "" {
		currency = "USD"
	}
	err = c.tx(ctx, func(tx db.Tx) error {
		if len(c.currencies(ctx)) == 0 {
			if err := store.SaveCurrency(ctx, tx, store.Currency{Code: currency, Prefix: currencyPrefix(currency),
				Suffix: currencySuffix(currency), Decimals: 2, Rate: 1, IsDefault: true}); err != nil {
				return err
			}
		}
		role, err := store.SaveAdminRole(ctx, tx, store.AdminRole{Name: "Full Administrator", Permissions: []string{string(auth.PermAll)}})
		if err != nil {
			return err
		}
		if _, err := store.SaveAdminRole(ctx, tx, store.AdminRole{Name: "Support", Permissions: []string{
			string(auth.PermClients), string(auth.PermSupport), string(auth.PermServices)}}); err != nil {
			return err
		}
		if _, err := store.SaveDepartment(ctx, tx, store.Department{Name: "Support", ClientsOnly: false}); err != nil {
			return err
		}
		if _, err := store.SaveDepartment(ctx, tx, store.Department{Name: "Billing", ClientsOnly: true, Sort: 1}); err != nil {
			return err
		}
		in := AdminInput{RoleID: role.ID, Email: email, Name: name, Password: password}
		if err := checkNewPassword(password); err != nil {
			return err
		}
		h, err := auth.HashPassword(in.Password)
		if err != nil {
			return err
		}
		_, err = store.SaveAdmin(ctx, tx, store.Admin{RoleID: role.ID, Email: email, Name: name, PasswordHash: h})
		return err
	})
	return err
}

func currencyPrefix(code string) string {
	switch code {
	case "USD", "CAD", "AUD", "NZD":
		return "$"
	case "GBP":
		return "£"
	case "EUR":
		return "€"
	case "CNY", "JPY":
		return "¥"
	}
	return ""
}

func currencySuffix(code string) string {
	if currencyPrefix(code) == "" {
		return " " + code
	}
	return ""
}

// CreateAPIKey creates an API credential for an admin and returns the
// secret, which is shown once and never stored.
func (c *Core) CreateAPIKey(ctx context.Context, a Actor, adminID int64, desc string, ips []netip.Prefix) (identifier, secret string, err error) {
	if err := c.mayGrantAdmin(ctx, c.DB, a, adminID); err != nil {
		return "", "", err
	}
	identifier = auth.RandomString(20, "abcdefghijklmnopqrstuvwxyz0123456789")
	secret, digest := auth.Token()
	_, err = store.CreateAPIKey(ctx, c.DB, store.APIKey{AdminID: adminID, Identifier: identifier, SecretHash: digest, Description: cleanLine(desc), AllowedIPs: ips})
	if err == nil {
		c.Audit(ctx, a, 0, "Created API key %s", identifier)
	}
	return identifier, secret, err
}

// APILogin authenticates an API request and returns the admin it acts for.
func (c *Core) APILogin(ctx context.Context, identifier, secret string, ip netip.Addr) (store.Admin, error) {
	k, err := store.GetAPIKey(ctx, c.DB, identifier)
	if errors.Is(err, store.ErrNotFound) {
		return store.Admin{}, ErrBadLogin
	}
	if err != nil {
		return store.Admin{}, err
	}
	if !auth.EqualDigest(k.SecretHash, auth.Digest(secret)) {
		return store.Admin{}, ErrBadLogin
	}
	if len(k.AllowedIPs) > 0 && !slices.ContainsFunc(k.AllowedIPs, func(p netip.Prefix) bool { return p.Contains(ip) }) {
		return store.Admin{}, ErrBadLogin
	}
	ad, err := store.GetAdmin(ctx, c.DB, k.AdminID)
	if err != nil {
		return ad, err
	}
	if ad.Disabled {
		return store.Admin{}, ErrBadLogin
	}
	return ad, store.TouchAPIKey(ctx, c.DB, k.ID)
}
