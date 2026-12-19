package core

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/store"
)

// ErrBadLogin is returned for any authentication failure; callers must not
// reveal which part was wrong.
var ErrBadLogin = errors.New("invalid e-mail address or password")

// ErrNeedTOTP means the password was right and a one-time code is needed.
var ErrNeedTOTP = errors.New("one-time code required")

// ClientInput is the editable profile of a client.
type ClientInput struct {
	Email, Password                 string
	FirstName, LastName, Company    string
	Address1, Address2, City, State string
	Postcode, Country, Phone, TaxID string
	Currency                        string
	MarketingOptIn                  bool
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
		if err := auth.CheckNewPassword(in.Password); err != nil {
			return cl, Userf("%v", err)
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

// ClientLogin checks credentials. On ErrNeedTOTP the caller asks for the
// code and calls again with it.
func (c *Core) ClientLogin(ctx context.Context, email, password, code, ip string) (store.Client, error) {
	cl, err := store.GetClientByEmail(ctx, c.DB, email)
	if err != nil {
		_ = auth.VerifyPassword("", password) // equalise timing; always a mismatch
		return cl, ErrBadLogin
	}
	if err := auth.VerifyPassword(cl.PasswordHash, password); err != nil {
		c.Audit(ctx, Actor{Kind: "client", ID: cl.ID, IP: ip}, cl.ID, "Failed login")
		return cl, ErrBadLogin
	}
	if cl.Status == "closed" {
		return cl, ErrBadLogin
	}
	if cl.TOTPSecret != "" {
		if code == "" {
			return cl, ErrNeedTOTP
		}
		if !auth.CheckTOTP(cl.TOTPSecret, code) {
			c.Audit(ctx, Actor{Kind: "client", ID: cl.ID, IP: ip}, cl.ID, "Failed two-factor code")
			return cl, ErrBadLogin
		}
	}
	if auth.NeedsRehash(cl.PasswordHash) {
		if h, err := auth.HashPassword(password); err == nil {
			_ = store.SetClientPassword(ctx, c.DB, cl.ID, h)
		}
	}
	_ = store.TouchClientLogin(ctx, c.DB, cl.ID)
	c.Audit(ctx, Actor{Kind: "client", ID: cl.ID, IP: ip}, cl.ID, "Logged in")
	return cl, nil
}

// ChangeClientPassword changes a password after checking the current one
// (staff pass an empty current password and Kind "admin").
func (c *Core) ChangeClientPassword(ctx context.Context, a Actor, id int64, current, next string) error {
	cl, err := store.GetClient(ctx, c.DB, id)
	if err != nil {
		return err
	}
	if a.Kind != "admin" && auth.VerifyPassword(cl.PasswordHash, current) != nil {
		return Userf("the current password is wrong")
	}
	if err := auth.CheckNewPassword(next); err != nil {
		return Userf("%v", err)
	}
	h, err := auth.HashPassword(next)
	if err != nil {
		return err
	}
	if err := store.SetClientPassword(ctx, c.DB, id, h); err != nil {
		return err
	}
	c.Audit(ctx, a, id, "Changed password")
	return nil
}

const (
	purposeReset  = "reset"
	purposeVerify = "verify"
)

// RequestPasswordReset e-mails a one-time reset link if the address belongs
// to a client. It reports nothing either way, so it cannot be used to probe
// for accounts.
func (c *Core) RequestPasswordReset(ctx context.Context, email string) error {
	cl, err := store.GetClientByEmail(ctx, c.DB, email)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err // a database failure, the same whatever the address
	}
	if cl.Status == "closed" {
		return nil
	}
	tok, digest := auth.Token()
	return c.tx(ctx, func(tx db.Tx) error {
		if err := store.PutToken(ctx, tx, digest, purposeReset, "client:"+strconv.FormatInt(cl.ID, 10), time.Hour); err != nil {
			return err
		}
		return c.email(ctx, tx, EmailArgs{Template: "password_reset", ClientID: cl.ID,
			Vars: map[string]string{"link": c.publicURL() + "/reset/" + tok}})
	})
}

// ResetPassword consumes a reset token and sets a new password.
func (c *Core) ResetPassword(ctx context.Context, token, password string) error {
	if err := auth.CheckNewPassword(password); err != nil {
		return Userf("%v", err)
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
		id, err := strconv.ParseInt(strings.TrimPrefix(subj, "client:"), 10, 64)
		if err != nil {
			return err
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

// AdminLogin checks staff credentials. Staff with a TOTP secret must give
// a valid code.
func (c *Core) AdminLogin(ctx context.Context, email, password, code, ip string) (store.Admin, error) {
	ad, err := store.GetAdminByEmail(ctx, c.DB, email)
	if err != nil {
		_ = auth.VerifyPassword("", password) // equalise timing; always a mismatch
		return ad, ErrBadLogin
	}
	if err := auth.VerifyPassword(ad.PasswordHash, password); err != nil || ad.Disabled {
		c.Audit(ctx, Actor{Kind: "admin", ID: ad.ID, IP: ip}, 0, "Failed admin login")
		return ad, ErrBadLogin
	}
	if ad.TOTPSecret != "" {
		if code == "" {
			return ad, ErrNeedTOTP
		}
		if !auth.CheckTOTP(ad.TOTPSecret, code) {
			c.Audit(ctx, Actor{Kind: "admin", ID: ad.ID, IP: ip}, 0, "Failed admin two-factor code")
			return ad, ErrBadLogin
		}
	}
	_ = store.TouchAdminLogin(ctx, c.DB, ad.ID)
	c.Audit(ctx, Actor{Kind: "admin", ID: ad.ID, IP: ip}, 0, "Admin logged in")
	return ad, nil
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
		if err := auth.CheckNewPassword(in.Password); err != nil {
			return ad, Userf("%v", err)
		}
		var err error
		if hash, err = auth.HashPassword(in.Password); err != nil {
			return ad, err
		}
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		var err error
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
		if err := auth.CheckNewPassword(password); err != nil {
			return Userf("%v", err)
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
func (c *Core) CreateAPIKey(ctx context.Context, a Actor, adminID int64, desc string) (identifier, secret string, err error) {
	identifier = auth.RandomString(20, "abcdefghijklmnopqrstuvwxyz0123456789")
	secret, digest := auth.Token()
	_, err = store.CreateAPIKey(ctx, c.DB, store.APIKey{AdminID: adminID, Identifier: identifier, SecretHash: digest, Description: cleanLine(desc)})
	if err == nil {
		c.Audit(ctx, a, 0, "Created API key %s", identifier)
	}
	return identifier, secret, err
}
