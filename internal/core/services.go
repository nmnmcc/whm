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
		cur, err := store.LockService(ctx, tx, svc.ID)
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
	ID              int64
	ProductID       int64
	ServerID        *int64
	Domain          string
	Username        string
	Password        string // empty keeps the current one
	DedicatedIP     string
	Status          string
	Cycle           billing.Cycle
	RecurringAmount money.Amount
	NextDue         string // YYYY-MM-DD; empty keeps
	OverdueExempt   bool
	Notes           string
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
// period. Unpaid invoices for the service's renewals are cancelled.
func (c *Core) RequestCancellation(ctx context.Context, a Actor, in CancelRequestInput) error {
	kind := "end_of_period"
	if in.Immediate {
		kind = "immediate"
	}
	return c.tx(ctx, func(tx db.Tx) error {
		s, err := store.LockService(ctx, tx, in.ServiceID)
		if err != nil {
			return err
		}
		if s.Status != StatusActive && s.Status != StatusSuspended {
			return Userf("only active or suspended services can be cancelled")
		}
		if _, err := store.OpenCancelRequest(ctx, tx, s.ID); err == nil {
			return Userf("a cancellation request is already pending")
		}
		if _, err := store.CreateCancelRequest(ctx, tx, store.CancelRequest{ServiceID: s.ID, Kind: kind, Reason: cleanLine(in.Reason)}); err != nil {
			return err
		}
		if err := c.cancelRenewalInvoices(ctx, tx, a, s.ID); err != nil {
			return err
		}
		if in.Immediate {
			if err := c.enqueueProvision(ctx, tx, s.ID, ActTerminate, ""); err != nil {
				return err
			}
		}
		return c.audit(ctx, tx, a, s.ClientID, "Requested %s cancellation of service %d", kind, s.ID)
	})
}

