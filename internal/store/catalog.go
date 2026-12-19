package store

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/db"
)

// Currencies.

// ListCurrencies returns all currencies, default first.
func ListCurrencies(ctx context.Context, q db.Q) ([]Currency, error) {
	return all[Currency](ctx, q, `SELECT * FROM currencies ORDER BY is_default DESC, code`)
}

// SaveCurrency inserts or updates a currency.
func SaveCurrency(ctx context.Context, q db.Q, c Currency) error {
	if c.IsDefault {
		if _, err := q.Exec(ctx, `UPDATE currencies SET is_default=false WHERE is_default AND code<>$1`, c.Code); err != nil {
			return err
		}
	}
	_, err := q.Exec(ctx, `INSERT INTO currencies (code, prefix, suffix, decimals, rate, is_default) VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (code) DO UPDATE SET prefix=$2, suffix=$3, decimals=$4, rate=$5, is_default=$6`,
		c.Code, c.Prefix, c.Suffix, c.Decimals, c.Rate, c.IsDefault)
	return err
}

// DeleteCurrency removes a currency nothing was ever billed in.
func DeleteCurrency(ctx context.Context, q db.Q, code string) error {
	return exec(ctx, q, `DELETE FROM currencies WHERE code=$1 AND NOT is_default
		AND NOT EXISTS (SELECT 1 FROM invoices WHERE currency=$1) AND NOT EXISTS (SELECT 1 FROM orders WHERE currency=$1)
		AND NOT EXISTS (SELECT 1 FROM transactions WHERE currency=$1) AND NOT EXISTS (SELECT 1 FROM quotes WHERE currency=$1)`, code)
}

// Product groups.

// ListProductGroups returns all groups in display order.
func ListProductGroups(ctx context.Context, q db.Q) ([]ProductGroup, error) {
	return all[ProductGroup](ctx, q, `SELECT * FROM product_groups ORDER BY sort, name`)
}

// GetProductGroup loads a group by ID.
func GetProductGroup(ctx context.Context, q db.Q, id int64) (ProductGroup, error) {
	return one[ProductGroup](ctx, q, `SELECT * FROM product_groups WHERE id=$1`, id)
}

// GetProductGroupBySlug loads a group by slug.
func GetProductGroupBySlug(ctx context.Context, q db.Q, slug string) (ProductGroup, error) {
	return one[ProductGroup](ctx, q, `SELECT * FROM product_groups WHERE slug=$1`, slug)
}

