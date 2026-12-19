// Package store maps database rows to Go values. It contains SQL and no
// business rules: deciding what to write is the job of package core.
//
// Every function takes a db.Q so it composes inside a caller's transaction.
// Struct fields match column names (pgx ignores underscores and case), so a
// struct and its table can be read side by side.
package store

import (
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

// Currency is a currency offered to clients.
type Currency struct {
	Code      string  `json:"code"`
	Prefix    string  `json:"prefix"`
	Suffix    string  `json:"suffix"`
	Decimals  int16   `json:"decimals"`
	Rate      float64 `db:"rate" json:"rate"` // display-only exchange rate to the default currency
	IsDefault bool    `json:"is_default"`
}

// Format renders a with the currency's symbols and decimals, the sign in
// front of all of it: -$1.00.
func (c Currency) Format(a money.Amount) string {
	digits, negative := strings.CutPrefix(a.Format(int(c.Decimals)), "-")
	if negative {
		return "-" + c.Prefix + digits + c.Suffix
	}
	return c.Prefix + digits + c.Suffix
}

// AdminRole groups permissions.
type AdminRole struct {
	ID          int64    `json:"id"`
	Name        string   `json:"name"`
	Permissions []string `json:"permissions"`
}

// Admin is a staff account.
type Admin struct {
	ID           int64      `json:"id"`
	RoleID       int64      `json:"role_id"`
	Email        string     `json:"email"`
	Name         string     `json:"name"`
	PasswordHash string     `json:"-"`
	TOTPSecret   string     `json:"-" db:"totp_secret"`
	Disabled     bool       `json:"disabled"`
	CreatedAt    time.Time  `json:"created_at"`
	LastLoginAt  *time.Time `json:"last_login_at"`
}

// APIKey authenticates API requests on behalf of an admin.
type APIKey struct {
	ID          int64          `json:"id"`
	AdminID     int64          `json:"admin_id"`
	Identifier  string         `json:"identifier"`
	SecretHash  []byte         `json:"-"`
	Description string         `json:"description"`
	AllowedIPs  []netip.Prefix `db:"allowed_ips" json:"allowed_ips"`
	CreatedAt   time.Time      `json:"created_at"`
	LastUsedAt  *time.Time     `json:"last_used_at"`
}

// ClientGroup gives clients a shared discount or label.
type ClientGroup struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Colour   string `json:"colour"`
	Discount int32  `json:"discount"` // 1/100000
}

// Client is a customer account.
type Client struct {
	ID              int64        `json:"id"`
	GroupID         *int64       `json:"group_id"`
	Email           string       `json:"email"`
	PasswordHash    string       `json:"-"`
	FirstName       string       `json:"first_name"`
	Name            string       `json:"name"` // the whole name, put together by the database
	LastName        string       `json:"last_name"`
	Company         string       `json:"company"`
	Address1        string       `json:"address1"`
	Address2        string       `json:"address2"`
	City            string       `json:"city"`
	State           string       `json:"state"`
	Postcode        string       `json:"postcode"`
	Country         string       `json:"country"`
	Phone           string       `json:"phone"`
	TaxID           string       `db:"tax_id" json:"tax_id"`
	Currency        string       `json:"currency"`
	Status          string       `json:"status"`
	Credit          money.Amount `json:"credit"`
	TaxExempt       bool         `json:"tax_exempt"`
	LateFeeExempt   bool         `json:"late_fee_exempt"`
	OverdueExempt   bool         `json:"overdue_exempt"`
	TOTPSecret      string       `json:"-" db:"totp_secret"`
	Notes           string       `json:"notes"`
	Language        string       `json:"language"`
	EmailVerifiedAt *time.Time   `json:"email_verified_at"`
	MarketingOptIn  bool         `json:"marketing_opt_in"`
	CreatedAt       time.Time    `json:"created_at"`
	UpdatedAt       time.Time    `json:"updated_at"`
	LastLoginAt     *time.Time   `json:"last_login_at"`
}

// Contact is a client's sub-account or notification recipient.
type Contact struct {
	ID           int64     `json:"id"`
	ClientID     int64     `json:"client_id"`
	Email        string    `json:"email"`
	FirstName    string    `json:"first_name"`
	Name         string    `json:"name"`
	LastName     string    `json:"last_name"`
	Phone        string    `json:"phone"`
	PasswordHash string    `json:"-"`
	Permissions  []string  `json:"permissions"`
	EmailPrefs   []string  `json:"email_prefs"`
	CreatedAt    time.Time `json:"created_at"`
}