// cancelRenewalInvoices cancels unpaid invoices that bill only this
// service (and its setup/addons/upgrades) and nothing else.
func (c *Core) cancelRenewalInvoices(ctx context.Context, tx db.Tx, a Actor, serviceID int64) error {
	items, err := store.UnpaidItemsFor(ctx, tx, []string{ItemService}, serviceID)
	if err != nil {
		return err
	}
	seen := map[int64]bool{}
	for _, it := range items {
		if seen[it.InvoiceID] {
			continue
		}
		seen[it.InvoiceID] = true
		var others int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM invoice_items WHERE invoice_id=$1
			AND NOT (kind IN ('service','setup','promo') AND (rel_id=$2 OR rel_id IS NULL))`, it.InvoiceID, serviceID).Scan(&others); err != nil {
			return err
		}
		if others > 0 {
			continue
		}
		inv, err := store.LockInvoice(ctx, tx, it.InvoiceID)
		if err != nil {
			return err
		}
		if err := c.cancelInvoice(ctx, tx, a, inv); err != nil {
			return err
		}
	}
	return nil
}

// UpgradeQuote is the price of changing a service's plan.
type UpgradeQuote struct {
	Service      store.Service
	NewProduct   store.Product
	NewCycle     billing.Cycle
	NewRecurring money.Amount
	billing.Upgrade
}

// QuoteUpgrade prices moving a service to another product or cycle for the
// rest of the paid period.
func (c *Core) QuoteUpgrade(ctx context.Context, serviceID, productID int64, cycle billing.Cycle) (UpgradeQuote, error) {
	var q UpgradeQuote
	svc, err := store.GetService(ctx, c.DB, serviceID)
	if err != nil {
		return q, err
	}
	cur, err := store.GetProduct(ctx, c.DB, svc.ProductID)
	if err != nil {
		return q, err
	}
	if svc.Status != StatusActive {
		return q, Userf("only active services can be upgraded")
	}
	if productID != svc.ProductID && !contains(cur.Upgrades, productID) {
		return q, Userf("this product cannot be changed to the one requested")
	}
	np, err := store.GetProduct(ctx, c.DB, productID)
	if err != nil {
		return q, err
	}
	if cycle == "" {
		cycle = svc.Cycle
	}
	if cycle != svc.Cycle {
		return q, Userf("changing the billing cycle is done at renewal")
	}
	price, err := store.GetProductPrice(ctx, c.DB, productID, svc.Currency, cycle)
	if err != nil {
		return q, Userf("the new product has no %s price in %s", cycle.Label(), svc.Currency)
	}
	opts, err := c.priceOptions(ctx, c.DB, productID, svc.Currency, cycle, svc.Config)
	if err != nil {
		return q, err
	}
	q.Service, q.NewProduct, q.NewCycle = svc, np, cycle
	q.NewRecurring = price.Price + opts.recurring
	if !svc.Cycle.Recurring() || svc.NextDue.IsZero() {
		q.Upgrade = billing.Upgrade{Charge: q.NewRecurring - svc.RecurringAmount, Due: q.NewRecurring - svc.RecurringAmount}
		return q, nil
	}
	start := svc.NextDue.AddMonths(-svc.Cycle.Months(), int(svc.AnchorDay))
	q.Upgrade = billing.QuoteUpgrade(svc.RecurringAmount, q.NewRecurring, billing.Period{Start: start, End: svc.NextDue}, c.Today())
	return q, nil
}

// Upgrade orders a plan change. A positive difference is invoiced and
// applied on payment; otherwise it is applied at once, crediting the
// difference if the operator allows it.
func (c *Core) Upgrade(ctx context.Context, a Actor, serviceID, productID int64) (*store.Invoice, error) {
	q, err := c.QuoteUpgrade(ctx, serviceID, productID, "")
	if err != nil {
		return nil, err
	}
	var out *store.Invoice
	err = c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, q.Service.ClientID)
		if err != nil {
			return err
		}
		up, err := store.CreateUpgrade(ctx, tx, store.Upgrade{ServiceID: serviceID, NewProductID: productID,
			NewCycle: q.NewCycle, NewConfig: q.Service.Config, NewRecurring: q.NewRecurring, Amount: q.Due})
		if err != nil {
			return err
		}
		if q.Due <= 0 {
			if err := c.applyUpgrade(ctx, tx, a, up.ID); err != nil {
				return err
			}
			if q.Due < 0 && c.Settings().CreditOnDowngrade {
				return store.AddCredit(ctx, tx, cl.ID, -q.Due, fmt.Sprintf("Downgrade of service %d", serviceID), nil, nil)
			}
			return nil
		}
		inv, err := c.newInvoice(ctx, tx, a, cl, []store.InvoiceItem{{Kind: ItemUpgrade, RelID: &up.ID,
			Description: fmt.Sprintf("Upgrade: %s → %s (%s)", productName(ctx, tx, q.Service.ProductID), q.NewProduct.Name, q.Service.Domain),
			Amount:      q.Due, Taxable: q.NewProduct.Taxable}}, c.Today(), "", InvoiceUnpaid, true)
		out = &inv
		return err
	})
	return out, err
}

func productName(ctx context.Context, q db.Q, id int64) string {
	p, err := store.GetProduct(ctx, q, id)
	if err != nil {
		return fmt.Sprintf("product %d", id)
	}
	return p.Name
}

// applyUpgrade switches the service to its new plan, once.
func (c *Core) applyUpgrade(ctx context.Context, tx db.Tx, a Actor, upgradeID int64) error {
	up, err := store.ClaimUpgrade(ctx, tx, upgradeID)
	if errors.Is(err, store.ErrNotFound) {
		return nil // already applied
	}
	if err != nil {
		return err
	}
	svc, err := store.LockService(ctx, tx, up.ServiceID)
	if err != nil {
		return err
	}
	svc.ProductID, svc.Cycle, svc.Config, svc.RecurringAmount = up.NewProductID, up.NewCycle, up.NewConfig, up.NewRecurring
	if err := store.UpdateService(ctx, tx, svc); err != nil {
		return err
	}
	if err := c.enqueueProvision(ctx, tx, svc.ID, ActChangePackage, ""); err != nil {
		return err
	}
	return c.audit(ctx, tx, a, svc.ClientID, "Applied upgrade %d to service %d", up.ID, svc.ID)
}

func contains[T comparable](s []T, v T) bool {
	for _, x := range s {
		if x == v {
			return true
		}
	}
	return false
}
