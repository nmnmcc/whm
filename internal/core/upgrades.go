package core

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/store"
)

// An upgrade is priced for the time its service is paid for. Two rules keep
// that price true until it is paid: nothing can be upgraded while a renewal
// is unpaid, and raising a renewal withdraws an unpaid upgrade.

// UpgradeInput asks to change a service's plan, billing cycle or options.
type UpgradeInput struct {
	ServiceID int64            `json:"-"`
	ProductID int64            `json:"product_id"` // 0 keeps the plan
	Cycle     billing.Cycle    `json:"cycle"`      // empty keeps the cycle
	Options   map[string]int64 `json:"options"`    // nil keeps the options
}

// UpgradeQuote is the price of a change.
type UpgradeQuote struct {
	Service   store.Service    `json:"-"`
	Product   store.Product    `json:"product"`
	Cycle     billing.Cycle    `json:"cycle"`
	Options   map[string]int64 `json:"options"`
	Recurring money.Amount     `json:"recurring"` // price of every later period
	Period    billing.Period   `json:"-"`         // what Charge pays for; empty for plans not billed regularly
	Credit    money.Amount     `json:"credit"`    // unused value of the old plan
	Charge    money.Amount     `json:"charge"`    // price of the new one for Period
	Due       money.Amount     `json:"due"`       // to pay now, or if negative, what the client gets as credit
}

// upgradable says why a service cannot be changed at the moment.
func upgradable(ctx context.Context, q db.Q, svc store.Service) error {
	if svc.Status != StatusActive {
		return Userf("only active services can be changed")
	}
	if _, err := store.OpenCancelRequest(ctx, q, svc.ID); err == nil {
		return Userf("the cancellation of this service has been requested")
	} else if !errors.Is(err, store.ErrNotFound) {
		return err
	}
	unpaid, err := store.UnpaidItemsFor(ctx, q, []string{ItemService}, svc.ID)
	if err == nil && len(unpaid) > 0 {
		return Userf("please pay the open invoice for this service first")
	}
	return err
}

func (c *Core) quoteUpgrade(ctx context.Context, q db.Q, svc store.Service, in UpgradeInput) (UpgradeQuote, error) {
	out := UpgradeQuote{Service: svc}
	old, err := store.GetProduct(ctx, q, svc.ProductID)
	if err != nil {
		return out, err
	}
	out.Product = old
	if in.ProductID != 0 && in.ProductID != svc.ProductID {
		if !contains(old.Upgrades, in.ProductID) {
			return out, Userf("this product cannot be changed to the one requested")
		}
		if out.Product, err = store.GetProduct(ctx, q, in.ProductID); err != nil {
			return out, err
		}
		if out.Product.Retired {
			return out, Userf("%s is not available any more", out.Product.Name)
		}
	}
	switch out.Product.PayType {
	case "free":
		out.Cycle = billing.Free
	case "onetime":
		out.Cycle = billing.OneTime
	default:
		if out.Cycle = in.Cycle; out.Cycle == "" {
			out.Cycle = svc.Cycle
		}
	}
	if in.Options == nil {
		in.Options = svc.Config
	}
	cl, err := store.GetClient(ctx, q, svc.ClientID)
	if err != nil {
		return out, err
	}
	price, err := c.listPrice(ctx, q, cl, out.Product, svc.Currency, out.Cycle, in.Options, svc.Config)
	if err != nil {
		return out, err
	}
	out.Options, out.Recurring = price.config, price.recurring
	if svc.PromoID != nil {
		p, err := store.GetPromotion(ctx, q, *svc.PromoID)
		if err != nil {
			return out, err
		}
		if promo := p.Promo(); promo.Covers(out.Product.ID, out.Cycle) && promo.AppliesToRenewal(int(svc.PromoRenewals)+1) {
			off, _ := promo.Discount(out.Recurring, 0)
			out.Recurring -= off
		}
	}
	if out.Product.ID == svc.ProductID && out.Cycle == svc.Cycle && maps.Equal(out.Options, svc.Config) {
		return out, Userf("the service is set up like this already")
	}

	today := c.Today()
	remaining := func(price money.Amount) money.Amount {
		return billing.Remaining(price, svc.Cycle, svc.NextDue, int(svc.AnchorDay), today)
	}
	switch {
	case out.Cycle == billing.OneTime && svc.Cycle == billing.OneTime:
		out.Credit, out.Charge = svc.RecurringAmount, out.Recurring
	case out.Cycle == billing.OneTime || svc.Cycle == billing.OneTime:
		return out, Userf("a plan that is paid once cannot be exchanged for one that is billed regularly, or the other way round")
	case out.Cycle == svc.Cycle:
		out.Credit, out.Charge = remaining(svc.RecurringAmount), remaining(out.Recurring)
		out.Period = billing.Period{Start: today, End: svc.NextDue}
	default: // a new period starts today
		out.Credit, out.Charge = remaining(svc.RecurringAmount), out.Recurring
		if out.Cycle.Recurring() {
			out.Period = billing.Period{Start: today, End: out.Cycle.Next(today, today.Day)}
		}
	}
	if out.Due = out.Charge - out.Credit; out.Due >= 0 {
		return out, nil
	}
	if !c.Settings().CreditOnDowngrade {
		if out.Cycle != svc.Cycle {
			return out, Userf("you have already paid for more than this plan costs; please change when the current period ends")
		}
		out.Due = 0
		return out, nil
	}
	// No more is returned than was paid: a promotion may have been used.
	paid, err := paidAhead(ctx, q, svc.ID, today)
	out.Due = -money.Max(0, money.Min(-out.Due, paid-out.Charge))
	return out, err
}

