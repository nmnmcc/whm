package core

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/auth"
	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/registrar"
	"github.com/nmnmcc/whm/internal/store"
)

// CartItem is a product in a cart.
type CartItem struct {
	ProductID int64         `json:"product_id"`
	Cycle     billing.Cycle `json:"cycle"`
	Domain    string        `json:"domain"`
	// Options maps option ID to a value ID (select, toggle; 0 = off) or a
	// quantity (quantity options).
	Options map[int64]int64 `json:"options"`
	Addons  []int64         `json:"addons"`
}

// CartDomain is a domain registration or transfer in a cart.
type CartDomain struct {
	Name         string   `json:"name"`
	Transfer     bool     `json:"transfer"`
	Years        int      `json:"years"`
	EPPCode      string   `json:"epp_code"`
	IDProtection bool     `json:"id_protection"`
	Nameservers  []string `json:"nameservers"`
}

// Cart is what a client is about to order.
type Cart struct {
	Items     []CartItem   `json:"items"`
	Domains   []CartDomain `json:"domains"`
	PromoCode string       `json:"promo_code"`
}

// QuoteLine is one priced line of a cart.
type QuoteLine struct {
	Kind        string        `json:"kind"`
	Description string        `json:"description"`
	Amount      money.Amount  `json:"amount"`    // due now
	Recurring   money.Amount  `json:"recurring"` // per cycle afterwards
	Cycle       billing.Cycle `json:"cycle"`
	Taxable     bool          `json:"taxable"`
	Item        int           `json:"item"` // index into Cart.Items, or -1 - index into Cart.Domains
}

// CartQuote is a priced cart.
type CartQuote struct {
	Currency string           `json:"currency"`
	Lines    []QuoteLine      `json:"lines"`
	Totals   billing.Totals   `json:"totals"`
	Promo    *store.Promotion `json:"promo"`

	items   []pricedItem
	domains []pricedDomain
}

type pricedItem struct {
	product   store.Product
	cycle     billing.Cycle
	domain    string
	config    map[string]int64
	first     money.Amount // first period, after discounts, excl. setup
	setup     money.Amount
	recurring money.Amount
	period    billing.Period // first paid period; End is next due
	anchor    int
	addons    []pricedAddon
}

type pricedAddon struct {
	addon     store.Addon
	first     money.Amount
	recurring money.Amount
}

type pricedDomain struct {
	in        CartDomain
	tld       store.TLD
	price     money.Amount
	renew     money.Amount
	registrar string
}

type optionPrice struct {
	recurring, setup money.Amount
	config           map[string]int64
	lines            []string
}

// priceOptions validates the chosen configurable options of a product and
// prices them. chosen maps option IDs (as strings, the stored form) to
// value IDs or quantities; held is what the service has already, which it
// may keep even if it is no longer offered.
func (c *Core) priceOptions(ctx context.Context, q db.Q, productID int64, cur string, cycle billing.Cycle, chosen, held map[string]int64) (optionPrice, error) {
	out := optionPrice{config: map[string]int64{}}
	opts, err := store.ProductOptions(ctx, q, productID)
	if err != nil {
		return out, err
	}
	priceOf := func(v store.OptionValue) (store.Price, bool) {
		for _, p := range v.Prices {
			if p.Currency == cur && p.Cycle == cycle {
				return p, true
			}
		}
		return store.Price{}, false
	}
	for _, o := range opts {
		key := strconv.FormatInt(o.ID, 10)
		v, set := chosen[key]
		switch o.Kind {
		case "quantity":
			if !set {
				v = int64(o.MinQty)
			}
			if v < int64(o.MinQty) || (o.MaxQty > 0 && v > int64(o.MaxQty)) {
				return out, Userf("%s must be between %d and %d", o.Name, o.MinQty, o.MaxQty)
			}
			if len(o.Values) > 0 && v > 0 {
				p, _ := priceOf(o.Values[0])
				out.recurring += p.Price * money.Amount(v)
				out.setup += p.SetupFee * money.Amount(v)
				out.lines = append(out.lines, fmt.Sprintf("%s: %d", o.Name, v))
			}
			out.config[key] = v
		case "toggle":
			if !set || v == 0 {
				continue
			}
			if len(o.Values) == 0 || o.Values[0].ID != v {
				return out, Userf("invalid choice for %s", o.Name)
			}
			p, _ := priceOf(o.Values[0])
			out.recurring += p.Price
			out.setup += p.SetupFee
			out.config[key] = v
			out.lines = append(out.lines, o.Name)
		default: // select
			if !set {
				if len(o.Values) == 0 {
					continue
				}
				v = o.Values[0].ID // the first value is the default
			}
			found := false
			for _, val := range o.Values {
				if val.ID == v && (!val.Hidden || held[key] == v) {
					p, _ := priceOf(val)
					out.recurring += p.Price
					out.setup += p.SetupFee
					out.lines = append(out.lines, o.Name+": "+val.Name)
					found = true
				}
			}
			if !found {
				return out, Userf("invalid choice for %s", o.Name)
			}
			out.config[key] = v
		}
	}
	return out, nil
}

