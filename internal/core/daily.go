package core

import (
	"context"
	"errors"
	"fmt"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// Daily runs the billing cycle. Every step is idempotent and safe to run
// more than once a day: state, not the calendar, decides what is done.
// Steps run independently; one failing does not stop the others.
func (c *Core) Daily(ctx context.Context) error {
	steps := []struct {
		name string
		fn   func(context.Context) error
	}{
		{"generate invoices", c.GenerateInvoices},
		{"auto-charge", c.queueCharges},
		{"reminders", c.sendReminders},
		{"late fees", c.addLateFees},
		{"cancellations", c.processCancellations},
		{"suspensions", c.suspendOverdue},
		{"terminations", c.terminateOverdue},
		{"unpaid orders", c.cancelUnpaidOrders},
		{"domains", c.domainHousekeeping},
		{"affiliates", func(ctx context.Context) error { return store.MatureCommissions(ctx, c.DB, c.Today()) }},
		{"tickets", c.closeStaleTickets},
		{"tokens", func(ctx context.Context) error { return store.PurgeExpired(ctx, c.DB) }},
	}
	var errs []error
	for _, s := range steps {
		if err := s.fn(ctx); err != nil {
			c.Log.Error("daily step failed", "step", s.name, "err", err)
			errs = append(errs, fmt.Errorf("%s: %w", s.name, err))
		}
	}
	c.Audit(ctx, System, 0, "Daily billing run finished (%d failed steps)", len(errs))
	return errors.Join(errs...)
}

// GenerateInvoices raises renewal invoices for everything due within the
// configured lead time: one invoice per client, one transaction per client.
func (c *Core) GenerateInvoices(ctx context.Context) error {
	until := c.Today().AddDays(c.Settings().InvoiceDaysBefore)
	ids, err := store.ClientsWithDueItems(ctx, c.DB, until)
	if err != nil {
		return err
	}
	var errs []error
	for _, id := range ids {
		if err := c.invoiceClient(ctx, id, until); err != nil {
			errs = append(errs, fmt.Errorf("client %d: %w", id, err))
		}
	}
	return errors.Join(errs...)
}

func (c *Core) invoiceClient(ctx context.Context, clientID int64, until date.Date) error {
	return c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, clientID)
		if err != nil {
			return err
		}
		if cl.Status == "closed" {
			return nil
		}
		var items []store.InvoiceItem
		due := date.Date{}
		earliest := func(d date.Date) {
			if due.IsZero() || d.Before(due) {
				due = d
			}
		}
		svcs, err := store.ServicesToInvoice(ctx, tx, clientID, until)
		if err != nil {
			return err
		}
		for _, s := range svcs {
			p, err := store.GetProduct(ctx, tx, s.ProductID)
			if err != nil {
				return err
			}
			// Raise every period that has come due (normally one; more after
			// a long outage of the billing run).
			for !s.NextInvoice.After(until) {
				per := billing.Period{Start: s.NextInvoice, End: s.Cycle.Next(s.NextInvoice, int(s.AnchorDay))}
				amount := s.RecurringAmount
				if s.PromoID != nil {
					amount = c.renewalPrice(ctx, tx, s)
				}
				desc := p.Name
				if s.Domain != "" {
					desc += " - " + s.Domain
				}
				items = append(items, store.InvoiceItem{Kind: ItemService, RelID: &s.ID,
					Description: fmt.Sprintf("%s (%s)", desc, per), Amount: amount, Taxable: p.Taxable,
					PeriodStart: per.Start, PeriodEnd: per.End})
				earliest(per.Start)
				s.NextInvoice = per.End
			}
			if err := store.UpdateService(ctx, tx, s); err != nil {
				return err
			}
		}
		addons, err := store.AddonsToInvoice(ctx, tx, clientID, until)
		if err != nil {
			return err
		}
		for _, a := range addons {
			for !a.NextInvoice.After(until) {
				per := billing.Period{Start: a.NextInvoice, End: a.Cycle.Next(a.NextInvoice, int(a.AnchorDay))}
				items = append(items, store.InvoiceItem{Kind: ItemAddon, RelID: &a.ID,
					Description: fmt.Sprintf("Addon: %s (%s)", a.Name, per), Amount: a.RecurringAmount,
					Taxable: a.Taxable, PeriodStart: per.Start, PeriodEnd: per.End})
				earliest(per.Start)
				a.NextInvoice = per.End
			}
			if err := store.UpdateServiceAddon(ctx, tx, a); err != nil {
				return err
			}
		}
		domains, err := store.DomainsToInvoice(ctx, tx, clientID, until)
		if err != nil {
			return err
		}
		for _, d := range domains {
			end := d.NextInvoice.AddMonths(12*int(d.Years), 0)
			items = append(items, store.InvoiceItem{Kind: ItemDomainRenew, RelID: &d.ID,
				Description: fmt.Sprintf("Domain renewal: %s (%d year(s))", d.Name, d.Years), Amount: d.RecurringAmount,
				Taxable: c.Settings().TaxDomains, PeriodStart: d.NextInvoice, PeriodEnd: end})
			earliest(d.NextInvoice)
			d.NextInvoice = end
			if err := store.UpdateDomain(ctx, tx, d); err != nil {
				return err
			}
		}
		if len(items) == 0 {
			return nil
		}
		_, err = c.newInvoice(ctx, tx, System, cl, items, due, "", InvoiceUnpaid, true)
		return err
	})
}