// paidAhead is the unused part of what was actually paid for a service.
func paidAhead(ctx context.Context, q db.Q, serviceID int64, today date.Date) (money.Amount, error) {
	lines, err := store.PaidForService(ctx, q, serviceID, today)
	var sum money.Amount
	for _, it := range lines {
		sum += billing.Prorate(it.Amount, billing.Period{Start: it.PeriodStart, End: it.PeriodEnd}, today)
	}
	return sum, err
}

// QuoteUpgrade prices a change without making it.
func (c *Core) QuoteUpgrade(ctx context.Context, in UpgradeInput) (UpgradeQuote, error) {
	svc, err := store.GetService(ctx, c.DB, in.ServiceID)
	if err != nil {
		return UpgradeQuote{}, err
	}
	if err := upgradable(ctx, c.DB, svc); err != nil {
		return UpgradeQuote{}, err
	}
	return c.quoteUpgrade(ctx, c.DB, svc, in)
}

// UpgradeOffers prices every other plan and billing cycle a service can be
// changed to, the current plan first.
func (c *Core) UpgradeOffers(ctx context.Context, serviceID int64) ([]UpgradeQuote, error) {
	svc, err := store.GetService(ctx, c.DB, serviceID)
	if err != nil {
		return nil, err
	}
	if err := upgradable(ctx, c.DB, svc); err != nil {
		return nil, err
	}
	p, err := store.GetProduct(ctx, c.DB, svc.ProductID)
	if err != nil {
		return nil, err
	}
	var out []UpgradeQuote
	for _, id := range append([]int64{p.ID}, p.Upgrades...) {
		prices, err := store.ProductPrices(ctx, c.DB, id)
		if err != nil {
			return nil, err
		}
		prices = slices.DeleteFunc(prices, func(x store.Price) bool { return x.Currency != svc.Currency })
		slices.SortFunc(prices, func(a, b store.Price) int { return cmp.Compare(a.Cycle.Months(), b.Cycle.Months()) })
		if len(prices) == 0 {
			prices = []store.Price{{Cycle: billing.Free}}
		}
		for _, x := range prices {
			q, err := c.quoteUpgrade(ctx, c.DB, svc, UpgradeInput{ProductID: id, Cycle: x.Cycle})
			var ue *UserError
			if errors.As(err, &ue) {
				continue // the current plan, or not possible from here
			}
			if err != nil {
				return nil, err
			}
			out = append(out, q)
		}
	}
	return out, nil
}