// SaveProductGroup inserts or updates a group.
func SaveProductGroup(ctx context.Context, q db.Q, g ProductGroup) (ProductGroup, error) {
	if g.ID == 0 {
		return one[ProductGroup](ctx, q, `INSERT INTO product_groups (name, slug, headline, hidden, sort) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
			g.Name, g.Slug, g.Headline, g.Hidden, g.Sort)
	}
	return one[ProductGroup](ctx, q, `UPDATE product_groups SET name=$2, slug=$3, headline=$4, hidden=$5, sort=$6 WHERE id=$1 RETURNING *`,
		g.ID, g.Name, g.Slug, g.Headline, g.Hidden, g.Sort)
}

// DeleteProductGroup removes an empty group.
func DeleteProductGroup(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM product_groups WHERE id=$1`, id)
}

// Products.

// ListProducts returns all products, optionally only one group's (groupID>0).
func ListProducts(ctx context.Context, q db.Q, groupID int64) ([]Product, error) {
	if groupID > 0 {
		return all[Product](ctx, q, `SELECT * FROM products WHERE group_id=$1 ORDER BY sort, name`, groupID)
	}
	return all[Product](ctx, q, `SELECT * FROM products ORDER BY group_id, sort, name`)
}

// GetProduct loads a product.
func GetProduct(ctx context.Context, q db.Q, id int64) (Product, error) {
	return one[Product](ctx, q, `SELECT * FROM products WHERE id=$1`, id)
}

// SaveProduct inserts or updates a product (not its prices).
func SaveProduct(ctx context.Context, q db.Q, p Product) (Product, error) {
	if p.ModuleConfig == nil {
		p.ModuleConfig = map[string]string{}
	}
	if p.Upgrades == nil {
		p.Upgrades = []int64{}
	}
	args := []any{p.GroupID, p.Name, p.Slug, p.Description, p.Kind, p.Module, p.ModuleConfig, p.ServerGroup,
		p.PayType, p.AutoSetup, p.RequireDomain, p.Stock, p.Taxable, p.Hidden, p.Retired, p.Prorata,
		p.ProrataDay, p.ProrataChargeNext, p.WelcomeEmail, p.Upgrades, p.Sort}
	if p.ID == 0 {
		return one[Product](ctx, q, `INSERT INTO products (group_id, name, slug, description, kind, module, module_config,
			server_group, pay_type, auto_setup, require_domain, stock, taxable, hidden, retired, prorata, prorata_day,
			prorata_charge_next, welcome_email, upgrades, sort)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`, args...)
	}
	return one[Product](ctx, q, `UPDATE products SET group_id=$1, name=$2, slug=$3, description=$4, kind=$5, module=$6,
		module_config=$7, server_group=$8, pay_type=$9, auto_setup=$10, require_domain=$11, stock=$12, taxable=$13,
		hidden=$14, retired=$15, prorata=$16, prorata_day=$17, prorata_charge_next=$18, welcome_email=$19,
		upgrades=$20, sort=$21 WHERE id=$22 RETURNING *`, append(args, p.ID)...)
}

// DeleteProduct removes a product that was never sold; others are retired.
func DeleteProduct(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM products WHERE id=$1`, id)
}

// TakeStock decrements a product's stock if it is limited. It reports false
// when the product is sold out. The conditional UPDATE makes overselling
// impossible under concurrency.
func TakeStock(ctx context.Context, q db.Q, productID int64) (bool, error) {
	tag, err := q.Exec(ctx, `UPDATE products SET stock = stock - 1 WHERE id=$1 AND stock > 0`, productID)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 1 {
		return true, nil
	}
	unlimited, err := scalar[bool](ctx, q, `SELECT stock IS NULL FROM products WHERE id=$1`, productID)
	return unlimited, err
}

// ProductPrices returns every price of a product.
func ProductPrices(ctx context.Context, q db.Q, productID int64) ([]Price, error) {
	return all[Price](ctx, q, `SELECT currency, cycle, price, setup_fee FROM product_prices WHERE product_id=$1`, productID)
}

// AllProductPrices returns the prices of every product in currency.
func AllProductPrices(ctx context.Context, q db.Q, currency string) ([]ProductPrice, error) {
	return all[ProductPrice](ctx, q, `SELECT product_id, currency, cycle, price, setup_fee FROM product_prices WHERE currency=$1`, currency)
}

// ProductPrice returns the price of a product in a currency and cycle.
func GetProductPrice(ctx context.Context, q db.Q, productID int64, currency string, cycle billing.Cycle) (Price, error) {
	return one[Price](ctx, q, `SELECT currency, cycle, price, setup_fee FROM product_prices
		WHERE product_id=$1 AND currency=$2 AND cycle=$3`, productID, currency, cycle)
}

// SetPrices replaces all prices of the table/owner pair. table must be one
// of the fixed price tables; it is never user input.
func setPrices(ctx context.Context, q db.Q, table, ownerCol string, ownerID int64, prices []Price) error {
	if _, err := q.Exec(ctx, `DELETE FROM `+table+` WHERE `+ownerCol+`=$1`, ownerID); err != nil {
		return err
	}
	b := &pgx.Batch{}
	for _, p := range prices {
		b.Queue(`INSERT INTO `+table+` (`+ownerCol+`, currency, cycle, price, setup_fee) VALUES ($1,$2,$3,$4,$5)`,
			ownerID, p.Currency, p.Cycle, p.Price, p.SetupFee)
	}
	return sendBatch(ctx, q, b)
}

func sendBatch(ctx context.Context, q db.Q, b *pgx.Batch) error {
	if b.Len() == 0 {
		return nil
	}
	type batcher interface {
		SendBatch(context.Context, *pgx.Batch) pgx.BatchResults
	}
	br := q.(batcher).SendBatch(ctx, b)
	return br.Close()
}

// SetProductPrices replaces a product's prices.
func SetProductPrices(ctx context.Context, q db.Q, productID int64, prices []Price) error {
	return setPrices(ctx, q, "product_prices", "product_id", productID, prices)
}

// Configurable options.

// ListOptionGroups returns every option group.
func ListOptionGroups(ctx context.Context, q db.Q) ([]OptionGroup, error) {
	return all[OptionGroup](ctx, q, `SELECT * FROM option_groups ORDER BY name`)
}

// GetOptionGroup loads one group.
func GetOptionGroup(ctx context.Context, q db.Q, id int64) (OptionGroup, error) {
	return one[OptionGroup](ctx, q, `SELECT * FROM option_groups WHERE id=$1`, id)
}

// SaveOptionGroup inserts or updates a group.
func SaveOptionGroup(ctx context.Context, q db.Q, g OptionGroup) (OptionGroup, error) {
	if g.Products == nil {
		g.Products = []int64{}
	}
	if g.ID == 0 {
		return one[OptionGroup](ctx, q, `INSERT INTO option_groups (name, description, products) VALUES ($1,$2,$3) RETURNING *`, g.Name, g.Description, g.Products)
	}
	return one[OptionGroup](ctx, q, `UPDATE option_groups SET name=$2, description=$3, products=$4 WHERE id=$1 RETURNING *`, g.ID, g.Name, g.Description, g.Products)
}

// DeleteOptionGroup removes a group and its options.
func DeleteOptionGroup(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM option_groups WHERE id=$1`, id)
}

