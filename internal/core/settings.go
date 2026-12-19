package core

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/store"
)

// Settings are the operator's business rules, edited in the admin area and
// stored as one JSON document. Adding a field needs no migration: missing
// fields take their value from DefaultSettings.
type Settings struct {
	CompanyName    string
	CompanyEmail   string // From/Reply-To for client mail; also receives admin notices
	CompanyAddress string // multi-line, printed on invoices
	CompanyTaxID   string
	Timezone       string // IANA name; billing days are counted here
	SystemURL      string // overrides WHM_BASE_URL in client-facing links when set
	TermsURL       string

	InvoicePrefix         string
	InvoiceDaysBefore     int   // raise renewal invoices this many days before due
	ReminderDaysBefore    int   // send a payment reminder this many days before due; 0 = off
	OverdueNoticeDays     []int // send overdue notices this many days after due
	AutoApplyCredit       bool
	AutoChargeDaysBefore  int // charge stored cards this many days before due (0 = on the due date)
	LateFeeDays           int // add a late fee this many days after due; 0 = off
	LateFeePercent        bool
	LateFee               int64 // minor units, or rate in 1/100000 when LateFeePercent
	AutoSuspend           bool
	SuspendDays           int
	AutoUnsuspend         bool
	AutoTerminate         bool
	TerminateDays         int
	CancelUnpaidOrderDays int // cancel pending orders whose invoice is unpaid this long; 0 = off
	CreditOnDowngrade     bool
	OrderAutoAccept       bool // accept orders automatically once paid

	TaxEnabled   bool
	TaxInclusive bool
	TaxCompound  bool
	TaxDomains   bool
	TaxLateFees  bool

	AllowRegistration        bool
	RequireEmailVerification bool
	ClientCanCancel          bool

	AffiliatesEnabled     bool
	AffiliatePercent      bool
	AffiliateCommission   int64 // rate in 1/100000 or minor units
	AffiliateMaturityDays int
	AffiliatePayoutMin    money.Amount

	TicketAutoCloseHours int
	AttachmentTypes      []string // allowed file extensions, lower case, with dot
	AttachmentMaxMB      int

	CronHour        int // local hour of the daily billing run
	DomainSyncHours int // re-check each domain with its registrar this often

	loc *time.Location
}

// DefaultSettings are the settings of a fresh installation.
func DefaultSettings() Settings {
	return Settings{
		CompanyName:           "My Hosting Company",
		Timezone:              "UTC",
		InvoicePrefix:         "INV-",
		InvoiceDaysBefore:     14,
		ReminderDaysBefore:    7,
		OverdueNoticeDays:     []int{1, 3, 7},
		AutoApplyCredit:       true,
		AutoSuspend:           true,
		SuspendDays:           3,
		AutoUnsuspend:         true,
		AutoTerminate:         false,
		TerminateDays:         30,
		CancelUnpaidOrderDays: 0,
		OrderAutoAccept:       true,
		AllowRegistration:     true,
		ClientCanCancel:       true,
		AffiliatePercent:      true,
		AffiliateCommission:   10000,
		AffiliateMaturityDays: 30,
		AffiliatePayoutMin:    2500,
		TicketAutoCloseHours:  72,
		AttachmentTypes:       []string{".jpg", ".jpeg", ".png", ".gif", ".pdf", ".txt", ".log", ".zip"},
		AttachmentMaxMB:       8,
		CronHour:              3,
		DomainSyncHours:       24,
	}
}

// Validate checks settings for consistency and resolves the time zone.
func (s *Settings) Validate() error {
	loc, err := time.LoadLocation(s.Timezone)
	if err != nil {
		return Userf("unknown time zone %q", s.Timezone)
	}
	s.loc = loc
	var errs []error
	nonNeg := map[string]int{"Invoice days before": s.InvoiceDaysBefore, "Reminder days": s.ReminderDaysBefore,
		"Late fee days": s.LateFeeDays, "Suspend days": s.SuspendDays, "Terminate days": s.TerminateDays,
		"Auto-charge days": s.AutoChargeDaysBefore, "Ticket auto-close hours": s.TicketAutoCloseHours}
	for k, v := range nonNeg {
		if v < 0 || v > 3650 {
			errs = append(errs, Userf("%s must be between 0 and 3650", k))
		}
	}
	if s.AutoTerminate && s.TerminateDays <= s.SuspendDays {
		errs = append(errs, Userf("termination must come after suspension"))
	}
	if s.CronHour < 0 || s.CronHour > 23 {
		errs = append(errs, Userf("cron hour must be 0-23"))
	}
	if s.LateFee < 0 || s.AffiliateCommission < 0 {
		errs = append(errs, Userf("fees and commissions cannot be negative"))
	}
	slices.Sort(s.OverdueNoticeDays)
	s.OverdueNoticeDays = slices.Compact(s.OverdueNoticeDays)
	for i, e := range s.AttachmentTypes {
		e = strings.ToLower(strings.TrimSpace(e))
		if !strings.HasPrefix(e, ".") {
			e = "." + e
		}
		s.AttachmentTypes[i] = e
	}
	return errors.Join(errs...)
}

