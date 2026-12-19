// Package money implements exact monetary arithmetic.
//
// An Amount is an integer count of a currency's minor unit (cents for USD,
// yen for JPY). Floating point never touches money. The only operation that
// can lose information is division, and every division in this package rounds
// half away from zero ("commercial rounding"), which is what invoices and tax
// authorities expect.
package money

import (
	"errors"
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"
)

// Amount is a quantity of minor currency units.
type Amount int64

// ErrSyntax reports a malformed decimal string.
var ErrSyntax = errors.New("money: invalid amount")

// ErrRange reports an amount that does not fit in an Amount.
var ErrRange = errors.New("money: amount out of range")

var pow10 = [...]int64{1, 10, 100, 1000, 10000, 100000, 1000000}

func scale(decimals int) int64 {
	if decimals < 0 || decimals >= len(pow10) {
		panic("money: unsupported number of decimals: " + strconv.Itoa(decimals))
	}
	return pow10[decimals]
}

// Parse reads a decimal string such as "12.5", "-0.01" or "1,234.00" into an
// Amount with the given number of decimals. More fractional digits than the
// currency has is an error rather than a silent rounding.
func Parse(s string, decimals int) (Amount, error) {
	s = strings.ReplaceAll(strings.TrimSpace(s), ",", "")
	if s == "" {
		return 0, ErrSyntax
	}
	neg := false
	switch s[0] {
	case '-':
		neg, s = true, s[1:]
	case '+':
		s = s[1:]
	}
	whole, frac, _ := strings.Cut(s, ".")
	if whole == "" && frac == "" {
		return 0, ErrSyntax
	}
	if len(frac) > decimals {
		return 0, fmt.Errorf("%w: more than %d decimal places", ErrSyntax, decimals)
	}
	for _, part := range []string{whole, frac} {
		for _, c := range part {
			if c < '0' || c > '9' {
				return 0, ErrSyntax
			}
		}
	}
	var w int64
	if whole != "" {
		var err error
		if w, err = strconv.ParseInt(whole, 10, 64); err != nil {
			return 0, ErrRange
		}
	}
	var f int64
	if frac != "" {
		f, _ = strconv.ParseInt(frac, 10, 64)
		f *= pow10[decimals-len(frac)]
	}
	sc := scale(decimals)
	if w > (math.MaxInt64-f)/sc {
		return 0, ErrRange
	}
	v := w*sc + f
	if neg {
		v = -v
	}
	return Amount(v), nil
}

// MustParse is Parse for constants in tests and defaults; it panics on error.
func MustParse(s string, decimals int) Amount {
	a, err := Parse(s, decimals)
	if err != nil {
		panic(err)
	}
	return a
}

// Format renders a with the given number of decimals and no grouping.
func (a Amount) Format(decimals int) string {
	sc := scale(decimals)
	v := int64(a)
	sign := ""
	if v < 0 {
		sign = "-"
	}
	u := uint64(v)
	if v < 0 {
		u = uint64(-(v + 1)) + 1 // safe for MinInt64
	}
	whole, frac := u/uint64(sc), u%uint64(sc)
	if decimals == 0 {
		return sign + strconv.FormatUint(whole, 10)
	}
	return fmt.Sprintf("%s%d.%0*d", sign, whole, decimals, frac)
}

// String formats with two decimals; use Format for other currencies.
func (a Amount) String() string { return a.Format(2) }

// Neg returns -a.
func (a Amount) Neg() Amount { return -a }

// Abs returns |a|.
func (a Amount) Abs() Amount {
	if a < 0 {
		return -a
	}
	return a
}

// Min returns the smaller of a and b.
func Min(a, b Amount) Amount {
	if a < b {
		return a
	}
	return b
}

// Max returns the larger of a and b.
func Max(a, b Amount) Amount {
	if a > b {
		return a
	}
	return b
}

// MulDiv returns a*num/den rounded half away from zero. It is exact for every
// input: intermediate products are computed in 128 bits when they would
// overflow 64. It panics if den is zero or the result overflows.
func (a Amount) MulDiv(num, den int64) Amount {
	if den == 0 {
		panic("money: division by zero")
	}
	x := int64(a)
	// Fast path: product fits comfortably in an int64.
	if abs64(x) < 1<<31 && abs64(num) < 1<<31 {
		return Amount(divRound(x*num, den))
	}
	p := new(big.Int).Mul(big.NewInt(x), big.NewInt(num))
	d := big.NewInt(den)
	q, r := new(big.Int).QuoRem(p, d, new(big.Int))
	// Round half away from zero: |2r| >= |d| bumps q away from zero.
	r2 := new(big.Int).Abs(r)
	r2.Lsh(r2, 1)
	if r2.Cmp(new(big.Int).Abs(d)) >= 0 {
		if (p.Sign() < 0) != (d.Sign() < 0) {
			q.Sub(q, big.NewInt(1))
		} else {
			q.Add(q, big.NewInt(1))
		}
	}
	if !q.IsInt64() {
		panic(ErrRange)
	}
	return Amount(q.Int64())
}

func divRound(n, d int64) int64 {
	q, r := n/d, n%d
	if 2*abs64(r) >= abs64(d) {
		if (n < 0) != (d < 0) {
			q--
		} else {
			q++
		}
	}
	return q
}

func abs64(x int64) int64 {
	if x < 0 {
		return -x
	}
	return x
}

// Allocate splits a into len(weights) parts proportional to weights such
// that the parts sum to exactly a (largest-remainder method). It is used to
// spread a discount or credit across invoice lines without losing a cent.
func (a Amount) Allocate(weights []int64) []Amount {
	out := make([]Amount, len(weights))
	var total int64
	for _, w := range weights {
		if w < 0 {
			panic("money: negative weight")
		}
		total += w
	}
	if total == 0 {
		return out
	}
	var used Amount
	type rem struct {
		i int
		r int64
	}
	rems := make([]rem, len(weights))
	for i, w := range weights {
		p := new(big.Int).Mul(big.NewInt(int64(a)), big.NewInt(w))
		q, r := new(big.Int).QuoRem(p, big.NewInt(total), new(big.Int))
		out[i] = Amount(q.Int64())
		used += out[i]
		rems[i] = rem{i, abs64(r.Int64())}
	}
	left := a - used
	step := Amount(1)
	if left < 0 {
		step = -1
	}
	// Hand out the leftover units to the largest remainders; ties go to the
	// earliest line so the result is deterministic.
	for left != 0 {
		best := -1
		for j := range rems {
			if rems[j].r >= 0 && (best < 0 || rems[j].r > rems[best].r) {
				best = j
			}
		}
		out[rems[best].i] += step
		rems[best].r = -1
		left -= step
	}
	return out
}
