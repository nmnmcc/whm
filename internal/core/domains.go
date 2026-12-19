package core

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
	"github.com/nmnmcc/whm/internal/store"
)

// Domain statuses.
const (
	DomainPending         = "pending"
	DomainPendingTransfer = "pending_transfer"
	DomainActive          = "active"
	DomainExpired         = "expired"
	DomainCancelled       = "cancelled"
	DomainTransferredAway = "transferred_away"
)

// Registrar actions.
const (
	RegRegister = "register"
	RegTransfer = "transfer"
	RegRenew    = "renew"
	RegSync     = "sync"
)

// settleDomain advances a domain's due date after payment and queues the
// registrar action the payment bought.
func (c *Core) settleDomain(ctx context.Context, tx db.Tx, id int64, kind string) error {
	d, err := store.LockDomain(ctx, tx, id)
	if err != nil {
		return err
	}
	due, err := paidThrough(ctx, tx, []string{ItemDomainRegister, ItemDomainTransfer, ItemDomainRenew}, id, d.NextDue)
	if err != nil {
		return err
	}
	d.NextDue = due
	if d.NextInvoice.Before(due) {
		d.NextInvoice = due
	}
	if err := store.UpdateDomain(ctx, tx, d); err != nil {
		return err
	}
	action := RegRenew
	switch kind {
	case ItemDomainRegister:
		action = RegRegister
	case ItemDomainTransfer:
		action = RegTransfer
	}
	if action != RegRenew && d.Status != DomainPending {
		return nil
	}
	return c.enqueueDomain(ctx, tx, d.ID, action)
}

// registrarFor returns a domain's registrar implementation and config.
func (c *Core) registrarFor(ctx context.Context, name string) (registrar.Registrar, plugin.Config, error) {
	if name == "" {
		name = "manual"
	}
	r, ok := c.Registrars[name]
	if !ok {
		return nil, nil, fmt.Errorf("core: unknown registrar %q", name)
	}
	st, err := c.PluginConfig(ctx, c.DB, "registrar", name, r.Fields())
	if err != nil {
		return nil, nil, err
	}
	if !st.Enabled && name != "manual" {
		return nil, nil, Userf("registrar %s is not enabled", r.Label())
	}
	return r, st.Config, nil
}

// RunRegistrar performs a registrar action on a domain now. Like
// RunModule, it changes the record only after the registrar confirms.
func (c *Core) RunRegistrar(ctx context.Context, a Actor, domainID int64, action string) error {
	d, err := store.GetDomain(ctx, c.DB, domainID)
	if err != nil {
		return err
	}
	r, cfg, err := c.registrarFor(ctx, d.Registrar)
	if err != nil {
		return err
	}
	cl, err := store.GetClient(ctx, c.DB, d.ClientID)
	if err != nil {
		return err
	}
	epp, err := c.Box.Open(d.EPPCode)
	if err != nil {
		return err
	}
	in := registrar.Domain{Name: d.Name, Years: int(d.Years), Nameservers: d.Nameservers, EPPCode: epp,
		IDProtection: d.IDProtection, Registrant: registrar.Contact{FirstName: cl.FirstName, LastName: cl.LastName,
			Company: cl.Company, Email: cl.Email, Phone: cl.Phone, Address1: cl.Address1, Address2: cl.Address2,
			City: cl.City, State: cl.State, Postcode: cl.Postcode, Country: cl.Country}}
	var info registrar.Info
	switch action {
	case RegRegister:
		if d.Status != DomainPending {
			return Userf("domain is %s, not pending", d.Status)
		}
		err = r.Register(ctx, cfg, in)
	case RegTransfer:
		if d.Status != DomainPending {
			return Userf("domain is %s, not pending", d.Status)
		}
		err = r.Transfer(ctx, cfg, in)
	case RegRenew:
		err = r.Renew(ctx, cfg, d.Name, int(d.Years))
	case RegSync:
		info, err = r.Info(ctx, cfg, d.Name)
	default:
		return fmt.Errorf("core: unknown registrar action %q", action)
	}
	msg := ""
	if err != nil {
		msg = err.Error()
	}
	_ = store.LogModule(ctx, c.DB, store.ModuleLog{Module: "registrar:" + r.Name(), Action: action, Request: d.Name, Error: msg})
	if errors.Is(err, registrar.ErrNotSupported) && action == RegSync {
		return nil // nothing to learn from this registrar
	}
	if err != nil {
		return fmt.Errorf("%s %s %s: %w", r.Name(), action, d.Name, err)
	}
	return c.tx(ctx, func(tx db.Tx) error {
		cur, err := store.LockDomain(ctx, tx, d.ID)
		if err != nil {
			return err
		}
		today := c.Today()
		switch action {
		case RegRegister:
			cur.Status, cur.RegisteredOn = DomainActive, today
			cur.ExpiresOn = today.AddMonths(12*int(cur.Years), 0)
			if err := c.email(ctx, tx, EmailArgs{Template: "domain_registered", ClientID: cur.ClientID, Refs: refs("domain", cur.ID)}); err != nil {
				return err
			}
		case RegTransfer:
			cur.Status = DomainPendingTransfer
		case RegRenew:
			base := cur.ExpiresOn
			if base.IsZero() || base.Before(today) {
				base = today
			}
			cur.ExpiresOn = base.AddMonths(12*int(cur.Years), 0)
			if cur.Status == "grace" || cur.Status == DomainExpired {
				cur.Status = DomainActive
			}
			if err := c.email(ctx, tx, EmailArgs{Template: "domain_renewed", ClientID: cur.ClientID, Refs: refs("domain", cur.ID)}); err != nil {
				return err
			}
		case RegSync:
			cur.SyncedAt = ptr(c.Now())
			if !info.Expires.IsZero() {
				cur.ExpiresOn = info.Expires
			}
			if len(info.Nameservers) > 0 {
				cur.Nameservers = info.Nameservers
			}
			switch info.Status {
			case DomainActive:
				if cur.Status == DomainPendingTransfer {
					cur.Status = DomainActive
					if err := c.email(ctx, tx, EmailArgs{Template: "domain_transferred", ClientID: cur.ClientID, Refs: refs("domain", cur.ID)}); err != nil {
						return err
					}
				}
			case DomainExpired, DomainTransferredAway, "cancelled":
				cur.Status = info.Status
			}
		}
		if err := store.UpdateDomain(ctx, tx, cur); err != nil {
			return err
		}
		if action == RegSync {
			return nil
		}
		return c.audit(ctx, tx, a, cur.ClientID, "Registrar %s %s succeeded for %s", r.Name(), action, cur.Name)
	})
}