// CreditEntry is one line of a client's credit history.
type CreditEntry struct {
	ID          int64        `json:"id"`
	ClientID    int64        `json:"client_id"`
	Amount      money.Amount `json:"amount"`
	Description string       `json:"description"`
	InvoiceID   *int64       `json:"invoice_id"`
	AdminID     *int64       `json:"admin_id"`
	CreatedAt   time.Time    `json:"created_at"`
}

// ProductGroup is a catalogue section.
type ProductGroup struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Slug     string `json:"slug"`
	Headline string `json:"headline"`
	Hidden   bool   `json:"hidden"`
	Sort     int32  `json:"sort"`
}

// Server is a provisioning endpoint.
type Server struct {
	ID          int64     `json:"id"`
	Name        string    `json:"name"`
	Module      string    `json:"module"`
	Hostname    string    `json:"hostname"`
	IP          string    `db:"ip" json:"ip"`
	Port        int32     `json:"port"`
	Secure      bool      `json:"secure"`
	Username    string    `json:"username"`
	Secret      []byte    `json:"-"`
	Nameservers []string  `json:"nameservers"`
	MaxAccounts int32     `json:"max_accounts"`
	Disabled    bool      `json:"disabled"`
	GroupName   string    `json:"group_name"`
	CreatedAt   time.Time `json:"created_at"`
}

// Product is something clients can order.
type Product struct {
	ID                int64             `json:"id"`
	GroupID           int64             `json:"group_id"`
	Name              string            `json:"name"`
	Slug              string            `json:"slug"`
	Description       string            `json:"description"`
	Kind              string            `json:"kind"`
	Module            string            `json:"module"`
	ModuleConfig      map[string]string `json:"module_config"`
	ServerGroup       string            `json:"server_group"`
	PayType           string            `json:"pay_type"`
	AutoSetup         string            `json:"auto_setup"`
	RequireDomain     bool              `json:"require_domain"`
	Stock             *int32            `json:"stock"`
	Taxable           bool              `json:"taxable"`
	Hidden            bool              `json:"hidden"`
	Retired           bool              `json:"retired"`
	Prorata           bool              `json:"prorata"`
	ProrataDay        int16             `json:"prorata_day"`
	ProrataChargeNext int16             `json:"prorata_charge_next"`
	WelcomeEmail      string            `json:"welcome_email"`
	Upgrades          []int64           `json:"upgrades"`
	Sort              int32             `json:"sort"`
	CreatedAt         time.Time         `json:"created_at"`
}

// Price is the cost of a product, addon or option value in one currency and
// cycle.
type Price struct {
	Currency string        `json:"currency"`
	Cycle    billing.Cycle `json:"cycle"`
	Price    money.Amount  `json:"price"`
	SetupFee money.Amount  `json:"setup_fee"`
}

// ProductPrice is a Price keyed by product.
type ProductPrice struct {
	ProductID int64 `json:"product_id"`
	Price
}

// OptionGroup is a set of configurable options attached to products.
type OptionGroup struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Products    []int64 `json:"products"`
}

// Option is one configurable option.
type Option struct {
	ID        int64         `json:"id"`
	GroupID   int64         `json:"group_id"`
	Name      string        `json:"name"`
	Kind      string        `json:"kind"` // select, toggle, quantity
	MinQty    int32         `json:"min_qty"`
	MaxQty    int32         `json:"max_qty"`
	ModuleKey string        `json:"module_key"`
	Hidden    bool          `json:"hidden"`
	Sort      int32         `json:"sort"`
	Values    []OptionValue `db:"-" json:"values"`
}

// OptionValue is a choice of a select option, the "on" state of a toggle,
// or the unit of a quantity option.
type OptionValue struct {
	ID          int64   `json:"id"`
	OptionID    int64   `json:"option_id"`
	Name        string  `json:"name"`
	ModuleValue string  `json:"module_value"`
	Hidden      bool    `json:"hidden"`
	Sort        int32   `json:"sort"`
	Prices      []Price `db:"-" json:"prices"`
}

