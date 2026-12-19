package core

import (
	"context"
	"errors"
	"fmt"
	"strconv"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/store"
)

// Service statuses.
const (
	StatusPending    = "pending"
	StatusActive     = "active"
	StatusSuspended  = "suspended"
	StatusTerminated = "terminated"
	StatusCancelled  = "cancelled"
	StatusFraud      = "fraud"
)

// ReasonOverdue marks suspensions made by the billing run, which the
// billing run may lift again. Suspensions with any other reason are left to
// staff.
const ReasonOverdue = "Overdue on payment"

// Module actions.
const (
	ActCreate         = "create"
	ActSuspend        = "suspend"
	ActUnsuspend      = "unsuspend"
	ActTerminate      = "terminate"
	ActChangePackage  = "changepackage"
	ActChangePassword = "changepassword"
)

// account assembles everything a module needs for a service.
func (c *Core) account(ctx context.Context, q db.Q, svc store.Service, p store.Product) (provision.Account, error) {
	a := provision.Account{ServiceID: svc.ID, Domain: svc.Domain, Username: svc.Username,
		Product: plugin.Config(p.ModuleConfig), Options: map[string]string{}, Data: svc.ModuleData}
	pw, err := c.Box.Open(svc.Password)
	if err != nil {
		return a, err
	}
	a.Password = pw
	cl, err := store.GetClient(ctx, q, svc.ClientID)
	if err != nil {
		return a, err
	}
	a.Client = provision.Client{ID: cl.ID, FirstName: cl.FirstName, LastName: cl.LastName, Company: cl.Company,
		Email: cl.Email, Country: cl.Country}
	if svc.ServerID != nil {
		srv, err := store.GetServer(ctx, q, *svc.ServerID)
		if err != nil {
			return a, err
		}
		if a.Server, err = c.moduleServer(srv); err != nil {
			return a, err
		}
	}
	opts, err := store.ProductOptions(ctx, q, svc.ProductID)
	if err != nil {
		return a, err
	}
	for _, o := range opts {
		if o.ModuleKey == "" {
			continue
		}
		v, ok := svc.Config[strconv.FormatInt(o.ID, 10)]
		if !ok {
			continue
		}
		if o.Kind == "quantity" {
			a.Options[o.ModuleKey] = strconv.FormatInt(v, 10)
			continue
		}
		for _, val := range o.Values {
			if val.ID == v {
				a.Options[o.ModuleKey] = val.ModuleValue
			}
		}
	}
	return a, nil
}

func (c *Core) moduleServer(s store.Server) (provision.Server, error) {
	sec, err := c.Box.Open(s.Secret)
	return provision.Server{ID: s.ID, Hostname: s.Hostname, IP: s.IP, Port: int(s.Port), Secure: s.Secure,
		Username: s.Username, Secret: sec, Nameservers: s.Nameservers}, err
}