// CheckDomains asks the registrar of each name's TLD whether it is free.
func (c *Core) CheckDomains(ctx context.Context, names []string) ([]registrar.Availability, error) {
	tlds, err := store.ListTLDs(ctx, c.DB)
	if err != nil {
		return nil, err
	}
	byReg := map[string][]string{}
	var out []registrar.Availability
	for _, n := range names {
		n = strings.ToLower(strings.TrimSpace(n))
		if registrar.CheckName(n) != nil {
			return nil, Userf("%q is not a valid domain name", n)
		}
		t, ok := matchTLD(tlds, n)
		if !ok {
			return nil, Userf("we do not offer %s", n)
		}
		live, err := store.DomainLive(ctx, c.DB, n)
		if err != nil {
			return nil, err
		}
		if live {
			out = append(out, registrar.Availability{Name: n})
			continue
		}
		byReg[t.Registrar] = append(byReg[t.Registrar], n)
	}
	for name, ns := range byReg {
		r, cfg, err := c.registrarFor(ctx, name)
		if err != nil {
			return nil, err
		}
		cctx, cancel := context.WithTimeout(ctx, 20*time.Second)
		res, err := r.Check(cctx, cfg, ns)
		cancel()
		if err != nil {
			return nil, Userf("availability check failed; please try again later")
		}
		out = append(out, res...)
	}
	return out, nil
}

// SetNameservers changes a domain's nameservers at the registrar.
func (c *Core) SetNameservers(ctx context.Context, a Actor, domainID int64, ns []string) error {
	clean := make([]string, 0, len(ns))
	for _, n := range ns {
		n = strings.ToLower(strings.TrimSpace(n))
		if n == "" {
			continue
		}
		if registrar.CheckName(n) != nil {
			return Userf("%q is not a valid nameserver", n)
		}
		clean = append(clean, n)
	}
	if len(clean) < 2 || len(clean) > 13 {
		return Userf("between 2 and 13 nameservers are required")
	}
	d, err := store.GetDomain(ctx, c.DB, domainID)
	if err != nil {
		return err
	}
	if d.Status != DomainActive {
		return Userf("the domain is not active")
	}
	r, cfg, err := c.registrarFor(ctx, d.Registrar)
	if err != nil {
		return err
	}
	if err := r.SetNameservers(ctx, cfg, d.Name, clean); err != nil {
		if errors.Is(err, registrar.ErrNotSupported) {
			return Userf("nameservers for this domain are changed by our staff; please open a ticket")
		}
		return fmt.Errorf("set nameservers: %w", err)
	}
	return c.tx(ctx, func(tx db.Tx) error {
		cur, err := store.LockDomain(ctx, tx, domainID)
		if err != nil {
			return err
		}
		cur.Nameservers = clean
		if err := store.UpdateDomain(ctx, tx, cur); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cur.ClientID, "Changed nameservers of %s", cur.Name)
	})
}

