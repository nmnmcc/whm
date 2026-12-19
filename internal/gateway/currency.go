package gateway

import (
	"errors"
	"fmt"
	"strings"
)

// ErrMismatch reports that a processor described a payment that differs from
// the one this system asked for: another invoice, amount or currency.
var ErrMismatch = errors.New("gateway: payment does not match invoice")

// ErrPending reports that the processor accepted an operation but has not
// settled it yet. Nothing must be recorded now; a webhook reports the final
// outcome.
var ErrPending = errors.New("gateway: operation pending at processor")

// ErrInvalid reports a malformed invoice, token or reference handed to a
// gateway, or malformed data received from a processor.
var ErrInvalid = errors.New("gateway: invalid request")

// Currencies whose minor unit is not the cent, per ISO 4217. Every other
// well-formed code is taken to have two decimals.
var decimals = map[string]int{
	"BIF": 0, "CLP": 0, "DJF": 0, "GNF": 0, "ISK": 0, "JPY": 0, "KMF": 0,
	"KRW": 0, "PYG": 0, "RWF": 0, "UGX": 0, "UYI": 0, "VND": 0, "VUV": 0,
	"XAF": 0, "XOF": 0, "XPF": 0,
	"BHD": 3, "IQD": 3, "JOD": 3, "KWD": 3, "LYD": 3, "OMR": 3, "TND": 3,
	"CLF": 4, "UYW": 4,
}

// Decimals returns the number of minor-unit digits of an ISO 4217 currency
// code, case-insensitively. Unknown codes are assumed to have two.
func Decimals(currency string) int {
	if d, ok := decimals[strings.ToUpper(currency)]; ok {
		return d
	}
	return 2
}

// ValidCurrency reports whether s has the shape of an ISO 4217 code: three
// ASCII letters, in either case.
func ValidCurrency(s string) bool {
	if len(s) != 3 {
		return false
	}
	for i := 0; i < 3; i++ {
		c := s[i] | 0x20 // fold to lower case
		if c < 'a' || c > 'z' {
			return false
		}
	}
	return true
}

// SameCurrency reports whether a and b name the same currency.
func SameCurrency(a, b string) bool { return ValidCurrency(a) && strings.EqualFold(a, b) }

// Check validates an invoice before money is requested for it: a positive
// balance, a well-formed currency and a number of decimals that agrees with
// ISO 4217, so that minor units mean the same thing here and at the
// processor. A disagreement would scale the charge by a power of ten.
func (inv Invoice) Check() error {
	switch {
	case inv.ID <= 0:
		return fmt.Errorf("%w: invoice has no id", ErrInvalid)
	case inv.Balance <= 0:
		return fmt.Errorf("%w: invoice %d has nothing to pay", ErrInvalid, inv.ID)
	case !ValidCurrency(inv.Currency):
		return fmt.Errorf("%w: invoice %d has malformed currency %q", ErrInvalid, inv.ID, inv.Currency)
	case inv.Decimals != Decimals(inv.Currency):
		return fmt.Errorf("%w: invoice %d: %s has %d decimals, not %d",
			ErrInvalid, inv.ID, strings.ToUpper(inv.Currency), Decimals(inv.Currency), inv.Decimals)
	}
	return nil
}