func years[N int | int16](n N) string {
	if n == 1 {
		return "1 year"
	}
	return fmt.Sprintf("%d years", n)
}

// listPrice is what a product with the chosen options costs a client per
// cycle and to set up, after the discount of the client's group and before
// any promotion.
func (c *Core) listPrice(ctx context.Context, q db.Q, cl store.Client, p store.Product, cur string, cycle billing.Cycle, chosen, held map[string]int64) (optionPrice, error) {
	var price store.Price
	var err error
	// Whether something is free is up to the product, never to the request.
	if p.PayType != "free" {
		if price, err = store.GetProductPrice(ctx, q, p.ID, cur, cycle); errors.Is(err, store.ErrNotFound) {
			return optionPrice{}, Userf("%s has no price for this billing cycle in %s", p.Name, cur)
		} else if err != nil {
			return optionPrice{}, err
		}
	}
	out, err := c.priceOptions(ctx, q, p.ID, cur, cycle, chosen, held)
	if err != nil {
		return out, err
	}
	out.recurring += price.Price
	out.setup += price.SetupFee
	if cl.GroupID != nil {
		g, err := store.GetClientGroup(ctx, q, *cl.GroupID)
		if err != nil {
			return out, err
		}
		out.recurring -= out.recurring.MulDiv(int64(g.Discount), billing.RateScale)
		out.setup -= out.setup.MulDiv(int64(g.Discount), billing.RateScale)
	}
	return out, nil
}

// PriceCart prices a cart for a client without changing anything.
func (c *Core) PriceCart(ctx context.Context, cl store.Client, cart Cart) (CartQuote, error) {
	return c.priceCart(ctx, c.DB, cl, cart, false)
}

