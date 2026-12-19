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
	"time"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

// Currency is a currency offered to clients.
type Currency struct {
	Code      string
	Prefix    string
	Suffix    string
	Decimals  int16
	Rate      float64 `db:"rate"` // display-only exchange rate to the default currency
	IsDefault bool
}

// Format renders a with the currency's symbols and decimals.
func (c Currency) Format(a money.Amount) string {
	return c.Prefix + a.Format(int(c.Decimals)) + c.Suffix
}

// AdminRole groups permissions.
type AdminRole struct {
	ID          int64
	Name        string
	Permissions []string
}

// Admin is a staff account.
type Admin struct {
	ID           int64
	RoleID       int64
	Email        string
	Name         string
	PasswordHash string `json:"-"`
	TOTPSecret   string `json:"-" db:"totp_secret"`
	Disabled     bool
	CreatedAt    time.Time
	LastLoginAt  *time.Time
}

// APIKey authenticates API requests on behalf of an admin.
type APIKey struct {
	ID          int64
	AdminID     int64
	Identifier  string
	SecretHash  []byte `json:"-"`
	Description string
	AllowedIPs  []netip.Prefix `db:"allowed_ips"`
	CreatedAt   time.Time
	LastUsedAt  *time.Time
}

// ClientGroup gives clients a shared discount or label.
type ClientGroup struct {
	ID       int64
	Name     string
	Colour   string
	Discount int32 // 1/100000
}

// Client is a customer account.
type Client struct {
	ID              int64
	GroupID         *int64
	Email           string
	PasswordHash    string `json:"-"`
	FirstName       string
	LastName        string
	Company         string
	Address1        string
	Address2        string
	City            string
	State           string
	Postcode        string
	Country         string
	Phone           string
	TaxID           string `db:"tax_id"`
	Currency        string
	Status          string
	Credit          money.Amount
	TaxExempt       bool
	LateFeeExempt   bool
	OverdueExempt   bool
	TOTPSecret      string `json:"-" db:"totp_secret"`
	Notes           string
	Language        string
	EmailVerifiedAt *time.Time
	MarketingOptIn  bool
	CreatedAt       time.Time
	UpdatedAt       time.Time
	LastLoginAt     *time.Time
}

// Name is "First Last".
func (c Client) Name() string { return c.FirstName + " " + c.LastName }

// Contact is a client's sub-account or notification recipient.
type Contact struct {
	ID           int64
	ClientID     int64
	Email        string
	FirstName    string
	LastName     string
	Phone        string
	PasswordHash string `json:"-"`
	Permissions  []string
	EmailPrefs   []string
	CreatedAt    time.Time
}

// CreditEntry is one line of a client's credit history.
type CreditEntry struct {
	ID          int64
	ClientID    int64
	Amount      money.Amount
	Description string
	InvoiceID   *int64
	AdminID     *int64
	CreatedAt   time.Time
}

// ProductGroup is a catalogue section.
type ProductGroup struct {
	ID       int64
	Name     string
	Slug     string
	Headline string
	Hidden   bool
	Sort     int32
}

// Server is a provisioning endpoint.
type Server struct {
	ID          int64
	Name        string
	Module      string
	Hostname    string
	IP          string `db:"ip"`
	Port        int32
	Secure      bool
	Username    string
	Secret      []byte `json:"-"`
	Nameservers []string
	MaxAccounts int32
	Disabled    bool
	GroupName   string
	CreatedAt   time.Time
}

// Product is something clients can order.
type Product struct {
	ID                int64
	GroupID           int64
	Name              string
	Slug              string
	Description       string
	Kind              string
	Module            string
	ModuleConfig      map[string]string
	ServerGroup       string
	PayType           string
	AutoSetup         string
	RequireDomain     bool
	Stock             *int32
	Taxable           bool
	Hidden            bool
	Retired           bool
	Prorata           bool
	ProrataDay        int16
	ProrataChargeNext int16
	WelcomeEmail      string
	Upgrades          []int64
	Sort              int32
	CreatedAt         time.Time
}

// Price is the cost of a product, addon or option value in one currency and
// cycle.
type Price struct {
	Currency string
	Cycle    billing.Cycle
	Price    money.Amount
	SetupFee money.Amount
}

// ProductPrice is a Price keyed by product.
type ProductPrice struct {
	ProductID int64
	Price
}

// OptionGroup is a set of configurable options attached to products.
type OptionGroup struct {
	ID          int64
	Name        string
	Description string
	Products    []int64
}

// Option is one configurable option.
type Option struct {
	ID        int64
	GroupID   int64
	Name      string
	Kind      string // select, toggle, quantity
	MinQty    int32
	MaxQty    int32
	ModuleKey string
	Hidden    bool
	Sort      int32
	Values    []OptionValue `db:"-"`
}

// OptionValue is a choice of a select option, the "on" state of a toggle,
// or the unit of a quantity option.
type OptionValue struct {
	ID          int64
	OptionID    int64
	Name        string
	ModuleValue string
	Hidden      bool
	Sort        int32
	Prices      []Price `db:"-"`
}