// SaveOption inserts or updates an option.
func SaveOption(ctx context.Context, q db.Q, o Option) (Option, error) {
	if o.ID == 0 {
		return one[Option](ctx, q, `INSERT INTO options (group_id, name, kind, min_qty, max_qty, module_key, hidden, sort)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, o.GroupID, o.Name, o.Kind, o.MinQty, o.MaxQty, o.ModuleKey, o.Hidden, o.Sort)
	}
	return one[Option](ctx, q, `UPDATE options SET name=$2, kind=$3, min_qty=$4, max_qty=$5, module_key=$6, hidden=$7, sort=$8
		WHERE id=$1 RETURNING *`, o.ID, o.Name, o.Kind, o.MinQty, o.MaxQty, o.ModuleKey, o.Hidden, o.Sort)
}

// DeleteOption removes an option.
func DeleteOption(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM options WHERE id=$1`, id)
}

// SaveOptionValue inserts or updates a value and replaces its prices.
func SaveOptionValue(ctx context.Context, q db.Q, v OptionValue) (OptionValue, error) {
	var err error
	prices := v.Prices
	if v.ID == 0 {
		v, err = one[OptionValue](ctx, q, `INSERT INTO option_values (option_id, name, module_value, hidden, sort)
			VALUES ($1,$2,$3,$4,$5) RETURNING *`, v.OptionID, v.Name, v.ModuleValue, v.Hidden, v.Sort)
	} else {
		v, err = one[OptionValue](ctx, q, `UPDATE option_values SET name=$2, module_value=$3, hidden=$4, sort=$5
			WHERE id=$1 RETURNING *`, v.ID, v.Name, v.ModuleValue, v.Hidden, v.Sort)
	}
	if err != nil {
		return v, err
	}
	v.Prices = prices
	return v, setPrices(ctx, q, "option_prices", "value_id", v.ID, v.Prices)
}

// DeleteOptionValue removes a value.
func DeleteOptionValue(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM option_values WHERE id=$1`, id)
}

// ProductOptions returns the options (with values and prices) that apply to
// a product, in display order.
func ProductOptions(ctx context.Context, q db.Q, productID int64) ([]Option, error) {
	return loadOptions(ctx, q, `SELECT o.* FROM options o JOIN option_groups g ON g.id = o.group_id
		WHERE $1 = ANY(g.products) ORDER BY g.id, o.sort, o.id`, productID)
}

// GroupOptions returns the options of one group with values and prices.
func GroupOptions(ctx context.Context, q db.Q, groupID int64) ([]Option, error) {
	return loadOptions(ctx, q, `SELECT * FROM options WHERE group_id=$1 ORDER BY sort, id`, groupID)
}

func loadOptions(ctx context.Context, q db.Q, sql string, arg int64) ([]Option, error) {
	opts, err := all[Option](ctx, q, sql, arg)
	if err != nil || len(opts) == 0 {
		return opts, err
	}
	ids := make([]int64, len(opts))
	for i, o := range opts {
		ids[i] = o.ID
	}
	vals, err := all[OptionValue](ctx, q, `SELECT * FROM option_values WHERE option_id = ANY($1) ORDER BY sort, id`, ids)
	if err != nil {
		return nil, err
	}
	type vp struct {
		ValueID int64
		Price
	}
	vids := make([]int64, len(vals))
	for i, v := range vals {
		vids[i] = v.ID
	}
	prices, err := all[vp](ctx, q, `SELECT value_id, currency, cycle, price, setup_fee FROM option_prices WHERE value_id = ANY($1)`, vids)
	if err != nil {
		return nil, err
	}
	byVal := map[int64][]Price{}
	for _, p := range prices {
		byVal[p.ValueID] = append(byVal[p.ValueID], p.Price)
	}
	idx := map[int64]int{}
	for i, o := range opts {
		idx[o.ID] = i
	}
	for _, v := range vals {
		v.Prices = byVal[v.ID]
		i := idx[v.OptionID]
		opts[i].Values = append(opts[i].Values, v)
	}
	return opts, nil
}

// Addons.

// ListAddons returns every addon.
func ListAddons(ctx context.Context, q db.Q) ([]Addon, error) {
	return all[Addon](ctx, q, `SELECT * FROM addons ORDER BY name`)
}

// AddonsForProduct returns the orderable addons for a product.
func AddonsForProduct(ctx context.Context, q db.Q, productID int64) ([]Addon, error) {
	return all[Addon](ctx, q, `SELECT * FROM addons WHERE $1 = ANY(products) AND NOT retired AND NOT hidden ORDER BY name`, productID)
}

// GetAddon loads an addon.
func GetAddon(ctx context.Context, q db.Q, id int64) (Addon, error) {
	return one[Addon](ctx, q, `SELECT * FROM addons WHERE id=$1`, id)
}

// SaveAddon inserts or updates an addon.
func SaveAddon(ctx context.Context, q db.Q, a Addon) (Addon, error) {
	if a.Products == nil {
		a.Products = []int64{}
	}
	if a.ID == 0 {
		return one[Addon](ctx, q, `INSERT INTO addons (name, description, products, module, taxable, auto_setup, hidden, retired)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, a.Name, a.Description, a.Products, a.Module, a.Taxable, a.AutoSetup, a.Hidden, a.Retired)
	}
	return one[Addon](ctx, q, `UPDATE addons SET name=$2, description=$3, products=$4, module=$5, taxable=$6, auto_setup=$7,
		hidden=$8, retired=$9 WHERE id=$1 RETURNING *`, a.ID, a.Name, a.Description, a.Products, a.Module, a.Taxable, a.AutoSetup, a.Hidden, a.Retired)
}