// DomainEPPCode fetches the transfer code of a domain.
func (c *Core) DomainEPPCode(ctx context.Context, a Actor, domainID int64) (string, error) {
	d, err := store.GetDomain(ctx, c.DB, domainID)
	if err != nil {
		return "", err
	}
	if d.Status != DomainActive {
		return "", Userf("the domain is not active")
	}
	r, cfg, err := c.registrarFor(ctx, d.Registrar)
	if err != nil {
		return "", err
	}
	code, err := r.EPPCode(ctx, cfg, d.Name)
	switch {
	case errors.Is(err, registrar.ErrSentByEmail):
		c.Audit(ctx, a, d.ClientID, "Requested EPP code for %s (sent by registrar e-mail)", d.Name)
		return "", Userf("the registrar has e-mailed the code to the registrant address")
	case errors.Is(err, registrar.ErrNotSupported):
		return "", Userf("please open a ticket to obtain the transfer code")
	case err != nil:
		return "", fmt.Errorf("epp code: %w", err)
	}
	c.Audit(ctx, a, d.ClientID, "Viewed EPP code for %s", d.Name)
	return code, nil
}

// SetDomainLock locks or unlocks a domain against transfer.
func (c *Core) SetDomainLock(ctx context.Context, a Actor, domainID int64, locked bool) error {
	d, err := store.GetDomain(ctx, c.DB, domainID)
	if err != nil {
		return err
	}
	r, cfg, err := c.registrarFor(ctx, d.Registrar)
	if err != nil {
		return err
	}
	if err := r.SetLock(ctx, cfg, d.Name, locked); err != nil {
		if errors.Is(err, registrar.ErrNotSupported) {
			return Userf("the lock of this domain is managed by our staff")
		}
		return fmt.Errorf("set lock: %w", err)
	}
	c.Audit(ctx, a, d.ClientID, "Set registrar lock of %s to %v", d.Name, locked)
	return nil
}

// DomainUpdate is a staff edit of a domain record.
type DomainUpdate struct {
	ID           int64  `json:"-"`
	Registrar    string `json:"registrar"`
	Status       string `json:"status"`
	Years        int    `json:"years"`
	ExpiresOn    string `json:"expires_on"`
	NextDue      string `json:"next_due"`
	AutoRenew    bool   `json:"auto_renew"`
	IDProtection bool   `json:"id_protection"`
	DNSMgmt      bool   `json:"dns_management"`
	Notes        string `json:"notes"`
}

// UpdateDomain applies a staff edit to a domain record.
func (c *Core) UpdateDomain(ctx context.Context, a Actor, u DomainUpdate) error {
	if u.Years < 1 || u.Years > 10 {
		return Userf("registration period must be 1-10 years")
	}
	return c.tx(ctx, func(tx db.Tx) error {
		d, err := store.LockDomain(ctx, tx, u.ID)
		if err != nil {
			return err
		}
		d.Registrar, d.Years, d.AutoRenew, d.IDProtection, d.DNSManagement, d.Notes = u.Registrar, int16(u.Years), u.AutoRenew, u.IDProtection, u.DNSMgmt, u.Notes
		if u.Status != "" {
			d.Status = u.Status
		}
		for _, f := range []struct {
			s string
			d *date.Date
		}{{u.ExpiresOn, &d.ExpiresOn}, {u.NextDue, &d.NextDue}} {
			if f.s != "" {
				v, err := parseDate(f.s)
				if err != nil {
					return err
				}
				*f.d = v
			}
		}
		if u.NextDue != "" {
			d.NextInvoice = d.NextDue
		}
		if err := store.UpdateDomain(ctx, tx, d); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, d.ClientID, "Edited domain %s", d.Name)
	})
}

// SetAutoRenew turns automatic renewal of a domain on or off. Turning it
// off takes an unpaid renewal off its invoice; turning it on again lets
// the next billing run raise a new one.
func (c *Core) SetAutoRenew(ctx context.Context, a Actor, domainID int64, on bool) error {
	return c.tx(ctx, func(tx db.Tx) error {
		d0, err := store.GetDomain(ctx, tx, domainID)
		if err != nil {
			return err
		}
		if _, err := store.LockClient(ctx, tx, d0.ClientID); err != nil {
			return err
		}
		d, err := store.LockDomain(ctx, tx, domainID)
		if err != nil {
			return err
		}
		if d.AutoRenew == on {
			return nil
		}
		d.AutoRenew = on
		if !on {
			items, err := store.UnpaidItemsFor(ctx, tx, []string{ItemDomainRenew}, d.ID)
			if err != nil {
				return err
			}
			if err := c.unbill(ctx, tx, a, items); err != nil {
				return err
			}
			for _, it := range items {
				if it.PeriodStart.Before(d.NextInvoice) {
					d.NextInvoice = it.PeriodStart
				}
			}
		}
		if err := store.UpdateDomain(ctx, tx, d); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, d.ClientID, "Set automatic renewal of %s to %v", d.Name, on)
	})
}