// Addon is an optional extra for a service.
type Addon struct {
	ID          int64
	Name        string
	Description string
	Products    []int64
	Module      string
	Taxable     bool
	AutoSetup   string
	Hidden      bool
	Retired     bool
}

// TLD is a domain extension on sale.
type TLD struct {
	TLD           string `db:"tld"`
	Registrar     string
	EPPRequired   bool `db:"epp_required"`
	IDProtection  bool `db:"id_protection"`
	DNSManagement bool `db:"dns_management"`
	GraceDays     int32
	Sort          int32
}

// TLDPrice is the price of a TLD for a number of years. Nil means not
// offered.
type TLDPrice struct {
	TLD      string `db:"tld"`
	Currency string
	Years    int16
	Register *money.Amount
	Transfer *money.Amount
	Renew    *money.Amount
}

// Promotion is a discount code.
type Promotion struct {
	ID             int64
	Code           string
	Kind           billing.PromoKind
	Value          int64
	Currency       *string
	Recurring      bool
	RecurFor       int32
	Products       []int64
	Cycles         []string
	StartDate      date.Date
	EndDate        date.Date
	MaxUses        int32
	Uses           int32
	OncePerClient  bool
	NewClientsOnly bool
	Notes          string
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
	ID      int64
	Level   int16
	Name    string
	Country string
	State   string
	Rate    int32
}

// Order groups what a client bought at once.
type Order struct {
	ID        int64
	ClientID  int64
	Number    string
	Status    string
	InvoiceID *int64
	PromoCode string
	Currency  string
	Total     money.Amount
	IP        string `db:"ip"`
	Notes     string
	CreatedAt time.Time
}