// Addon is an optional extra for a service.
type Addon struct {
	ID          int64   `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	Products    []int64 `json:"products"`
	Module      string  `json:"module"`
	Taxable     bool    `json:"taxable"`
	AutoSetup   string  `json:"auto_setup"`
	Hidden      bool    `json:"hidden"`
	Retired     bool    `json:"retired"`
}

// TLD is a domain extension on sale.
type TLD struct {
	TLD           string `db:"tld" json:"tld"`
	Registrar     string `json:"registrar"`
	EPPRequired   bool   `db:"epp_required" json:"epp_required"`
	IDProtection  bool   `db:"id_protection" json:"id_protection"`
	DNSManagement bool   `db:"dns_management" json:"dns_management"`
	GraceDays     int32  `json:"grace_days"`
	Sort          int32  `json:"sort"`
}

// TLDPrice is the price of a TLD for a number of years. Nil means not
// offered.
type TLDPrice struct {
	TLD      string        `db:"tld" json:"tld"`
	Currency string        `json:"currency"`
	Years    int16         `json:"years"`
	Register *money.Amount `json:"register"`
	Transfer *money.Amount `json:"transfer"`
	Renew    *money.Amount `json:"renew"`
}

// Promotion is a discount code.
type Promotion struct {
	ID             int64             `json:"id"`
	Code           string            `json:"code"`
	Kind           billing.PromoKind `json:"kind"`
	Value          int64             `json:"value"`
	Currency       *string           `json:"currency"`
	Recurring      bool              `json:"recurring"`
	RecurFor       int32             `json:"recur_for"`
	Products       []int64           `json:"products"`
	Cycles         []string          `json:"cycles"`
	StartDate      date.Date         `json:"start_date"`
	EndDate        date.Date         `json:"end_date"`
	MaxUses        int32             `json:"max_uses"`
	Uses           int32             `json:"uses"`
	OncePerClient  bool              `json:"once_per_client"`
	NewClientsOnly bool              `json:"new_clients_only"`
	Notes          string            `json:"notes"`
}

// Promo returns the arithmetic view of p.
func (p Promotion) Promo() billing.Promo {
	cycles := make([]billing.Cycle, len(p.Cycles))
	for i, c := range p.Cycles {
		cycles[i] = billing.Cycle(c)
	}
	return billing.Promo{Kind: p.Kind, Value: p.Value, Recurring: p.Recurring, RecurFor: int(p.RecurFor),
		Products: p.Products, Cycles: cycles, Start: p.StartDate, End: p.EndDate,
		MaxUses: int(p.MaxUses), Uses: int(p.Uses)}
}

// TaxRule is a tax rate for a region.
type TaxRule struct {
	ID      int64  `json:"id"`
	Level   int16  `json:"level"`
	Name    string `json:"name"`
	Country string `json:"country"`
	State   string `json:"state"`
	Rate    int32  `json:"rate"`
}

// Order groups what a client bought at once.
type Order struct {
	ID        int64        `json:"id"`
	ClientID  int64        `json:"client_id"`
	Number    string       `json:"number"`
	Status    string       `json:"status"`
	InvoiceID *int64       `json:"invoice_id"`
	PromoCode string       `json:"promo_code"`
	Currency  string       `json:"currency"`
	Total     money.Amount `json:"total"`
	IP        string       `db:"ip" json:"ip"`
	Notes     string       `json:"notes"`
	CreatedAt time.Time    `json:"created_at"`
}

// Service is a product instance owned by a client ("hosting account").
type Service struct {
	ID              int64             `json:"id"`
	ClientID        int64             `json:"client_id"`
	OrderID         *int64            `json:"order_id"`
	ProductID       int64             `json:"product_id"`
	ServerID        *int64            `json:"server_id"`
	Domain          string            `json:"domain"`
	Username        string            `json:"username"`
	Password        []byte            `json:"-"`
	DedicatedIP     string            `db:"dedicated_ip" json:"dedicated_ip"`
	Status          string            `json:"status"`
	Cycle           billing.Cycle     `json:"cycle"`
	Currency        string            `json:"currency"`
	FirstAmount     money.Amount      `json:"first_amount"`
	RecurringAmount money.Amount      `json:"recurring_amount"`
	PromoID         *int64            `json:"promo_id"`
	PromoRenewals   int32             `json:"promo_renewals"`
	AnchorDay       int16             `json:"anchor_day"`
	RegisteredOn    date.Date         `json:"registered_on"`
	NextDue         date.Date         `json:"next_due"`
	NextInvoice     date.Date         `json:"next_invoice"`
	TerminatedOn    date.Date         `json:"terminated_on"`
	SuspendReason   string            `json:"suspend_reason"`
	OverdueExempt   bool              `json:"overdue_exempt"`
	Config          map[string]int64  `json:"config"` // option id -> value id (select/toggle) or quantity
	ModuleData      map[string]string `json:"-"`
	Notes           string            `json:"notes"`
	CreatedAt       time.Time         `json:"created_at"`
	UpdatedAt       time.Time         `json:"updated_at"`
}

// ServiceAddon is an addon attached to a service.
type ServiceAddon struct {
	ID              int64         `json:"id"`
	ServiceID       int64         `json:"service_id"`
	AddonID         *int64        `json:"addon_id"`
	OrderID         *int64        `json:"order_id"`
	Name            string        `json:"name"`
	Status          string        `json:"status"`
	Cycle           billing.Cycle `json:"cycle"`
	Currency        string        `json:"currency"`
	FirstAmount     money.Amount  `json:"first_amount"`
	RecurringAmount money.Amount  `json:"recurring_amount"`
	Taxable         bool          `json:"taxable"`
	AnchorDay       int16         `json:"anchor_day"`
	RegisteredOn    date.Date     `json:"registered_on"`
	NextDue         date.Date     `json:"next_due"`
	NextInvoice     date.Date     `json:"next_invoice"`
	CreatedAt       time.Time     `json:"created_at"`
}

// Domain is a registered or transferred domain name.
type Domain struct {
	ID              int64        `json:"id"`
	ClientID        int64        `json:"client_id"`
	OrderID         *int64       `json:"order_id"`
	Name            string       `json:"name"`
	Registrar       string       `json:"registrar"`
	Kind            string       `json:"kind"`
	Status          string       `json:"status"`
	Years           int16        `json:"years"`
	Currency        string       `json:"currency"`
	FirstAmount     money.Amount `json:"first_amount"`
	RecurringAmount money.Amount `json:"recurring_amount"`
	RegisteredOn    date.Date    `json:"registered_on"`
	ExpiresOn       date.Date    `json:"expires_on"`
	NextDue         date.Date    `json:"next_due"`
	NextInvoice     date.Date    `json:"next_invoice"`
	AutoRenew       bool         `json:"auto_renew"`
	IDProtection    bool         `db:"id_protection" json:"id_protection"`
	DNSManagement   bool         `db:"dns_management" json:"dns_management"`
	EPPCode         []byte       `json:"-" db:"epp_code"`
	Nameservers     []string     `json:"nameservers"`
	Notes           string       `json:"notes"`
	CreatedAt       time.Time    `json:"created_at"`
	SyncedAt        *time.Time   `json:"synced_at"`
}

// Invoice is a bill.
type Invoice struct {
	ID            int64        `json:"id"`
	ClientID      int64        `json:"client_id"`
	Number        *string      `json:"number"`
	Status        string       `json:"status"`
	Currency      string       `json:"currency"`
	IssuedOn      date.Date    `json:"issued_on"`
	DueOn         date.Date    `json:"due_on"`
	PaidAt        *time.Time   `json:"paid_at"`
	Subtotal      money.Amount `json:"subtotal"`
	Tax1          money.Amount `json:"tax1"`
	Tax2          money.Amount `json:"tax2"`
	Tax1Name      string       `json:"tax1_name"`
	Tax2Name      string       `json:"tax2_name"`
	Tax1Rate      int32        `json:"tax1_rate"`
	Tax2Rate      int32        `json:"tax2_rate"`
	TaxCompound   bool         `json:"tax_compound"`
	TaxInclusive  bool         `json:"tax_inclusive"`
	Total         money.Amount `json:"total"`
	Credit        money.Amount `json:"credit"`
	Paid          money.Amount `json:"paid"`
	Gateway       string       `json:"gateway"`
	Notes         string       `json:"notes"`
	RemindersSent int16        `json:"reminders_sent"`
	LateFeeAdded  bool         `json:"late_fee_added"`
	CreatedAt     time.Time    `json:"created_at"`
	UpdatedAt     time.Time    `json:"updated_at"`
}

// Balance is what remains to be paid.
func (i Invoice) Balance() money.Amount { return money.Max(0, i.Total-i.Credit-i.Paid) }

// Ref is the invoice number, or "#id" for drafts.
func (i Invoice) Ref() string {
	if i.Number != nil {
		return *i.Number
	}
	return "#" + strconv.FormatInt(i.ID, 10)
}

// InvoiceItem is one line of an invoice.
type InvoiceItem struct {
	ID          int64        `json:"id"`
	InvoiceID   int64        `json:"invoice_id"`
	Kind        string       `json:"kind"`
	RelID       *int64       `json:"rel_id"`
	Description string       `json:"description"`
	Amount      money.Amount `json:"amount"`
	Taxable     bool         `json:"taxable"`
	PeriodStart date.Date    `json:"period_start"`
	PeriodEnd   date.Date    `json:"period_end"`
	Sort        int32        `json:"sort"`
}

// Transaction is a money movement through a gateway (or manual entry).
type Transaction struct {
	ID          int64        `json:"id"`
	ClientID    int64        `json:"client_id"`
	InvoiceID   *int64       `json:"invoice_id"`
	Gateway     string       `json:"gateway"`
	GatewayRef  string       `json:"gateway_ref"`
	Currency    string       `json:"currency"`
	AmountIn    money.Amount `json:"amount_in"`
	AmountOut   money.Amount `json:"amount_out"`
	Fees        money.Amount `json:"fees"`
	RefundOf    *int64       `json:"refund_of"`
	Description string       `json:"description"`
	CreatedAt   time.Time    `json:"created_at"`
}

// PayMethod is a stored gateway token.
type PayMethod struct {
	ID        int64     `json:"id"`
	ClientID  int64     `json:"client_id"`
	Gateway   string    `json:"gateway"`
	Token     string    `json:"-"`
	Label     string    `json:"label"`
	Expires   string    `json:"expires"`
	IsDefault bool      `json:"is_default"`
	CreatedAt time.Time `json:"created_at"`
}

// Quote is a proposal that can become an invoice.
type Quote struct {
	ID         int64     `json:"id"`
	ClientID   int64     `json:"client_id"`
	Subject    string    `json:"subject"`
	Stage      string    `json:"stage"`
	Currency   string    `json:"currency"`
	ValidUntil date.Date `json:"valid_until"`
	Notes      string    `json:"notes"`
	InvoiceID  *int64    `json:"invoice_id"`
	CreatedAt  time.Time `json:"created_at"`
}

// QuoteItem is a line of a quote.
type QuoteItem struct {
	ID          int64        `json:"id"`
	QuoteID     int64        `json:"quote_id"`
	Description string       `json:"description"`
	Quantity    int32        `json:"quantity"`
	UnitPrice   money.Amount `json:"unit_price"`
	Discount    int32        `json:"discount"`
	Taxable     bool         `json:"taxable"`
	Sort        int32        `json:"sort"`
}

// Upgrade is a pending or applied plan change.
type Upgrade struct {
	ID           int64            `json:"id"`
	ServiceID    int64            `json:"service_id"`
	NewProductID int64            `json:"new_product_id"`
	NewCycle     billing.Cycle    `json:"new_cycle"`
	NewConfig    map[string]int64 `json:"new_config"`
	NewRecurring money.Amount     `json:"new_recurring"`
	Amount       money.Amount     `json:"amount"`
	Applied      bool             `json:"applied"`
	CreatedAt    time.Time        `json:"created_at"`
}

// CancelRequest is a client's request to end a service.
type CancelRequest struct {
	ID        int64     `json:"id"`
	ServiceID int64     `json:"service_id"`
	Kind      string    `json:"kind"`
	Reason    string    `json:"reason"`
	Done      bool      `json:"done"`
	CreatedAt time.Time `json:"created_at"`
}

// Affiliate is a client who earns commission on referrals.
type Affiliate struct {
	ID             int64        `json:"id"`
	ClientID       int64        `json:"client_id"`
	Code           string       `json:"code"`
	CommissionKind string       `json:"commission_kind"`
	Commission     int64        `json:"commission"`
	Recurring      bool         `json:"recurring"`
	Balance        money.Amount `json:"balance"`
	Pending        money.Amount `json:"pending"`
	Withdrawn      money.Amount `json:"withdrawn"`
	Visitors       int64        `json:"visitors"`
	CreatedAt      time.Time    `json:"created_at"`
}

// Department is a support queue.
type Department struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	Email       string `json:"email"`
	Description string `json:"description"`
	ClientsOnly bool   `json:"clients_only"`
	Hidden      bool   `json:"hidden"`
	Sort        int32  `json:"sort"`
}

// Ticket is a support conversation.
type Ticket struct {
	ID           int64     `json:"id"`
	Mask         string    `json:"mask"`
	AccessKey    string    `json:"-"`
	DepartmentID int64     `json:"department_id"`
	ClientID     *int64    `json:"client_id"`
	ContactID    *int64    `json:"contact_id"`
	ServiceID    *int64    `json:"service_id"`
	Name         string    `json:"name"`
	Email        string    `json:"email"`
	CC           []string  `db:"cc" json:"cc"`
	Subject      string    `json:"subject"`
	Status       string    `json:"status"`
	Priority     string    `json:"priority"`
	AssignedTo   *int64    `json:"assigned_to"`
	Flagged      bool      `json:"flagged"`
	LastReplyAt  time.Time `json:"last_reply_at"`
	CreatedAt    time.Time `json:"created_at"`
}

// TicketReply is one message in a ticket.
type TicketReply struct {
	ID        int64     `json:"id"`
	TicketID  int64     `json:"ticket_id"`
	AdminID   *int64    `json:"admin_id"`
	ClientID  *int64    `json:"client_id"`
	ContactID *int64    `json:"contact_id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	Message   string    `json:"message"`
	Internal  bool      `json:"internal"`
	Rating    *int16    `json:"rating"`
	CreatedAt time.Time `json:"created_at"`
}