func (c *Core) priceCart(ctx context.Context, q db.Q, cl store.Client, cart Cart, lockPromo bool) (CartQuote, error) {
	cur := cl.Currency
	out := CartQuote{Currency: cur}
	today := c.Today()
	if len(cart.Items) == 0 && len(cart.Domains) == 0 {
		return out, Userf("the cart is empty")
	}
	if len(cart.Items)+len(cart.Domains) > 50 {
		return out, Userf("too many items in one order")
	}
	var promo *billing.Promo
	if code := strings.TrimSpace(cart.PromoCode); code != "" {
		get := store.LockPromotionByCode
		if !lockPromo {
			get = func(ctx context.Context, q db.Q, code string) (store.Promotion, error) {
				var p store.Promotion
				ps, err := store.ListPromotions(ctx, q)
				for _, x := range ps {
					if strings.EqualFold(x.Code, code) {
						return x, err
					}
				}
				return p, store.ErrNotFound
			}
		}
		p, err := get(ctx, q, code)
		if err != nil {
			return out, Userf("the promotion code %q is not valid", code)
		}
		if p.Currency != nil && *p.Currency != cur && (p.Kind == billing.PromoFixed || p.Kind == billing.PromoOverride) {
			return out, Userf("the promotion code %q is not valid in %s", code, cur)
		}
		if cl.ID != 0 && p.OncePerClient {
			used, err := store.ClientUsedPromotion(ctx, q, cl.ID, p.Code)
			if err != nil {
				return out, err
			}
			if used {
				return out, Userf("you have already used the promotion code %q", code)
			}
		}
		if cl.ID != 0 && p.NewClientsOnly {
			var n int64
			if err := q.QueryRow(ctx, `SELECT count(*) FROM orders WHERE client_id=$1 AND status <> 'cancelled'`, cl.ID).Scan(&n); err != nil {
				return out, err
			}
			if n > 0 {
				return out, Userf("the promotion code %q is for new clients only", code)
			}
		}
		out.Promo = &p
		pp := p.Promo()
		promo = &pp
	}
	promoUsed := false
	for i, it := range cart.Items {
		p, err := store.GetProduct(ctx, q, it.ProductID)
		if err != nil || p.Retired {
			return out, Userf("product %d is not available", it.ProductID)
		}
		cycle := it.Cycle
		switch p.PayType {
		case "free":
			cycle = billing.Free
		case "onetime":
			cycle = billing.OneTime
		}
		dom := strings.ToLower(strings.TrimSpace(it.Domain))
		if p.RequireDomain {
			if err := registrar.CheckName(dom); err != nil {
				return out, Userf("%s needs a valid domain name", p.Name)
			}
		}
		chosen := map[string]int64{}
		for k, v := range it.Options {
			chosen[strconv.FormatInt(k, 10)] = v
		}
		op, err := c.listPrice(ctx, q, cl, p, cur, cycle, chosen, nil)
		if err != nil {
			return out, err
		}
		base, setup := op.recurring, op.setup
		var offPrice, offSetup money.Amount
		if promo != nil && promo.Applies(p.ID, cycle, today) {
			offPrice, offSetup = promo.Discount(base, setup)
			promoUsed = true
		}
		recurring := base
		if promo != nil && offPrice > 0 && promo.Recurring {
			recurring = base - offPrice
		}
		first, period, anchor := base, billing.Period{Start: today, End: cycle.Next(today, today.Day)}, today.Day
		if p.Prorata && cycle.Recurring() {
			first, period = billing.ProrataFirstPeriod(base, cycle, today, int(p.ProrataDay), int(p.ProrataChargeNext))
			anchor = int(p.ProrataDay)
			if offPrice > 0 {
				offPrice = first.MulDiv(int64(offPrice), int64(money.Max(base, 1)))
			}
		}
		if !cycle.Recurring() {
			period = billing.Period{}
		}
		pi := pricedItem{product: p, cycle: cycle, domain: dom, config: op.config, first: first - offPrice,
			setup: setup - offSetup, recurring: recurring, period: period, anchor: anchor}
		desc := p.Name
		if dom != "" {
			desc += " - " + dom
		}
		if cycle.Recurring() {
			desc += fmt.Sprintf(" (%s)", period)
		}
		for _, l := range op.lines {
			desc += "\n» " + l
		}
		out.Lines = append(out.Lines, QuoteLine{Kind: ItemService, Description: desc, Amount: first,
			Recurring: recurring, Cycle: cycle, Taxable: p.Taxable, Item: i})
		if setup > 0 {
			out.Lines = append(out.Lines, QuoteLine{Kind: ItemSetup, Description: "Setup fee: " + p.Name, Amount: setup, Taxable: p.Taxable, Item: i})
		}
		if offPrice+offSetup > 0 {
			out.Lines = append(out.Lines, QuoteLine{Kind: ItemPromo, Description: "Promotion: " + out.Promo.Code,
				Amount: -(offPrice + offSetup), Taxable: p.Taxable, Item: i})
		}
		for _, aid := range it.Addons {
			ad, err := store.GetAddon(ctx, q, aid)
			if err != nil || ad.Retired || !contains(ad.Products, p.ID) {
				return out, Userf("addon %d is not available for %s", aid, p.Name)
			}
			prices, err := store.AddonPrices(ctx, q, aid)
			if err != nil {
				return out, err
			}
			var ap *store.Price
			for i := range prices {
				if prices[i].Currency == cur && (prices[i].Cycle == cycle || prices[i].Cycle == billing.OneTime) {
					ap = &prices[i]
				}
			}
			if ap == nil {
				return out, Userf("%s is not available with this billing cycle", ad.Name)
			}
			paFirst := ap.Price + ap.SetupFee
			paRec := ap.Price
			if ap.Cycle == billing.OneTime {
				paRec = 0
			}
			pi.addons = append(pi.addons, pricedAddon{addon: ad, first: paFirst, recurring: paRec})
			out.Lines = append(out.Lines, QuoteLine{Kind: ItemAddon, Description: "Addon: " + ad.Name, Amount: paFirst,
				Recurring: paRec, Cycle: ap.Cycle, Taxable: ad.Taxable, Item: i})
		}
		out.items = append(out.items, pi)
	}
	if promo != nil && !promoUsed && len(cart.Items) > 0 {
		return out, Userf("the promotion code %q does not apply to these products", out.Promo.Code)
	}
	tlds, err := store.ListTLDs(ctx, q)
	if err != nil {
		return out, err
	}
	for i, d := range cart.Domains {
		name := strings.ToLower(strings.TrimSpace(d.Name))
		if err := registrar.CheckName(name); err != nil {
			return out, Userf("%q is not a valid domain name", d.Name)
		}
		tld, ok := matchTLD(tlds, name)
		if !ok {
			return out, Userf("we do not offer %s", name)
		}
		if d.Years == 0 {
			d.Years = 1
		}
		prices, err := store.TLDPrices(ctx, q, tld.TLD, cur)
		if err != nil {
			return out, err
		}
		var price, renew *money.Amount
		for _, p := range prices {
			if int(p.Years) == d.Years {
				price, renew = p.Register, p.Renew
				if d.Transfer {
					price = p.Transfer
				}
			}
		}
		if price == nil {
			return out, Userf("%s cannot be ordered for %d years", name, d.Years)
		}
		if d.Transfer && tld.EPPRequired && strings.TrimSpace(d.EPPCode) == "" {
			return out, Userf("transferring %s needs its authorisation (EPP) code", name)
		}
		live, err := store.DomainLive(ctx, q, name)
		if err != nil {
			return out, err
		}
		if live {
			return out, Userf("%s is already in our system", name)
		}
		d.Name = name
		r := *price
		if renew != nil {
			r = *renew
		}
		kind, verb := ItemDomainRegister, "Domain registration"
		if d.Transfer {
			kind, verb = ItemDomainTransfer, "Domain transfer"
		}
		out.domains = append(out.domains, pricedDomain{in: d, tld: tld, price: *price, renew: r, registrar: tld.Registrar})
		out.Lines = append(out.Lines, QuoteLine{Kind: kind, Description: fmt.Sprintf("%s: %s (%s)", verb, name, years(d.Years)),
			Amount: *price, Recurring: r, Taxable: c.Settings().TaxDomains, Item: -1 - i})
	}
	tc, err := c.taxFor(ctx, q, cl)
	if err != nil {
		return out, err
	}
	lines := make([]billing.Line, len(out.Lines))
	for i, l := range out.Lines {
		lines[i] = billing.Line{Amount: l.Amount, Taxable: l.Taxable}
	}
	out.Totals = tc.Compute(lines)
	return out, nil
}