// DeleteAddon removes an addon from sale. Services that have it keep it.
func DeleteAddon(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM addons WHERE id=$1`, id)
}

// AddonPrices returns an addon's prices.
func AddonPrices(ctx context.Context, q db.Q, addonID int64) ([]Price, error) {
	return all[Price](ctx, q, `SELECT currency, cycle, price, setup_fee FROM addon_prices WHERE addon_id=$1`, addonID)
}

// SetAddonPrices replaces an addon's prices.
func SetAddonPrices(ctx context.Context, q db.Q, addonID int64, prices []Price) error {
	return setPrices(ctx, q, "addon_prices", "addon_id", addonID, prices)
}

// TLDs.

// ListTLDs returns every TLD on sale.
func ListTLDs(ctx context.Context, q db.Q) ([]TLD, error) {
	return all[TLD](ctx, q, `SELECT * FROM tlds ORDER BY sort, tld`)
}

// GetTLD loads a TLD.
func GetTLD(ctx context.Context, q db.Q, tld string) (TLD, error) {
	return one[TLD](ctx, q, `SELECT * FROM tlds WHERE tld=$1`, tld)
}

// SaveTLD inserts or updates a TLD.
func SaveTLD(ctx context.Context, q db.Q, t TLD) error {
	_, err := q.Exec(ctx, `INSERT INTO tlds (tld, registrar, epp_required, id_protection, dns_management, grace_days, sort)
		VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (tld) DO UPDATE SET registrar=$2, epp_required=$3, id_protection=$4,
		dns_management=$5, grace_days=$6, sort=$7`, t.TLD, t.Registrar, t.EPPRequired, t.IDProtection, t.DNSManagement, t.GraceDays, t.Sort)
	return err
}

// DeleteTLD removes a TLD.
func DeleteTLD(ctx context.Context, q db.Q, tld string) error {
	return exec(ctx, q, `DELETE FROM tlds WHERE tld=$1`, tld)
}

// TLDPrices returns the prices of a TLD (all currencies when currency is "").
func TLDPrices(ctx context.Context, q db.Q, tld, currency string) ([]TLDPrice, error) {
	return all[TLDPrice](ctx, q, `SELECT * FROM tld_prices WHERE tld=$1 AND ($2 = '' OR currency=$2) ORDER BY currency, years`, tld, currency)
}

// AllTLDPrices returns the one-year prices of every TLD in currency.
func AllTLDPrices(ctx context.Context, q db.Q, currency string) ([]TLDPrice, error) {
	return all[TLDPrice](ctx, q, `SELECT p.* FROM tld_prices p JOIN tlds t ON t.tld=p.tld
		WHERE p.currency=$1 ORDER BY t.sort, p.tld, p.years`, currency)
}

// SetTLDPrices replaces the prices of a TLD.
func SetTLDPrices(ctx context.Context, q db.Q, tld string, prices []TLDPrice) error {
	if _, err := q.Exec(ctx, `DELETE FROM tld_prices WHERE tld=$1`, tld); err != nil {
		return err
	}
	b := &pgx.Batch{}
	for _, p := range prices {
		b.Queue(`INSERT INTO tld_prices (tld, currency, years, register, transfer, renew) VALUES ($1,$2,$3,$4,$5,$6)`,
			tld, p.Currency, p.Years, p.Register, p.Transfer, p.Renew)
	}
	return sendBatch(ctx, q, b)
}

// Promotions.

// ListPromotions returns all promotions.
func ListPromotions(ctx context.Context, q db.Q) ([]Promotion, error) {
	return all[Promotion](ctx, q, `SELECT * FROM promotions ORDER BY id DESC`)
}

// GetPromotion loads a promotion by ID.
func GetPromotion(ctx context.Context, q db.Q, id int64) (Promotion, error) {
	return one[Promotion](ctx, q, `SELECT * FROM promotions WHERE id=$1`, id)
}

// LockPromotionByCode loads and locks a promotion by code, so its use count
// can be checked and incremented atomically.
func LockPromotionByCode(ctx context.Context, q db.Q, code string) (Promotion, error) {
	return one[Promotion](ctx, q, `SELECT * FROM promotions WHERE lower(code)=lower($1) FOR UPDATE`, code)
}

// SavePromotion inserts or updates a promotion.
func SavePromotion(ctx context.Context, q db.Q, p Promotion) (Promotion, error) {
	if p.Products == nil {
		p.Products = []int64{}
	}
	if p.Cycles == nil {
		p.Cycles = []string{}
	}
	args := []any{p.Code, p.Kind, p.Value, p.Currency, p.Recurring, p.RecurFor, p.Products, p.Cycles,
		p.StartDate, p.EndDate, p.MaxUses, p.OncePerClient, p.NewClientsOnly, p.Notes}
	if p.ID == 0 {
		return one[Promotion](ctx, q, `INSERT INTO promotions (code, kind, value, currency, recurring, recur_for, products, cycles,
			start_date, end_date, max_uses, once_per_client, new_clients_only, notes)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`, args...)
	}
	return one[Promotion](ctx, q, `UPDATE promotions SET code=$1, kind=$2, value=$3, currency=$4, recurring=$5, recur_for=$6,
		products=$7, cycles=$8, start_date=$9, end_date=$10, max_uses=$11, once_per_client=$12, new_clients_only=$13, notes=$14
		WHERE id=$15 RETURNING *`, append(args, p.ID)...)
}

// UsePromotion increments a promotion's use count.
func UsePromotion(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE promotions SET uses = uses + 1 WHERE id=$1`, id)
}