const settingsKey = "system"

// ReloadSettings reads settings from the database.
func (c *Core) ReloadSettings(ctx context.Context) error {
	s := DefaultSettings()
	raw, err := store.GetSetting(ctx, c.DB, settingsKey)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	if err == nil {
		if err := json.Unmarshal([]byte(raw), &s); err != nil {
			return fmt.Errorf("core: settings: %w", err)
		}
	}
	if err := s.Validate(); err != nil {
		return fmt.Errorf("core: stored settings invalid: %w", err)
	}
	c.settings.Store(&s)
	return nil
}

// SaveSettings validates and stores s.
func (c *Core) SaveSettings(ctx context.Context, a Actor, s Settings) error {
	if err := s.Validate(); err != nil {
		return err
	}
	b, err := json.Marshal(s)
	if err != nil {
		return err
	}
	err = c.tx(ctx, func(tx db.Tx) error {
		if err := store.PutSetting(ctx, tx, settingsKey, string(b)); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, 0, "Updated system settings")
	})
	if err != nil {
		return err
	}
	c.settings.Store(&s)
	return nil
}

// PluginState is the stored configuration of a gateway or registrar.
type PluginState struct {
	Enabled bool
	Config  plugin.Config // secrets sealed with the Box
}

func pluginKey(kind, name string) string { return kind + ":" + name }

// PluginConfig returns a plugin's configuration with secrets opened.
func (c *Core) PluginConfig(ctx context.Context, q db.Q, kind, name string, fields []plugin.Field) (PluginState, error) {
	var st PluginState
	raw, err := store.GetSetting(ctx, q, pluginKey(kind, name))
	if errors.Is(err, store.ErrNotFound) {
		return PluginState{Config: plugin.Config{}}, nil
	}
	if err != nil {
		return st, err
	}
	if err := json.Unmarshal([]byte(raw), &st); err != nil {
		return st, err
	}
	if st.Config == nil {
		st.Config = plugin.Config{}
	}
	for _, f := range fields {
		if f.Kind == plugin.Password && st.Config[f.Key] != "" {
			v, err := c.Box.OpenString(st.Config[f.Key])
			if err != nil {
				return st, fmt.Errorf("core: %s %s: %w", kind, name, err)
			}
			st.Config[f.Key] = v
		}
	}
	return st, nil
}

// SavePluginConfig stores a plugin's configuration. Password fields left
// empty keep their stored value, so forms never need to echo secrets.
func (c *Core) SavePluginConfig(ctx context.Context, a Actor, kind, name string, fields []plugin.Field, st PluginState) error {
	old, err := c.PluginConfig(ctx, c.DB, kind, name, fields)
	if err != nil {
		return err
	}
	cfg := plugin.Config{}
	for _, f := range fields {
		v := st.Config[f.Key]
		if f.Kind == plugin.Password && v == "" {
			v = old.Config[f.Key]
		}
		cfg[f.Key] = v
	}
	if st.Enabled {
		if _, err := plugin.Validate(fields, cfg); err != nil {
			return Userf("%v", err)
		}
	}
	for _, f := range fields {
		if f.Kind == plugin.Password {
			cfg[f.Key] = c.Box.SealString(cfg[f.Key])
		}
	}
	b, err := json.Marshal(PluginState{Enabled: st.Enabled, Config: cfg})
	if err != nil {
		return err
	}
	return c.tx(ctx, func(tx db.Tx) error {
		if err := store.PutSetting(ctx, tx, pluginKey(kind, name), string(b)); err != nil {
			return err
		}
		return c.audit(ctx, tx, a, 0, "Updated %s %s configuration", kind, name)
	})
}