// RunModule performs a provisioning action now and records the outcome.
// It is what the provision job runs, and what staff run from the admin
// area to see the result directly. Status changes happen only after the
// panel confirms, so the database never claims what the panel did not do.
func (c *Core) RunModule(ctx context.Context, a Actor, serviceID int64, action, reason string) error {
	svc, err := store.GetService(ctx, c.DB, serviceID)
	if err != nil {
		return err
	}
	p, err := store.GetProduct(ctx, c.DB, svc.ProductID)
	if err != nil {
		return err
	}
	mod := c.Modules[p.Module]
	if p.Module == "" || mod == nil {
		mod = c.Modules["manual"]
	}
	if mod == nil {
		return fmt.Errorf("core: product %d uses unknown module %q", p.ID, p.Module)
	}
	if action == ActCreate && svc.ServerID == nil && p.Module != "" && p.Module != "manual" {
		srv, err := store.PickServer(ctx, c.DB, p.Module, p.ServerGroup)
		if err != nil {
			return fmt.Errorf("core: no %s server available for service %d: %w", p.Module, svc.ID, err)
		}
		svc.ServerID = &srv.ID
	}
	if action == ActCreate && len(svc.Password) == 0 {
		svc.Password = c.Box.Seal(auth.GeneratePassword())
	}
	acct, err := c.account(ctx, c.DB, svc, p)
	if err != nil {
		return err
	}
	var res provision.Result
	switch action {
	case ActCreate:
		if svc.Status != StatusPending {
			return Userf("service is %s, not pending", svc.Status)
		}
		res, err = mod.Create(ctx, acct)
	case ActSuspend:
		err = mod.Suspend(ctx, acct, reason)
	case ActUnsuspend:
		err = mod.Unsuspend(ctx, acct)
	case ActTerminate:
		err = mod.Terminate(ctx, acct)
	case ActChangePackage:
		err = mod.ChangePackage(ctx, acct)
	case ActChangePassword:
		err = mod.ChangePassword(ctx, acct)
	default:
		return fmt.Errorf("core: unknown module action %q", action)
	}
	logErr := ""
	if err != nil {
		logErr = err.Error()
	}
	_ = store.LogModule(ctx, c.DB, store.ModuleLog{Module: mod.Name(), Action: action,
		Request: fmt.Sprintf("service %d (%s)", svc.ID, svc.Domain), Error: logErr})
	if err != nil {
		if errors.Is(err, provision.ErrNotSupported) {
			return Userf("%s does not support %s", mod.Label(), action)
		}
		return fmt.Errorf("%s %s: %w", mod.Name(), action, err)
	}
	return c.tx(ctx, func(tx db.Tx) error {
		cur, err := lockService(ctx, tx, svc.ID)
		if err != nil {
			return err
		}
		switch action {
		case ActCreate:
			cur.Status, cur.ServerID, cur.Password = StatusActive, svc.ServerID, svc.Password
			if res.Username != "" {
				cur.Username = res.Username
			}
			if cur.ModuleData == nil {
				cur.ModuleData = map[string]string{}
			}
			for k, v := range res.Data {
				cur.ModuleData[k] = v
			}
			tpl := p.WelcomeEmail
			if tpl == "" {
				tpl = "service_welcome"
			}
			if err := c.email(ctx, tx, EmailArgs{Template: tpl, ClientID: cur.ClientID, Refs: refs("service", cur.ID)}); err != nil {
				return err
			}
		case ActSuspend:
			cur.Status, cur.SuspendReason = StatusSuspended, reason
			if err := c.email(ctx, tx, EmailArgs{Template: "service_suspended", ClientID: cur.ClientID, Refs: refs("service", cur.ID)}); err != nil {
				return err
			}
		case ActUnsuspend:
			cur.Status, cur.SuspendReason = StatusActive, ""
			if err := c.email(ctx, tx, EmailArgs{Template: "service_unsuspended", ClientID: cur.ClientID, Refs: refs("service", cur.ID)}); err != nil {
				return err
			}
		case ActTerminate:
			cur.Status, cur.TerminatedOn = StatusTerminated, c.Today()
			if err := c.deactivateAddons(ctx, tx, cur.ID, StatusTerminated); err != nil {
				return err
			}
			if err := c.lapseUpgrades(ctx, tx, a, cur.ID); err != nil {
				return err
			}
		}
		if err := store.UpdateService(ctx, tx, cur); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, cur.ClientID, "Module %s %s succeeded for service %d", mod.Name(), action, cur.ID)
	})
}

func (c *Core) deactivateAddons(ctx context.Context, tx db.Tx, serviceID int64, status string) error {
	_, err := tx.Exec(ctx, `UPDATE service_addons SET status=$2 WHERE service_id=$1 AND status IN ('pending','active','suspended')`, serviceID, status)
	return err
}

// QueueModule schedules a module action in the background.
func (c *Core) QueueModule(ctx context.Context, a Actor, serviceID int64, action, reason string) error {
	return c.tx(ctx, func(tx db.Tx) error {
		svc, err := store.GetService(ctx, tx, serviceID)
		if err != nil {
			return err
		}
		if err := c.enqueueProvision(ctx, tx, serviceID, action, reason); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, svc.ClientID, "Queued %s for service %d", action, serviceID)
	})
}

// ServiceUpdate is what staff may change on a service directly.
type ServiceUpdate struct {
	ID              int64         `json:"-"`
	ProductID       int64         `json:"product_id"`
	ServerID        *int64        `json:"server_id"`
	Domain          string        `json:"domain"`
	Username        string        `json:"username"`
	Password        string        `json:"password"` // empty keeps the current one
	DedicatedIP     string        `json:"dedicated_ip"`
	Status          string        `json:"status"`
	Cycle           billing.Cycle `json:"cycle"`
	RecurringAmount money.Amount  `json:"recurring_amount"`
	NextDue         string        `json:"next_due"` // YYYY-MM-DD; empty keeps
	OverdueExempt   bool          `json:"overdue_exempt"`
	Notes           string        `json:"notes"`
}