// DeletePromotion removes a promotion.
func DeletePromotion(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM promotions WHERE id=$1`, id)
}

// ClientUsedPromotion reports whether the client already has an order with
// the code.
func ClientUsedPromotion(ctx context.Context, q db.Q, clientID int64, code string) (bool, error) {
	return scalar[bool](ctx, q, `SELECT EXISTS (SELECT 1 FROM orders WHERE client_id=$1 AND lower(promo_code)=lower($2) AND status<>'cancelled')`, clientID, code)
}

// Tax rules.

// ListTaxRules returns all tax rules.
func ListTaxRules(ctx context.Context, q db.Q) ([]TaxRule, error) {
	return all[TaxRule](ctx, q, `SELECT * FROM tax_rules ORDER BY level, country, state`)
}

// SaveTaxRule inserts or updates a rule.
func SaveTaxRule(ctx context.Context, q db.Q, r TaxRule) (TaxRule, error) {
	if r.ID == 0 {
		return one[TaxRule](ctx, q, `INSERT INTO tax_rules (level, name, country, state, rate) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
			r.Level, r.Name, r.Country, r.State, r.Rate)
	}
	return one[TaxRule](ctx, q, `UPDATE tax_rules SET level=$2, name=$3, country=$4, state=$5, rate=$6 WHERE id=$1 RETURNING *`,
		r.ID, r.Level, r.Name, r.Country, r.State, r.Rate)
}

// DeleteTaxRule removes a rule.
func DeleteTaxRule(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM tax_rules WHERE id=$1`, id)
}