// matchTLD finds the longest configured TLD that name ends with.
func matchTLD(tlds []store.TLD, name string) (store.TLD, bool) {
	var best store.TLD
	for _, t := range tlds {
		if strings.HasSuffix(name, t.TLD) && len(name) > len(t.TLD) && len(t.TLD) > len(best.TLD) {
			best = t
		}
	}
	return best, best.TLD != ""
}

// PlaceOrderInput is a checkout.
type PlaceOrderInput struct {
	ClientID int64  `json:"client_id"`
	Cart     Cart   `json:"cart"`
	Gateway  string `json:"gateway"`
	IP       string `json:"-"`
	Notes    string `json:"notes"`
	Referrer string `json:"-"` // affiliate code from the visitor's cookie
}

// PlaceOrder turns a cart into an order, pending services and domains, and
// an invoice for the first payment, atomically.
func (c *Core) PlaceOrder(ctx context.Context, a Actor, in PlaceOrderInput) (store.Order, *store.Invoice, error) {
	var order store.Order
	var invoice *store.Invoice
	if in.Gateway != "" {
		if _, ok := c.Gateways[in.Gateway]; !ok {
			return order, nil, Userf("unknown payment method")
		}
	}
	err := c.tx(ctx, func(tx db.Tx) error {
		cl, err := store.LockClient(ctx, tx, in.ClientID)
		if err != nil {
			return err
		}
		if cl.Status != "active" {
			return Userf("your account cannot place orders")
		}
		q, err := c.priceCart(ctx, tx, cl, in.Cart, true)
		if err != nil {
			return err
		}
		today := c.Today()
		order, err = store.CreateOrder(ctx, tx, store.Order{ClientID: cl.ID, Number: auth.RandomString(10, "0123456789"),
			Status: "pending", PromoCode: promoCode(q.Promo), Currency: cl.Currency, Total: q.Totals.Total,
			IP: in.IP, Notes: cleanNotes(in.Notes)})
		if err != nil {
			return err
		}
		if q.Promo != nil {
			if err := store.UsePromotion(ctx, tx, q.Promo.ID); err != nil {
				return err
			}
		}
		var aff *store.Affiliate
		if in.Referrer != "" && c.Settings().AffiliatesEnabled {
			if af, err := store.GetAffiliateByCode(ctx, tx, in.Referrer); err == nil && af.ClientID != cl.ID {
				aff = &af
			}
		}
		var items []store.InvoiceItem
		var toProvision []int64
		lineIdx := 0
		for i, pi := range q.items {
			ok, err := store.TakeStock(ctx, tx, pi.product.ID)
			if err != nil {
				return err
			}
			if !ok {
				return Userf("%s is out of stock", pi.product.Name)
			}
			status := StatusPending
			svc := store.Service{ClientID: cl.ID, OrderID: &order.ID, ProductID: pi.product.ID, Domain: pi.domain,
				Status: status, Cycle: pi.cycle, Currency: cl.Currency, FirstAmount: pi.first + pi.setup,
				RecurringAmount: pi.recurring, AnchorDay: int16(pi.anchor), RegisteredOn: today, Config: pi.config,
				Username: "", Password: nil}
			if q.Promo != nil && pi.recurring < pi.first+pi.setup {
				svc.PromoID = &q.Promo.ID
			}
			if pi.cycle.Recurring() {
				svc.NextDue, svc.NextInvoice = today, pi.period.End
			}
			if svc, err = store.CreateService(ctx, tx, svc); err != nil {
				return err
			}
			if aff != nil {
				if err := store.AddReferral(ctx, tx, aff.ID, svc.ID); err != nil {
					return err
				}
			}
			// Lines of this item, in the order PriceCart produced them.
			for ; lineIdx < len(q.Lines) && q.Lines[lineIdx].Item == i; lineIdx++ {
				l := q.Lines[lineIdx]
				it := store.InvoiceItem{Kind: l.Kind, Description: l.Description, Amount: l.Amount, Taxable: l.Taxable}
				switch l.Kind {
				case ItemService:
					it.RelID = &svc.ID
					if pi.cycle.Recurring() {
						it.PeriodStart, it.PeriodEnd = today, pi.period.End
					}
				case ItemPromo:
					it.RelID = &svc.ID
					if pi.cycle.Recurring() {
						it.PeriodStart, it.PeriodEnd = today, pi.period.End
					}
				case ItemSetup:
					it.RelID = &svc.ID
				case ItemAddon:
					continue // added below with its own record
				}
				items = append(items, it)
			}
			for _, pa := range pi.addons {
				ad := store.ServiceAddon{ServiceID: svc.ID, AddonID: &pa.addon.ID, OrderID: &order.ID, Name: pa.addon.Name,
					Status: StatusPending, Cycle: pi.cycle, Currency: cl.Currency, FirstAmount: pa.first,
					RecurringAmount: pa.recurring, Taxable: pa.addon.Taxable, AnchorDay: int16(pi.anchor), RegisteredOn: today}
				if pa.recurring == 0 {
					ad.Cycle = billing.OneTime
				} else {
					ad.NextDue, ad.NextInvoice = today, pi.period.End
				}
				if ad, err = store.CreateServiceAddon(ctx, tx, ad); err != nil {
					return err
				}
				it := store.InvoiceItem{Kind: ItemAddon, RelID: &ad.ID, Description: "Addon: " + ad.Name + " (" + pi.domain + ")",
					Amount: pa.first, Taxable: ad.Taxable}
				if pa.recurring > 0 {
					it.PeriodStart, it.PeriodEnd = today, pi.period.End
				}
				items = append(items, it)
			}
			if pi.product.AutoSetup == "order" {
				toProvision = append(toProvision, svc.ID)
			}
		}
		for i, pd := range q.domains {
			kind, status := "register", StatusPending
			if pd.in.Transfer {
				kind = "transfer"
			}
			end := today.AddMonths(12*pd.in.Years, today.Day)
			d := store.Domain{ClientID: cl.ID, OrderID: &order.ID, Name: pd.in.Name, Registrar: pd.registrar, Kind: kind,
				Status: status, Years: int16(pd.in.Years), Currency: cl.Currency, FirstAmount: pd.price,
				RecurringAmount: pd.renew, RegisteredOn: today, NextDue: today, NextInvoice: end, AutoRenew: true,
				IDProtection: pd.in.IDProtection && pd.tld.IDProtection, DNSManagement: pd.tld.DNSManagement,
				EPPCode: c.Box.Seal(pd.in.EPPCode), Nameservers: pd.in.Nameservers}
			if d, err = store.CreateDomain(ctx, tx, d); err != nil {
				return err
			}
			l := q.Lines[indexOfDomainLine(q.Lines, i)]
			items = append(items, store.InvoiceItem{Kind: l.Kind, RelID: &d.ID, Description: l.Description,
				Amount: l.Amount, Taxable: l.Taxable, PeriodStart: today, PeriodEnd: end})
		}
		if err := c.audit(ctx, tx, a, cl.ID, "Placed order %s", order.Number); err != nil {
			return err
		}
		if err := c.email(ctx, tx, EmailArgs{Template: "order_confirmation", ClientID: cl.ID, Refs: refs("order", order.ID)}); err != nil {
			return err
		}
		if err := c.email(ctx, tx, EmailArgs{Template: "admin_new_order", Refs: refs("order", order.ID)}); err != nil {
			return err
		}
		for _, id := range toProvision {
			if err := c.enqueueProvision(ctx, tx, id, ActCreate, ""); err != nil {
				return err
			}
		}
		inv, err := c.newInvoice(ctx, tx, a, cl, items, today, in.Gateway, InvoiceUnpaid, true)
		if err != nil {
			return err
		}
		invoice = &inv
		order.InvoiceID = &inv.ID
		return store.SetOrderInvoice(ctx, tx, order.ID, inv.ID)
	})
	return order, invoice, err
}