// UpdateService applies a staff edit. It changes records only; it does
// not talk to the panel (use module actions for that).
func (c *Core) UpdateService(ctx context.Context, a Actor, u ServiceUpdate) error {
	if !u.Cycle.Valid() {
		return Userf("invalid billing cycle")
	}
	if u.RecurringAmount < 0 {
		return Userf("recurring amount cannot be negative")
	}
	return c.tx(ctx, func(tx db.Tx) error {
		s, err := store.LockService(ctx, tx, u.ID)
		if err != nil {
			return err
		}
		s.ProductID, s.ServerID, s.Domain, s.Username = u.ProductID, u.ServerID, cleanLine(u.Domain), cleanLine(u.Username)
		s.DedicatedIP, s.Cycle, s.RecurringAmount, s.OverdueExempt, s.Notes = cleanLine(u.DedicatedIP), u.Cycle, u.RecurringAmount, u.OverdueExempt, u.Notes
		if u.Status != "" {
			s.Status = u.Status
		}
		if u.Password != "" {
			s.Password = c.Box.Seal(u.Password)
		}
		if u.NextDue != "" {
			d, err := parseDate(u.NextDue)
			if err != nil {
				return err
			}
			s.NextDue, s.NextInvoice = d, d
			s.AnchorDay = int16(d.Day)
		}
		if err := store.UpdateService(ctx, tx, s); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, s.ClientID, "Edited service %d", s.ID)
	})
}

// ChangeServicePassword sets a new password on the panel and stores it.
func (c *Core) ChangeServicePassword(ctx context.Context, a Actor, serviceID int64, pw string) error {
	if err := auth.CheckNewPassword(pw); err != nil {
		return Userf("%v", err)
	}
	var old []byte
	err := c.tx(ctx, func(tx db.Tx) error {
		s, err := store.LockService(ctx, tx, serviceID)
		if err != nil {
			return err
		}
		if s.Status != StatusActive {
			return Userf("the service is not active")
		}
		old, s.Password = s.Password, c.Box.Seal(pw)
		return store.UpdateService(ctx, tx, s)
	})
	if err != nil {
		return err
	}
	if err := c.RunModule(ctx, a, serviceID, ActChangePassword, ""); err != nil {
		// The panel refused: restore the old password so records stay true.
		_, rerr := c.DB.Exec(ctx, `UPDATE services SET password=$2 WHERE id=$1`, serviceID, old)
		return errors.Join(err, rerr)
	}
	return nil
}

// CancelRequestInput is a client's cancellation request.
type CancelRequestInput struct {
	ServiceID int64
	Immediate bool
	Reason    string
}

// RequestCancellation records a cancellation request. Immediate requests
// terminate the service now; others take effect at the end of the paid
// period. Whatever is still unpaid for the service leaves its invoices.
func (c *Core) RequestCancellation(ctx context.Context, a Actor, in CancelRequestInput) error {
	kind := "end_of_period"
	if in.Immediate {
		kind = "immediate"
	}
	return c.tx(ctx, func(tx db.Tx) error {
		s, err := lockService(ctx, tx, in.ServiceID)
		if err != nil {
			return err
		}
		if s.Status != StatusActive && s.Status != StatusSuspended {
			return Userf("only active or suspended services can be cancelled")
		}
		if _, err := store.OpenCancelRequest(ctx, tx, s.ID); err == nil {
			return Userf("a cancellation request is already pending")
		} else if !errors.Is(err, store.ErrNotFound) {
			return err
		}
		if _, err := store.CreateCancelRequest(ctx, tx, store.CancelRequest{ServiceID: s.ID, Kind: kind, Reason: cleanLine(in.Reason)}); err != nil {
			return err
		}
		lines, err := store.UnpaidForService(ctx, tx, s.ID)
		if err != nil {
			return err
		}
		if err := c.unbill(ctx, tx, a, lines); err != nil {
			return err
		}
		// Should staff dismiss the request, billing resumes where it stopped.
		for _, it := range lines {
			if it.PeriodStart.IsZero() {
				continue
			}
			switch it.Kind {
			case ItemService:
				err = store.BillServiceFrom(ctx, tx, *it.RelID, it.PeriodStart)
			case ItemAddon:
				err = store.BillAddonFrom(ctx, tx, *it.RelID, it.PeriodStart)
			}
			if err != nil {
				return err
			}
		}
		if in.Immediate {
			if err := c.enqueueProvision(ctx, tx, s.ID, ActTerminate, ""); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, s.ClientID, "Requested %s cancellation of service %d", kind, s.ID)
	})
}

// lockService locks a service after its client, in the order every path
// that touches money follows.
func lockService(ctx context.Context, tx db.Tx, id int64) (store.Service, error) {
	s, err := store.GetService(ctx, tx, id)
	if err != nil {
		return s, err
	}
	if _, err := store.LockClient(ctx, tx, s.ClientID); err != nil {
		return s, err
	}
	return store.LockService(ctx, tx, id)
}