// Upgrade orders a change. What has to be paid is invoiced, and the change
// is made on payment; otherwise it is made at once.
func (c *Core) Upgrade(ctx context.Context, a Actor, in UpgradeInput) (*store.Invoice, error) {
	var out *store.Invoice
	err := c.tx(ctx, func(tx db.Tx) error {
		svc, err := lockService(ctx, tx, in.ServiceID)
		if err != nil {
			return err
		}
		if err := upgradable(ctx, tx, svc); err != nil {
			return err
		}
		q, err := c.quoteUpgrade(ctx, tx, svc, in)
		if err != nil {
			return err
		}
		if err := c.lapseUpgrades(ctx, tx, a, svc.ID); err != nil {
			return err
		}
		up, err := store.CreateUpgrade(ctx, tx, store.Upgrade{ServiceID: svc.ID, NewProductID: q.Product.ID,
			NewCycle: q.Cycle, NewConfig: q.Options, NewRecurring: q.Recurring, Amount: q.Due})
		if err != nil {
			return err
		}
		if q.Due <= 0 {
			if err := c.applyUpgrade(ctx, tx, a, up.ID, q.Period); err != nil || q.Due == 0 {
				return err
			}
			return store.AddCredit(ctx, tx, svc.ClientID, -q.Due, fmt.Sprintf("Downgrade of service %d", svc.ID), nil, nil)
		}
		desc, err := describeUpgrade(ctx, tx, q)
		if err != nil {
			return err
		}
		cl, err := store.GetClient(ctx, tx, svc.ClientID)
		if err != nil {
			return err
		}
		inv, err := c.newInvoice(ctx, tx, a, cl, []store.InvoiceItem{{Kind: ItemUpgrade, RelID: &up.ID, Description: desc,
			Amount: q.Due, Taxable: q.Product.Taxable, PeriodStart: q.Period.Start, PeriodEnd: q.Period.End}}, c.Today(), "", InvoiceUnpaid, true)
		out = &inv
		return err
	})
	return out, err
}

func describeUpgrade(ctx context.Context, q db.Q, u UpgradeQuote) (string, error) {
	old, err := store.GetProduct(ctx, q, u.Service.ProductID)
	if err != nil {
		return "", err
	}
	from, to := old.Name, u.Product.Name
	if u.Cycle != u.Service.Cycle {
		from, to = from+", "+u.Service.Cycle.Label(), to+", "+u.Cycle.Label()
	}
	desc := "Change: " + from + " → " + to
	if from == to {
		desc = "Change of options: " + to
	}
	if u.Service.Domain != "" {
		desc += " - " + u.Service.Domain
	}
	if !u.Period.End.IsZero() {
		desc += fmt.Sprintf(" (%s)", u.Period)
	}
	return desc, nil
}