func indexOfDomainLine(lines []QuoteLine, i int) int {
	for j, l := range lines {
		if l.Item == -1-i {
			return j
		}
	}
	panic("core: domain line missing")
}

func promoCode(p *store.Promotion) string {
	if p == nil {
		return ""
	}
	return p.Code
}

func cleanNotes(s string) string {
	if len(s) > 4000 {
		s = s[:4000]
	}
	return strings.TrimSpace(s)
}

// orderPaid runs when an order's invoice is paid.
func (c *Core) orderPaid(ctx context.Context, tx db.Tx, a Actor, invoiceID int64) error {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM orders WHERE invoice_id=$1 AND status='pending'`, invoiceID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil // not an order invoice, or already handled
	}
	if err != nil {
		return err
	}
	if c.Settings().OrderAutoAccept {
		return c.acceptOrder(ctx, tx, a, id)
	}
	return nil
}

// AcceptOrder activates an order: services set to provision on acceptance
// (or already paid) are created, domains registered.
func (c *Core) AcceptOrder(ctx context.Context, a Actor, orderID int64) error {
	return c.tx(ctx, func(tx db.Tx) error { return c.acceptOrder(ctx, tx, a, orderID) })
}

func (c *Core) acceptOrder(ctx context.Context, tx db.Tx, a Actor, orderID int64) error {
	o, err := store.GetOrder(ctx, tx, orderID)
	if err != nil {
		return err
	}
	if o.Status != "pending" {
		return Userf("order %s is %s", o.Number, o.Status)
	}
	if err := store.SetOrderStatus(ctx, tx, o.ID, "active"); err != nil {
		return err
	}
	paid := false
	if o.InvoiceID != nil {
		inv, err := store.GetInvoice(ctx, tx, *o.InvoiceID)
		if err != nil {
			return err
		}
		paid = inv.Status == InvoicePaid
	}
	rows, err := tx.Query(ctx, `SELECT s.id, p.auto_setup FROM services s JOIN products p ON p.id=s.product_id
		WHERE s.order_id=$1 AND s.status='pending'`, o.ID)
	if err != nil {
		return err
	}
	type pend struct {
		id    int64
		setup string
	}
	var ps []pend
	for rows.Next() {
		var p pend
		if err := rows.Scan(&p.id, &p.setup); err != nil {
			return err
		}
		ps = append(ps, p)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, p := range ps {
		if p.setup == "accept" || p.setup == "payment" && paid {
			if err := c.enqueueProvision(ctx, tx, p.id, ActCreate, ""); err != nil {
				return err
			}
		}
	}
	return c.audit(ctx, tx, a, o.ClientID, "Accepted order %s", o.Number)
}

// CancelOrder cancels a pending order, its unpaid invoice, its services
// and domains. fraud marks them as fraudulent instead.
func (c *Core) CancelOrder(ctx context.Context, a Actor, orderID int64, fraud bool) error {
	status := StatusCancelled
	if fraud {
		status = StatusFraud
	}
	return c.tx(ctx, func(tx db.Tx) error {
		o, err := store.GetOrder(ctx, tx, orderID)
		if err != nil {
			return err
		}
		if _, err := store.LockClient(ctx, tx, o.ClientID); err != nil {
			return err
		}
		if o.Status == "cancelled" || o.Status == "fraud" {
			return Userf("order %s is already %s", o.Number, o.Status)
		}
		if err := store.SetOrderStatus(ctx, tx, o.ID, status); err != nil {
			return err
		}
		if o.InvoiceID != nil {
			inv, err := store.LockInvoice(ctx, tx, *o.InvoiceID)
			if err != nil {
				return err
			}
			if inv.Status == InvoiceUnpaid {
				if err := c.cancelInvoice(ctx, tx, a, inv); err != nil {
					return err
				}
			}
		}
		for _, q := range []string{
			`UPDATE services SET status=$2, updated_at=now() WHERE order_id=$1 AND status='pending'`,
			`UPDATE service_addons SET status=$2 WHERE order_id=$1 AND status='pending'`,
			`UPDATE domains SET status=$2 WHERE order_id=$1 AND status IN ('pending','pending_transfer')`,
		} {
			if _, err := tx.Exec(ctx, q, o.ID, status); err != nil {
				return err
			}
		}
		// Return reserved stock.
		if _, err := tx.Exec(ctx, `UPDATE products p SET stock = stock + n.cnt FROM
			(SELECT product_id, count(*) AS cnt FROM services WHERE order_id=$1 GROUP BY product_id) n
			WHERE p.id = n.product_id AND p.stock IS NOT NULL`, o.ID); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, o.ClientID, "Marked order %s as %s", o.Number, status)
	})
}

func parseDate(s string) (date.Date, error) {
	d, err := date.Parse(strings.TrimSpace(s))
	if err != nil {
		return d, Userf("%q is not a date (YYYY-MM-DD)", s)
	}
	return d, nil
}