func contains[T comparable](s []T, v T) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}

// moduleFor loads a service with its module and the module's view of it.
func (c *Core) moduleFor(ctx context.Context, serviceID int64) (store.Service, provision.Module, provision.Account, error) {
	var acct provision.Account
	svc, err := store.GetService(ctx, c.DB, serviceID)
	if err != nil {
		return svc, nil, acct, err
	}
	p, err := store.GetProduct(ctx, c.DB, svc.ProductID)
	if err != nil {
		return svc, nil, acct, err
	}
	mod := c.Modules[p.Module]
	if mod == nil {
		return svc, nil, acct, nil
	}
	acct, err = c.account(ctx, c.DB, svc, p)
	return svc, mod, acct, err
}

// PanelFeatures says which live panel functions a service offers.
type PanelFeatures struct{ Login, Usage, Password bool }

// Panel reports the panel functions available for a service of product p.
func (c *Core) Panel(s store.Service, p store.Product) PanelFeatures {
	mod := c.Modules[p.Module]
	if mod == nil || s.Status != StatusActive || s.ServerID == nil {
		return PanelFeatures{}
	}
	_, login := mod.(provision.SingleSignOn)
	_, usage := mod.(provision.UsageReporter)
	return PanelFeatures{Login: login, Usage: usage, Password: s.Username != ""}
}

// ServiceLoginURL mints a one-time URL that signs the client in to their
// control panel.
func (c *Core) ServiceLoginURL(ctx context.Context, a Actor, serviceID int64) (string, error) {
	svc, mod, acct, err := c.moduleFor(ctx, serviceID)
	if err != nil {
		return "", err
	}
	sso, ok := mod.(provision.SingleSignOn)
	if !ok || svc.Status != StatusActive {
		return "", Userf("direct login is not available for this service")
	}
	u, err := sso.LoginURL(ctx, acct)
	if err != nil {
		return "", fmt.Errorf("%s login: %w", mod.Name(), err)
	}
	c.Audit(ctx, a, svc.ClientID, "Signed in to the control panel of service %d", svc.ID)
	return u, nil
}

// ServiceUsage asks the control panel for a service's resource usage.
func (c *Core) ServiceUsage(ctx context.Context, serviceID int64) (provision.Usage, error) {
	_, mod, acct, err := c.moduleFor(ctx, serviceID)
	if err != nil {
		return provision.Usage{}, err
	}
	ur, ok := mod.(provision.UsageReporter)
	if !ok {
		return provision.Usage{}, provision.ErrNotSupported
	}
	return ur.Usage(ctx, acct)
}

// TestServer checks that a server's panel is reachable with its stored
// credentials.
func (c *Core) TestServer(ctx context.Context, id int64) error {
	s, err := store.GetServer(ctx, c.DB, id)
	if err != nil {
		return err
	}
	mod := c.Modules[s.Module]
	if mod == nil {
		return Userf("unknown module %q", s.Module)
	}
	ms, err := c.moduleServer(s)
	if err != nil {
		return err
	}
	if err := mod.Test(ctx, ms); err != nil {
		return Userf("%v", err) // staff need the panel's own words
	}
	return nil
}

// ServicePassword opens the stored password of a service.
func (c *Core) ServicePassword(s store.Service) (string, error) { return c.Box.Open(s.Password) }

// SaveServer stores a server; an empty secret keeps the current one.
func (c *Core) SaveServer(ctx context.Context, a Actor, s store.Server, secret string) (store.Server, error) {
	if s.Name == "" || s.Hostname == "" || c.Modules[s.Module] == nil {
		return s, Userf("a server needs a name, a host name and a module")
	}
	s.Secret = nil
	if secret != "" {
		s.Secret = c.Box.Seal(secret)
	}
	s, err := store.SaveServer(ctx, c.DB, s)
	if err == nil {
		c.Audit(ctx, a, 0, "Saved server %s", s.Name)
	}
	return s, err
}

// DescribeOptions renders a service's configurable options for people.
func (c *Core) DescribeOptions(ctx context.Context, s store.Service) ([]string, error) {
	opts, err := store.ProductOptions(ctx, c.DB, s.ProductID)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, o := range opts {
		v, ok := s.Config[strconv.FormatInt(o.ID, 10)]
		if !ok {
			continue
		}
		switch o.Kind {
		case "quantity":
			out = append(out, fmt.Sprintf("%s: %d", o.Name, v))
		case "toggle":
			out = append(out, o.Name)
		default:
			for _, val := range o.Values {
				if val.ID == v {
					out = append(out, o.Name+": "+val.Name)
				}
			}
		}
	}
	return out, nil
}