// renewalPrice is the price of the next renewal of a service bought with a
// promotion: discounted while the promotion's recurring limit lasts, the
// full price afterwards.
func (c *Core) renewalPrice(ctx context.Context, q db.Q, s store.Service) money.Amount {
	promo, err := store.GetPromotion(ctx, q, *s.PromoID)
	if err != nil {
		return s.RecurringAmount
	}
	if promo.Promo().AppliesToRenewal(int(s.PromoRenewals) + 1) {
		return s.RecurringAmount
	}
	full, err := store.GetProductPrice(ctx, q, s.ProductID, s.Currency, s.Cycle)
	if err != nil {
		return s.RecurringAmount
	}
	opts, err := c.priceOptions(ctx, q, s.ProductID, s.Currency, s.Cycle, s.Config)
	if err != nil {
		return s.RecurringAmount
	}
	return full.Price + opts.recurring
}

// queueCharges schedules automatic captures of invoices due soon.
func (c *Core) queueCharges(ctx context.Context) error {
	invs, err := store.UnpaidInvoices(ctx, c.DB, c.Today().AddDays(c.Settings().AutoChargeDaysBefore))
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, inv := range invs {
			var has bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM pay_methods WHERE client_id=$1)`, inv.ClientID).Scan(&has); err != nil {
				return err
			}
			if has {
				if err := c.enqueue(ctx, tx, ChargeArgs{InvoiceID: inv.ID}, unique); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

// sendReminders sends the pre-due reminder and the overdue notices. The
// invoice's reminders_sent counter makes each notice go out once.
func (c *Core) sendReminders(ctx context.Context) error {
	s := c.Settings()
	today := c.Today()
	invs, err := store.UnpaidInvoices(ctx, c.DB, today.AddDays(s.ReminderDaysBefore))
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, inv := range invs {
			late := inv.DueOn.DaysUntil(today) // days past due; negative before
			// Notices: 0 = pre-due reminder, 1..n = overdue notices.
			want := 0
			if s.ReminderDaysBefore > 0 && late >= -s.ReminderDaysBefore && late < 0 {
				want = 1
			}
			for i, d := range s.OverdueNoticeDays {
				if late >= d {
					want = i + 2
				}
			}
			if want <= int(inv.RemindersSent) {
				continue
			}
			tpl := "invoice_overdue"
			if want == 1 {
				tpl = "invoice_reminder"
			}
			inv.RemindersSent = int16(want)
			if _, err := tx.Exec(ctx, `UPDATE invoices SET reminders_sent=$2 WHERE id=$1`, inv.ID, inv.RemindersSent); err != nil {
				return err
			}
			if err := c.email(ctx, tx, EmailArgs{Template: tpl, ClientID: inv.ClientID, Refs: refs("invoice", inv.ID)}); err != nil {
				return err
			}
		}
		return nil
	})
}

func (c *Core) addLateFees(ctx context.Context) error {
	s := c.Settings()
	if s.LateFeeDays == 0 || s.LateFee == 0 {
		return nil
	}
	invs, err := store.UnpaidInvoices(ctx, c.DB, c.Today().AddDays(-s.LateFeeDays))
	if err != nil {
		return err
	}
	for _, inv := range invs {
		if inv.LateFeeAdded {
			continue
		}
		err := c.tx(ctx, func(tx db.Tx) error {
			cl, err := store.LockClient(ctx, tx, inv.ClientID)
			if err != nil {
				return err
			}
			cur, err := store.LockInvoice(ctx, tx, inv.ID)
			if err != nil || cur.Status != InvoiceUnpaid || cur.LateFeeAdded {
				return err
			}
			if cl.LateFeeExempt {
				cur.LateFeeAdded = true
				return store.UpdateInvoice(ctx, tx, cur)
			}
			return c.addLateFee(ctx, tx, cur)
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func (c *Core) suspendOverdue(ctx context.Context) error {
	s := c.Settings()
	if !s.AutoSuspend {
		return nil
	}
	svcs, err := store.OverdueServices(ctx, c.DB, StatusActive, c.Today().AddDays(-s.SuspendDays))
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, sv := range svcs {
			if err := c.enqueueProvision(ctx, tx, sv.ID, ActSuspend, ReasonOverdue); err != nil {
				return err
			}
		}
		return nil
	})
}

func (c *Core) terminateOverdue(ctx context.Context) error {
	s := c.Settings()
	if !s.AutoTerminate {
		return nil
	}
	svcs, err := store.OverdueServices(ctx, c.DB, StatusSuspended, c.Today().AddDays(-s.TerminateDays))
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, sv := range svcs {
			if sv.SuspendReason != ReasonOverdue {
				continue // suspended by staff for another reason: staff decide
			}
			if err := c.enqueueProvision(ctx, tx, sv.ID, ActTerminate, ""); err != nil {
				return err
			}
		}
		return nil
	})
}

func (c *Core) processCancellations(ctx context.Context) error {
	reqs, err := store.DueCancelRequests(ctx, c.DB, c.Today())
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, r := range reqs {
			svc, err := store.GetService(ctx, tx, r.ServiceID)
			if err != nil {
				return err
			}
			switch svc.Status {
			case StatusTerminated, StatusCancelled:
				if err := store.CloseCancelRequest(ctx, tx, r.ID); err != nil {
					return err
				}
				if svc.Status == StatusTerminated {
					if _, err := tx.Exec(ctx, `UPDATE services SET status='cancelled' WHERE id=$1`, svc.ID); err != nil {
						return err
					}
				}
			default:
				if err := c.enqueueProvision(ctx, tx, svc.ID, ActTerminate, ""); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func (c *Core) cancelUnpaidOrders(ctx context.Context) error {
	days := c.Settings().CancelUnpaidOrderDays
	if days == 0 {
		return nil
	}
	rows, err := c.DB.Query(ctx, `SELECT o.id FROM orders o JOIN invoices i ON i.id=o.invoice_id
		WHERE o.status='pending' AND i.status='unpaid' AND i.due_on < $1`, c.Today().AddDays(-days))
	if err != nil {
		return err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	var errs []error
	for _, id := range ids {
		errs = append(errs, c.CancelOrder(ctx, System, id, false))
	}
	return errors.Join(errs...)
}

func (c *Core) domainHousekeeping(ctx context.Context) error {
	today := c.Today()
	// Domains past expiry and not renewed lapse.
	if _, err := c.DB.Exec(ctx, `UPDATE domains SET status='expired' WHERE status IN ('active','grace')
		AND expires_on IS NOT NULL AND expires_on < $1 AND next_due <= expires_on`, today); err != nil {
		return err
	}
	ds, err := store.DomainsToSync(ctx, c.DB, c.Settings().DomainSyncHours, 500)
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		for _, d := range ds {
			if err := c.enqueueDomain(ctx, tx, d.ID, RegSync); err != nil {
				return err
			}
		}
		return nil
	})
}

func (c *Core) closeStaleTickets(ctx context.Context) error {
	h := c.Settings().TicketAutoCloseHours
	if h == 0 {
		return nil
	}
	_, err := c.DB.Exec(ctx, `UPDATE tickets SET status='closed' WHERE status='answered'
		AND last_reply_at < now() - make_interval(hours => $1)`, h)
	return err
}
