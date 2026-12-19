package store

import (
	"context"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
)

// Orders.

// CreateOrder inserts an order.
func CreateOrder(ctx context.Context, q db.Q, o Order) (Order, error) {
	return one[Order](ctx, q, `INSERT INTO orders (client_id, number, status, invoice_id, promo_code, currency, total, ip, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
		o.ClientID, o.Number, o.Status, o.InvoiceID, o.PromoCode, o.Currency, o.Total, o.IP, o.Notes)
}

// GetOrder loads an order.
func GetOrder(ctx context.Context, q db.Q, id int64) (Order, error) {
	return one[Order](ctx, q, `SELECT * FROM orders WHERE id=$1`, id)
}

// SetOrderInvoice links an order to its invoice.
func SetOrderInvoice(ctx context.Context, q db.Q, id, invoiceID int64) error {
	return exec(ctx, q, `UPDATE orders SET invoice_id=$2 WHERE id=$1`, id, invoiceID)
}

// SetOrderStatus changes an order's status.
func SetOrderStatus(ctx context.Context, q db.Q, id int64, status string) error {
	return exec(ctx, q, `UPDATE orders SET status=$2 WHERE id=$1`, id, status)
}

// OrderRow is an order with its client's name for lists.
type OrderRow struct {
	Order
	ClientName    string  `json:"client_name"`
	InvoiceStatus *string `json:"invoice_status"`
}

// ListOrders lists orders, optionally by status and client.
func ListOrders(ctx context.Context, q db.Q, status string, clientID int64, p Page) ([]OrderRow, int64, error) {
	var w where
	if status != "" {
		w.add(`o.status = ?`, status)
	}
	if clientID != 0 {
		w.add(`o.client_id = ?`, clientID)
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM orders o`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[OrderRow](ctx, q, `SELECT o.*, c.first_name || ' ' || c.last_name AS client_name, i.status AS invoice_status
		FROM orders o JOIN clients c ON c.id=o.client_id LEFT JOIN invoices i ON i.id=o.invoice_id`+w.sql()+
		` ORDER BY o.id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// Services.

// CreateService inserts a service.
func CreateService(ctx context.Context, q db.Q, s Service) (Service, error) {
	if s.Config == nil {
		s.Config = map[string]int64{}
	}
	if s.ModuleData == nil {
		s.ModuleData = map[string]string{}
	}
	return one[Service](ctx, q, `INSERT INTO services (client_id, order_id, product_id, server_id, domain, username, password,
		status, cycle, currency, first_amount, recurring_amount, promo_id, anchor_day, registered_on, next_due, next_invoice,
		config, module_data, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
		s.ClientID, s.OrderID, s.ProductID, s.ServerID, s.Domain, s.Username, s.Password, s.Status, s.Cycle, s.Currency,
		s.FirstAmount, s.RecurringAmount, s.PromoID, s.AnchorDay, s.RegisteredOn, s.NextDue, s.NextInvoice,
		s.Config, s.ModuleData, s.Notes)
}

// GetService loads a service.
func GetService(ctx context.Context, q db.Q, id int64) (Service, error) {
	return one[Service](ctx, q, `SELECT * FROM services WHERE id=$1`, id)
}

// LockService loads and locks a service.
func LockService(ctx context.Context, q db.Q, id int64) (Service, error) {
	return one[Service](ctx, q, `SELECT * FROM services WHERE id=$1 FOR UPDATE`, id)
}

// UpdateService writes every mutable column of s.
func UpdateService(ctx context.Context, q db.Q, s Service) error {
	if s.Config == nil {
		s.Config = map[string]int64{}
	}
	if s.ModuleData == nil {
		s.ModuleData = map[string]string{}
	}
	return exec(ctx, q, `UPDATE services SET product_id=$2, server_id=$3, domain=$4, username=$5, password=$6, dedicated_ip=$7,
		status=$8, cycle=$9, first_amount=$10, recurring_amount=$11, promo_id=$12, promo_renewals=$13, anchor_day=$14,
		next_due=$15, next_invoice=$16, terminated_on=$17, suspend_reason=$18, overdue_exempt=$19, config=$20,
		module_data=$21, notes=$22, updated_at=now() WHERE id=$1`,
		s.ID, s.ProductID, s.ServerID, s.Domain, s.Username, s.Password, s.DedicatedIP, s.Status, s.Cycle,
		s.FirstAmount, s.RecurringAmount, s.PromoID, s.PromoRenewals, s.AnchorDay, s.NextDue, s.NextInvoice,
		s.TerminatedOn, s.SuspendReason, s.OverdueExempt, s.Config, s.ModuleData, s.Notes)
}

// ServiceRow is a service with display names.
type ServiceRow struct {
	Service
	ProductName string `json:"product_name"`
	ClientName  string `json:"client_name"`
}

// ServiceFilter narrows ListServices.
type ServiceFilter struct {
	ClientID  int64
	Status    string
	ProductID int64
	ServerID  int64
	OrderID   int64
	Search    string // domain or username
}

// ListServices lists services matching f.
func ListServices(ctx context.Context, q db.Q, f ServiceFilter, p Page) ([]ServiceRow, int64, error) {
	var w where
	if f.ClientID != 0 {
		w.add(`s.client_id = ?`, f.ClientID)
	}
	if f.OrderID != 0 {
		w.add(`s.order_id = ?`, f.OrderID)
	}
	if f.Status != "" {
		w.add(`s.status = ?`, f.Status)
	}
	if f.ProductID != 0 {
		w.add(`s.product_id = ?`, f.ProductID)
	}
	if f.ServerID != 0 {
		w.add(`s.server_id = ?`, f.ServerID)
	}
	if f.Search != "" {
		w.add(`(s.domain ILIKE ? OR s.username ILIKE ?)`, like(f.Search), like(f.Search))
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM services s`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[ServiceRow](ctx, q, `SELECT s.*, p.name AS product_name, c.first_name || ' ' || c.last_name AS client_name
		FROM services s JOIN products p ON p.id=s.product_id JOIN clients c ON c.id=s.client_id`+w.sql()+
		` ORDER BY s.id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// ServicesToInvoice returns, locked, the client's services whose next
// invoice falls on or before until. SKIP LOCKED lets several billing runs
// proceed in parallel without ever invoicing a period twice.
func ServicesToInvoice(ctx context.Context, q db.Q, clientID int64, until date.Date) ([]Service, error) {
	return all[Service](ctx, q, `SELECT * FROM services WHERE client_id=$1 AND status IN ('active','suspended')
		AND next_invoice IS NOT NULL AND next_invoice <= $2
		AND cycle NOT IN ('free','onetime')
		AND NOT EXISTS (SELECT 1 FROM cancel_requests r WHERE r.service_id=services.id AND NOT r.done)
		ORDER BY id FOR UPDATE SKIP LOCKED`, clientID, until)
}

// ClientsWithDueItems returns IDs of clients with anything to invoice by until.
func ClientsWithDueItems(ctx context.Context, q db.Q, until date.Date) ([]int64, error) {
	rows, err := q.Query(ctx, `
		SELECT client_id FROM services WHERE status IN ('active','suspended') AND next_invoice <= $1 AND cycle NOT IN ('free','onetime')
		UNION SELECT s.client_id FROM service_addons a JOIN services s ON s.id=a.service_id
			WHERE a.status IN ('active','suspended') AND a.next_invoice <= $1 AND a.cycle NOT IN ('free','onetime')
		UNION SELECT client_id FROM domains WHERE status IN ('active','grace') AND auto_renew AND next_invoice <= $1`, until)
	if err != nil {
		return nil, err
	}
	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// OverdueServices returns active services unpaid since before cutoff whose
// owner and service are not exempt from automatic suspension.
func OverdueServices(ctx context.Context, q db.Q, status string, cutoff date.Date) ([]Service, error) {
	return all[Service](ctx, q, `SELECT s.* FROM services s JOIN clients c ON c.id=s.client_id
		WHERE s.status=$1 AND s.next_due IS NOT NULL AND s.next_due < $2
		AND s.cycle NOT IN ('free','onetime') AND NOT s.overdue_exempt AND NOT c.overdue_exempt
		ORDER BY s.id`, status, cutoff)
}

// CountServicesOnServer returns how many live services a server hosts.
func CountServicesOnServer(ctx context.Context, q db.Q, serverID int64) (int64, error) {
	return scalar[int64](ctx, q, `SELECT count(*) FROM services WHERE server_id=$1 AND status IN ('pending','active','suspended')`, serverID)
}

// Service addons.

// CreateServiceAddon inserts an addon instance.
func CreateServiceAddon(ctx context.Context, q db.Q, a ServiceAddon) (ServiceAddon, error) {
	return one[ServiceAddon](ctx, q, `INSERT INTO service_addons (service_id, addon_id, order_id, name, status, cycle, currency,
		first_amount, recurring_amount, taxable, anchor_day, registered_on, next_due, next_invoice)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
		a.ServiceID, a.AddonID, a.OrderID, a.Name, a.Status, a.Cycle, a.Currency, a.FirstAmount, a.RecurringAmount,
		a.Taxable, a.AnchorDay, a.RegisteredOn, a.NextDue, a.NextInvoice)
}

// GetServiceAddon loads an addon instance.
func GetServiceAddon(ctx context.Context, q db.Q, id int64) (ServiceAddon, error) {
	return one[ServiceAddon](ctx, q, `SELECT * FROM service_addons WHERE id=$1`, id)
}

// UpdateServiceAddon writes the mutable columns of a.
func UpdateServiceAddon(ctx context.Context, q db.Q, a ServiceAddon) error {
	return exec(ctx, q, `UPDATE service_addons SET name=$2, status=$3, cycle=$4, recurring_amount=$5, next_due=$6,
		next_invoice=$7, taxable=$8 WHERE id=$1`, a.ID, a.Name, a.Status, a.Cycle, a.RecurringAmount, a.NextDue, a.NextInvoice, a.Taxable)
}

// ListServiceAddons returns a service's addons.
func ListServiceAddons(ctx context.Context, q db.Q, serviceID int64) ([]ServiceAddon, error) {
	return all[ServiceAddon](ctx, q, `SELECT * FROM service_addons WHERE service_id=$1 ORDER BY id`, serviceID)
}

// AddonsToInvoice returns, locked, a client's addons due for invoicing.
func AddonsToInvoice(ctx context.Context, q db.Q, clientID int64, until date.Date) ([]ServiceAddon, error) {
	return all[ServiceAddon](ctx, q, `SELECT a.* FROM service_addons a JOIN services s ON s.id=a.service_id
		WHERE s.client_id=$1 AND a.status IN ('active','suspended') AND a.next_invoice IS NOT NULL AND a.next_invoice <= $2
		AND a.cycle NOT IN ('free','onetime')
		AND NOT EXISTS (SELECT 1 FROM cancel_requests r WHERE r.service_id=s.id AND NOT r.done)
		ORDER BY a.id FOR UPDATE OF a SKIP LOCKED`, clientID, until)
}

// Domains.

// CreateDomain inserts a domain.
func CreateDomain(ctx context.Context, q db.Q, d Domain) (Domain, error) {
	if d.Nameservers == nil {
		d.Nameservers = []string{}
	}
	return one[Domain](ctx, q, `INSERT INTO domains (client_id, order_id, name, registrar, kind, status, years, currency,
		first_amount, recurring_amount, registered_on, expires_on, next_due, next_invoice, auto_renew, id_protection,
		dns_management, epp_code, nameservers, notes)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
		d.ClientID, d.OrderID, d.Name, d.Registrar, d.Kind, d.Status, d.Years, d.Currency, d.FirstAmount,
		d.RecurringAmount, d.RegisteredOn, d.ExpiresOn, d.NextDue, d.NextInvoice, d.AutoRenew, d.IDProtection,
		d.DNSManagement, d.EPPCode, d.Nameservers, d.Notes)
}

// GetDomain loads a domain.
func GetDomain(ctx context.Context, q db.Q, id int64) (Domain, error) {
	return one[Domain](ctx, q, `SELECT * FROM domains WHERE id=$1`, id)
}

// LockDomain loads and locks a domain.
func LockDomain(ctx context.Context, q db.Q, id int64) (Domain, error) {
	return one[Domain](ctx, q, `SELECT * FROM domains WHERE id=$1 FOR UPDATE`, id)
}

// UpdateDomain writes the mutable columns of d.
func UpdateDomain(ctx context.Context, q db.Q, d Domain) error {
	if d.Nameservers == nil {
		d.Nameservers = []string{}
	}
	return exec(ctx, q, `UPDATE domains SET registrar=$2, status=$3, years=$4, recurring_amount=$5, expires_on=$6,
		next_due=$7, next_invoice=$8, auto_renew=$9, id_protection=$10, dns_management=$11, epp_code=$12,
		nameservers=$13, notes=$14, synced_at=$15 WHERE id=$1`,
		d.ID, d.Registrar, d.Status, d.Years, d.RecurringAmount, d.ExpiresOn, d.NextDue, d.NextInvoice,
		d.AutoRenew, d.IDProtection, d.DNSManagement, d.EPPCode, d.Nameservers, d.Notes, d.SyncedAt)
}

// DomainFilter narrows ListDomains.
type DomainFilter struct {
	ClientID int64
	OrderID  int64
	Status   string
	Search   string
}

// DomainRow is a domain with its client's name.
type DomainRow struct {
	Domain
	ClientName string `json:"client_name"`
}

// ListDomains lists domains.
func ListDomains(ctx context.Context, q db.Q, f DomainFilter, p Page) ([]DomainRow, int64, error) {
	var w where
	if f.ClientID != 0 {
		w.add(`d.client_id = ?`, f.ClientID)
	}
	if f.OrderID != 0 {
		w.add(`d.order_id = ?`, f.OrderID)
	}
	if f.Status != "" {
		w.add(`d.status = ?`, f.Status)
	}
	if f.Search != "" {
		w.add(`d.name ILIKE ?`, like(f.Search))
	}
	n, err := scalar[int64](ctx, q, `SELECT count(*) FROM domains d`+w.sql(), w.args...)
	if err != nil {
		return nil, 0, err
	}
	rows, err := all[DomainRow](ctx, q, `SELECT d.*, c.first_name || ' ' || c.last_name AS client_name
		FROM domains d JOIN clients c ON c.id=d.client_id`+w.sql()+` ORDER BY d.id DESC`+w.page(p), w.args...)
	return rows, n, err
}

// DomainsToInvoice returns, locked, a client's auto-renewing domains due
// for a renewal invoice.
func DomainsToInvoice(ctx context.Context, q db.Q, clientID int64, until date.Date) ([]Domain, error) {
	return all[Domain](ctx, q, `SELECT * FROM domains WHERE client_id=$1 AND status IN ('active','grace') AND auto_renew
		AND next_invoice IS NOT NULL AND next_invoice <= $2 ORDER BY id FOR UPDATE SKIP LOCKED`, clientID, until)
}

// DomainsToSync returns live domains not synced since before cutoff.
func DomainsToSync(ctx context.Context, q db.Q, cutoffHours int, limit int) ([]Domain, error) {
	return all[Domain](ctx, q, `SELECT * FROM domains WHERE status IN ('active','grace','redemption','pending_transfer')
		AND registrar <> '' AND (synced_at IS NULL OR synced_at < now() - make_interval(hours => $1))
		ORDER BY synced_at NULLS FIRST LIMIT $2`, cutoffHours, limit)
}

// DomainLive reports whether a non-terminal domain with this name exists.
func DomainLive(ctx context.Context, q db.Q, name string) (bool, error) {
	return scalar[bool](ctx, q, `SELECT EXISTS (SELECT 1 FROM domains WHERE name=$1
		AND status NOT IN ('cancelled','expired','transferred_away','fraud'))`, name)
}

// BillServiceFrom makes a service's next invoice start no later than day.
func BillServiceFrom(ctx context.Context, q db.Q, id int64, day date.Date) error {
	return exec(ctx, q, `UPDATE services SET next_invoice=LEAST(next_invoice, $2) WHERE id=$1`, id, day)
}

// BillAddonFrom makes an add-on's next invoice start no later than day.
func BillAddonFrom(ctx context.Context, q db.Q, id int64, day date.Date) error {
	return exec(ctx, q, `UPDATE service_addons SET next_invoice=LEAST(next_invoice, $2) WHERE id=$1`, id, day)
}

// Upgrades.

// CreateUpgrade records a pending upgrade.
func CreateUpgrade(ctx context.Context, q db.Q, u Upgrade) (Upgrade, error) {
	if u.NewConfig == nil {
		u.NewConfig = map[string]int64{}
	}
	return one[Upgrade](ctx, q, `INSERT INTO upgrades (service_id, new_product_id, new_cycle, new_config, new_recurring, amount)
		VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`, u.ServiceID, u.NewProductID, u.NewCycle, u.NewConfig, u.NewRecurring, u.Amount)
}

// ClaimUpgrade marks an upgrade applied, returning it, or ErrNotFound if
// it was already applied. The conditional update makes application
// idempotent.
func ClaimUpgrade(ctx context.Context, q db.Q, id int64) (Upgrade, error) {
	return one[Upgrade](ctx, q, `UPDATE upgrades SET applied=true WHERE id=$1 AND NOT applied RETURNING *`, id)
}

// Cancellation requests.

// CreateCancelRequest records a cancellation request.
func CreateCancelRequest(ctx context.Context, q db.Q, c CancelRequest) (CancelRequest, error) {
	return one[CancelRequest](ctx, q, `INSERT INTO cancel_requests (service_id, kind, reason) VALUES ($1,$2,$3) RETURNING *`,
		c.ServiceID, c.Kind, c.Reason)
}

// OpenCancelRequest returns the open request for a service, if any.
func OpenCancelRequest(ctx context.Context, q db.Q, serviceID int64) (CancelRequest, error) {
	return one[CancelRequest](ctx, q, `SELECT * FROM cancel_requests WHERE service_id=$1 AND NOT done`, serviceID)
}

// CancelRequestRow joins a request with its service for listing.
type CancelRequestRow struct {
	CancelRequest
	ClientID    int64     `json:"client_id"`
	ClientName  string    `json:"client_name"`
	ProductName string    `json:"product_name"`
	Domain      string    `json:"domain"`
	NextDue     date.Date `json:"next_due"`
}

// ListCancelRequests returns open requests.
func ListCancelRequests(ctx context.Context, q db.Q) ([]CancelRequestRow, error) {
	return all[CancelRequestRow](ctx, q, `SELECT r.*, s.client_id, c.first_name || ' ' || c.last_name AS client_name,
		p.name AS product_name, s.domain, s.next_due
		FROM cancel_requests r JOIN services s ON s.id=r.service_id JOIN clients c ON c.id=s.client_id
		JOIN products p ON p.id=s.product_id WHERE NOT r.done ORDER BY r.id`)
}

// DueCancelRequests returns open requests that should take effect by today.
func DueCancelRequests(ctx context.Context, q db.Q, today date.Date) ([]CancelRequest, error) {
	return all[CancelRequest](ctx, q, `SELECT r.* FROM cancel_requests r JOIN services s ON s.id=r.service_id
		WHERE NOT r.done AND (r.kind='immediate' OR s.next_due IS NULL OR s.next_due <= $1)`, today)
}

// CloseCancelRequest marks a request done.
func CloseCancelRequest(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `UPDATE cancel_requests SET done=true WHERE id=$1`, id)
}

// Servers.

// ListServers returns all servers.
func ListServers(ctx context.Context, q db.Q) ([]Server, error) {
	return all[Server](ctx, q, `SELECT * FROM servers ORDER BY name`)
}

// GetServer loads a server.
func GetServer(ctx context.Context, q db.Q, id int64) (Server, error) {
	return one[Server](ctx, q, `SELECT * FROM servers WHERE id=$1`, id)
}

// SaveServer inserts or updates a server. A nil Secret on update keeps the
// stored one, so the admin form never has to echo it.
func SaveServer(ctx context.Context, q db.Q, s Server) (Server, error) {
	if s.Nameservers == nil {
		s.Nameservers = []string{}
	}
	if s.ID == 0 {
		return one[Server](ctx, q, `INSERT INTO servers (name, module, hostname, ip, port, secure, username, secret, nameservers,
			max_accounts, disabled, group_name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
			s.Name, s.Module, s.Hostname, s.IP, s.Port, s.Secure, s.Username, s.Secret, s.Nameservers, s.MaxAccounts, s.Disabled, s.GroupName)
	}
	return one[Server](ctx, q, `UPDATE servers SET name=$2, module=$3, hostname=$4, ip=$5, port=$6, secure=$7, username=$8,
		secret=COALESCE($9, secret), nameservers=$10, max_accounts=$11, disabled=$12, group_name=$13 WHERE id=$1 RETURNING *`,
		s.ID, s.Name, s.Module, s.Hostname, s.IP, s.Port, s.Secure, s.Username, s.Secret, s.Nameservers, s.MaxAccounts, s.Disabled, s.GroupName)
}

// DeleteServer removes a server with no services.
func DeleteServer(ctx context.Context, q db.Q, id int64) error {
	return exec(ctx, q, `DELETE FROM servers WHERE id=$1`, id)
}

// PickServer chooses the least-loaded enabled server for module within
// group (any group when empty) that has room for another account.
func PickServer(ctx context.Context, q db.Q, module, group string) (Server, error) {
	return one[Server](ctx, q, `SELECT s.* FROM servers s
		LEFT JOIN LATERAL (SELECT count(*) AS n FROM services v WHERE v.server_id=s.id AND v.status IN ('pending','active','suspended')) c ON true
		WHERE s.module=$1 AND NOT s.disabled AND ($2 = '' OR s.group_name=$2) AND (s.max_accounts = 0 OR c.n < s.max_accounts)
		ORDER BY c.n, s.id LIMIT 1`, module, group)
}