// applyUpgrade changes a service as ordered, once. period is what was paid
// for; it only matters when the billing cycle changes.
func (c *Core) applyUpgrade(ctx context.Context, tx db.Tx, a Actor, upgradeID int64, period billing.Period) error {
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
	if up.NewCycle != svc.Cycle {
		svc.NextDue, svc.NextInvoice = period.End, period.End
		svc.AnchorDay = int16(period.Start.Day)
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

// lapseUpgrades withdraws the unpaid upgrades of a service.
func (c *Core) lapseUpgrades(ctx context.Context, tx db.Tx, a Actor, serviceID int64) error {
	lines, err := store.UnpaidForService(ctx, tx, serviceID)
	if err != nil {
		return err
	}
	return c.unbill(ctx, tx, a, slices.DeleteFunc(lines, func(it store.InvoiceItem) bool { return it.Kind != ItemUpgrade }))
}

// AddonOffer is an add-on a running service can still get.
type AddonOffer struct {
	Addon store.Addon
	Price store.Price
	Now   money.Amount // until the service is next due, with setup
}

// AddonOffers lists the add-ons a service can get and does not have.
func (c *Core) AddonOffers(ctx context.Context, serviceID int64) ([]AddonOffer, error) {
	svc, err := store.GetService(ctx, c.DB, serviceID)
	if err != nil {
		return nil, err
	}
	if err := upgradable(ctx, c.DB, svc); err != nil {
		return nil, err
	}
	return c.addonOffers(ctx, c.DB, svc)
}

func (c *Core) addonOffers(ctx context.Context, q db.Q, svc store.Service) ([]AddonOffer, error) {
	addons, err := store.AddonsForProduct(ctx, q, svc.ProductID)
	if err != nil {
		return nil, err
	}
	have, err := store.ListServiceAddons(ctx, q, svc.ID)
	if err != nil {
		return nil, err
	}
	var out []AddonOffer
	for _, ad := range addons {
		if slices.ContainsFunc(have, func(h store.ServiceAddon) bool {
			return h.AddonID != nil && *h.AddonID == ad.ID && (h.Status == StatusPending || h.Status == StatusActive || h.Status == StatusSuspended)
		}) {
			continue
		}
		prices, err := store.AddonPrices(ctx, q, ad.ID)
		if err != nil {
			return nil, err
		}
		for _, p := range prices {
			if p.Currency != svc.Currency || p.Cycle != svc.Cycle && p.Cycle != billing.OneTime {
				continue
			}
			o := AddonOffer{Addon: ad, Price: p, Now: p.Price + p.SetupFee}
			if p.Cycle.Recurring() {
				o.Now = billing.Remaining(p.Price, svc.Cycle, svc.NextDue, int(svc.AnchorDay), c.Today()) + p.SetupFee
			}
			out = append(out, o)
			break
		}
	}
	return out, nil
}

// OrderAddon adds an add-on to a running service. It is billed until the
// service is next due, and together with it from then on.
func (c *Core) OrderAddon(ctx context.Context, a Actor, serviceID, addonID int64) (store.Invoice, error) {
	var inv store.Invoice
	err := c.tx(ctx, func(tx db.Tx) error {
		svc, err := lockService(ctx, tx, serviceID)
		if err != nil {
			return err
		}
		if err := upgradable(ctx, tx, svc); err != nil {
			return err
		}
		offers, err := c.addonOffers(ctx, tx, svc)
		if err != nil {
			return err
		}
		i := slices.IndexFunc(offers, func(o AddonOffer) bool { return o.Addon.ID == addonID })
		if i < 0 {
			return Userf("this add-on is not available for the service")
		}
		o, today := offers[i], c.Today()
		ad := store.ServiceAddon{ServiceID: svc.ID, AddonID: &o.Addon.ID, Name: o.Addon.Name, Status: StatusPending,
			Cycle: o.Price.Cycle, Currency: svc.Currency, FirstAmount: o.Now, Taxable: o.Addon.Taxable, AnchorDay: svc.AnchorDay, RegisteredOn: today}
		line := store.InvoiceItem{Kind: ItemAddon, Description: "Addon: " + o.Addon.Name, Amount: o.Now, Taxable: o.Addon.Taxable}
		if svc.Domain != "" {
			line.Description += " - " + svc.Domain
		}
		if o.Price.Cycle.Recurring() {
			ad.RecurringAmount, ad.NextDue, ad.NextInvoice = o.Price.Price, today, svc.NextDue
			line.PeriodStart, line.PeriodEnd = today, svc.NextDue
			line.Description += fmt.Sprintf(" (%s)", billing.Period{Start: today, End: svc.NextDue})
		}
		if ad, err = store.CreateServiceAddon(ctx, tx, ad); err != nil {
			return err
		}
		line.RelID = &ad.ID
		cl, err := store.GetClient(ctx, tx, svc.ClientID)
		if err != nil {
			return err
		}
		if err := c.audit(ctx, tx, a, cl.ID, "Ordered add-on %s for service %d", ad.Name, svc.ID); err != nil {
			return err
		}
		inv, err = c.newInvoice(ctx, tx, a, cl, []store.InvoiceItem{line}, today, "", InvoiceUnpaid, true)
		return err
	})
	return inv, err
}