// Attachment is a file uploaded to a ticket.
type Attachment struct {
	ID        int64     `json:"id"`
	TicketID  int64     `json:"ticket_id"`
	ReplyID   *int64    `json:"reply_id"`
	Filename  string    `json:"filename"`
	Mime      string    `json:"mime"`
	Size      int64     `json:"size"`
	SHA256    []byte    `db:"sha256" json:"sha256"`
	StoredAs  string    `json:"-"`
	CreatedAt time.Time `json:"created_at"`
}

// PredefinedReply is a canned support answer.
type PredefinedReply struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Message string `json:"message"`
}

// Announcement is news shown in the client area.
type Announcement struct {
	ID          int64     `json:"id"`
	Title       string    `json:"title"`
	Body        string    `json:"body"`
	Published   bool      `json:"published"`
	PublishedAt time.Time `json:"published_at"`
}

// KBCategory is a knowledgebase section.
type KBCategory struct {
	ID     int64  `json:"id"`
	Parent *int64 `json:"parent"`
	Name   string `json:"name"`
	Hidden bool   `json:"hidden"`
	Sort   int32  `json:"sort"`
}

// KBArticle is a knowledgebase article.
type KBArticle struct {
	ID         int64     `json:"id"`
	CategoryID int64     `json:"category_id"`
	Title      string    `json:"title"`
	Body       string    `json:"body"`
	Tags       []string  `json:"tags"`
	Views      int64     `json:"views"`
	Useful     int64     `json:"useful"`
	Hidden     bool      `json:"hidden"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// NetworkIssue is an outage or maintenance notice.
type NetworkIssue struct {
	ID       int64      `json:"id"`
	Title    string     `json:"title"`
	Body     string     `json:"body"`
	Kind     string     `json:"kind"`
	ServerID *int64     `json:"server_id"`
	Priority string     `json:"priority"`
	Status   string     `json:"status"`
	StartsAt time.Time  `json:"starts_at"`
	EndsAt   *time.Time `json:"ends_at"`
}

// EmailTemplate is an editable message template.
type EmailTemplate struct {
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Subject  string `json:"subject"`
	Body     string `json:"body"`
	Disabled bool   `json:"disabled"`
	Custom   bool   `json:"custom"`
}

// EmailLog is a sent (or failed) message.
type EmailLog struct {
	ID        int64     `json:"id"`
	ClientID  *int64    `json:"client_id"`
	Recipient string    `json:"recipient"`
	Subject   string    `json:"subject"`
	Body      string    `json:"body"`
	Error     string    `json:"error"`
	CreatedAt time.Time `json:"created_at"`
}

// Activity is an audit log entry.
type Activity struct {
	ID        int64     `json:"id"`
	Actor     string    `json:"actor"`
	ClientID  *int64    `json:"client_id"`
	Message   string    `json:"message"`
	IP        string    `db:"ip" json:"ip"`
	CreatedAt time.Time `json:"created_at"`
}

// ModuleLog records a call to an external system, for debugging.
type ModuleLog struct {
	ID        int64     `json:"id"`
	Module    string    `json:"module"`
	Action    string    `json:"action"`
	Request   string    `json:"request"`
	Response  string    `json:"response"`
	Error     string    `json:"error"`
	CreatedAt time.Time `json:"created_at"`
}