// Service is a product instance owned by a client ("hosting account").
type Service struct {
	ID              int64
	ClientID        int64
	OrderID         *int64
	ProductID       int64
	ServerID        *int64
	Domain          string
	Username        string
	Password        []byte `json:"-"`
	DedicatedIP     string `db:"dedicated_ip"`
	Status          string
	Cycle           billing.Cycle
	Currency        string
	FirstAmount     money.Amount
	RecurringAmount money.Amount
	PromoID         *int64
	PromoRenewals   int32
	AnchorDay       int16
	RegisteredOn    date.Date
	NextDue         date.Date
	NextInvoice     date.Date
	TerminatedOn    date.Date
	SuspendReason   string
	OverdueExempt   bool
	Config          map[string]int64  // option id -> value id (select/toggle) or quantity
	ModuleData      map[string]string `json:"-"`
	Notes           string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

// ServiceAddon is an addon attached to a service.
type ServiceAddon struct {
	ID              int64
	ServiceID       int64
	AddonID         *int64
	OrderID         *int64
	Name            string
	Status          string
	Cycle           billing.Cycle
	Currency        string
	FirstAmount     money.Amount
	RecurringAmount money.Amount
	Taxable         bool
	AnchorDay       int16
	RegisteredOn    date.Date
	NextDue         date.Date
	NextInvoice     date.Date
	CreatedAt       time.Time
}

// Domain is a registered or transferred domain name.
type Domain struct {
	ID              int64
	ClientID        int64
	OrderID         *int64
	Name            string
	Registrar       string
	Kind            string
	Status          string
	Years           int16
	Currency        string
	FirstAmount     money.Amount
	RecurringAmount money.Amount
	RegisteredOn    date.Date
	ExpiresOn       date.Date
	NextDue         date.Date
	NextInvoice     date.Date
	AutoRenew       bool
	IDProtection    bool   `db:"id_protection"`
	DNSManagement   bool   `db:"dns_management"`
	EPPCode         []byte `json:"-" db:"epp_code"`
	Nameservers     []string
	Notes           string
	CreatedAt       time.Time
	SyncedAt        *time.Time
}

// Invoice is a bill.
type Invoice struct {
	ID            int64
	ClientID      int64
	Number        *string
	Status        string
	Currency      string
	IssuedOn      date.Date
	DueOn         date.Date
	PaidAt        *time.Time
	Subtotal      money.Amount
	Tax1          money.Amount
	Tax2          money.Amount
	Tax1Name      string
	Tax2Name      string
	Tax1Rate      int32
	Tax2Rate      int32
	TaxCompound   bool
	TaxInclusive  bool
	Total         money.Amount
	Credit        money.Amount
	Paid          money.Amount
	Gateway       string
	Notes         string
	RemindersSent int16
	LateFeeAdded  bool
	CreatedAt     time.Time
	UpdatedAt     time.Time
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
	ID          int64
	InvoiceID   int64
	Kind        string
	RelID       *int64
	Description string
	Amount      money.Amount
	Taxable     bool
	PeriodStart date.Date
	PeriodEnd   date.Date
	Sort        int32
}

// Transaction is a money movement through a gateway (or manual entry).
type Transaction struct {
	ID          int64
	ClientID    int64
	InvoiceID   *int64
	Gateway     string
	GatewayRef  string
	Currency    string
	AmountIn    money.Amount
	AmountOut   money.Amount
	Fees        money.Amount
	RefundOf    *int64
	Description string
	CreatedAt   time.Time
}

// PayMethod is a stored gateway token.
type PayMethod struct {
	ID        int64
	ClientID  int64
	Gateway   string
	Token     string `json:"-"`
	Label     string
	Expires   string
	IsDefault bool
	CreatedAt time.Time
}

// Quote is a proposal that can become an invoice.
type Quote struct {
	ID         int64
	ClientID   int64
	Subject    string
	Stage      string
	Currency   string
	ValidUntil date.Date
	Notes      string
	InvoiceID  *int64
	CreatedAt  time.Time
}

// QuoteItem is a line of a quote.
type QuoteItem struct {
	ID          int64
	QuoteID     int64
	Description string
	Quantity    int32
	UnitPrice   money.Amount
	Discount    int32
	Taxable     bool
	Sort        int32
}

// Upgrade is a pending or applied plan change.
type Upgrade struct {
	ID           int64
	ServiceID    int64
	NewProductID int64
	NewCycle     billing.Cycle
	NewConfig    map[string]int64
	NewRecurring money.Amount
	Amount       money.Amount
	Applied      bool
	CreatedAt    time.Time
}

// CancelRequest is a client's request to end a service.
type CancelRequest struct {
	ID        int64
	ServiceID int64
	Kind      string
	Reason    string
	Done      bool
	CreatedAt time.Time
}

// Affiliate is a client who earns commission on referrals.
type Affiliate struct {
	ID             int64
	ClientID       int64
	Code           string
	CommissionKind string
	Commission     int64
	Recurring      bool
	Balance        money.Amount
	Pending        money.Amount
	Withdrawn      money.Amount
	Visitors       int64
	CreatedAt      time.Time
}

// Department is a support queue.
type Department struct {
	ID          int64
	Name        string
	Email       string
	Description string
	ClientsOnly bool
	Hidden      bool
	Sort        int32
}

// Ticket is a support conversation.
type Ticket struct {
	ID           int64
	Mask         string
	AccessKey    string `json:"-"`
	DepartmentID int64
	ClientID     *int64
	ContactID    *int64
	ServiceID    *int64
	Name         string
	Email        string
	CC           []string `db:"cc"`
	Subject      string
	Status       string
	Priority     string
	AssignedTo   *int64
	Flagged      bool
	LastReplyAt  time.Time
	CreatedAt    time.Time
}

// TicketReply is one message in a ticket.
type TicketReply struct {
	ID        int64
	TicketID  int64
	AdminID   *int64
	ClientID  *int64
	ContactID *int64
	Name      string
	Email     string
	Message   string
	Internal  bool
	Rating    *int16
	CreatedAt time.Time
}

// Attachment is a file uploaded to a ticket.
type Attachment struct {
	ID        int64
	TicketID  int64
	ReplyID   *int64
	Filename  string
	Mime      string
	Size      int64
	SHA256    []byte `db:"sha256"`
	StoredAs  string
	CreatedAt time.Time
}

// PredefinedReply is a canned support answer.
type PredefinedReply struct {
	ID      int64
	Name    string
	Message string
}

// Announcement is news shown in the client area.
type Announcement struct {
	ID          int64
	Title       string
	Body        string
	Published   bool
	PublishedAt time.Time
}

// KBCategory is a knowledgebase section.
type KBCategory struct {
	ID     int64
	Parent *int64
	Name   string
	Hidden bool
	Sort   int32
}

// KBArticle is a knowledgebase article.
type KBArticle struct {
	ID         int64
	CategoryID int64
	Title      string
	Body       string
	Tags       []string
	Views      int64
	Useful     int64
	Hidden     bool
	UpdatedAt  time.Time
}

// NetworkIssue is an outage or maintenance notice.
type NetworkIssue struct {
	ID       int64
	Title    string
	Body     string
	Kind     string
	ServerID *int64
	Priority string
	Status   string
	StartsAt time.Time
	EndsAt   *time.Time
}

// EmailTemplate is an editable message template.
type EmailTemplate struct {
	Name     string
	Kind     string
	Subject  string
	Body     string
	Disabled bool
	Custom   bool
}

// EmailLog is a sent (or failed) message.
type EmailLog struct {
	ID        int64
	ClientID  *int64
	Recipient string
	Subject   string
	Body      string
	Error     string
	CreatedAt time.Time
}

// Activity is an audit log entry.
type Activity struct {
	ID        int64
	Actor     string
	ClientID  *int64
	Message   string
	IP        string `db:"ip"`
	CreatedAt time.Time
}

// ModuleLog records a call to an external system, for debugging.
type ModuleLog struct {
	ID        int64
	Module    string
	Action    string
	Request   string
	Response  string
	Error     string
	CreatedAt time.Time
}
