package money

import (
	"math"
	"testing"
)

func TestParseFormat(t *testing.T) {
	cases := []struct {
		in   string
		dec  int
		want Amount
		out  string
	}{
		{"0", 2, 0, "0.00"},
		{"12.5", 2, 1250, "12.50"},
		{"-0.01", 2, -1, "-0.01"},
		{"1,234.56", 2, 123456, "1234.56"},
		{".5", 2, 50, "0.50"},
		{"7.", 2, 700, "7.00"},
		{"100", 0, 100, "100"},
		{"+3.125", 3, 3125, "3.125"},
	}
	for _, c := range cases {
		got, err := Parse(c.in, c.dec)
		if err != nil || got != c.want {
			t.Errorf("Parse(%q,%d) = %d, %v; want %d", c.in, c.dec, got, err, c.want)
			continue
		}
		if s := got.Format(c.dec); s != c.out {
			t.Errorf("Format(%d) = %q; want %q", got, s, c.out)
		}
	}
	for _, bad := range []string{"", "-", ".", "1.234", "1e3", "abc", "1.2.3", "--1", "99999999999999999999"} {
		if _, err := Parse(bad, 2); err == nil {
			t.Errorf("Parse(%q) succeeded; want error", bad)
		}
	}
	if s := Amount(math.MinInt64).Format(2); s != "-92233720368547758.08" {
		t.Errorf("MinInt64 format = %s", s)
	}
}

func TestMulDiv(t *testing.T) {
	cases := []struct {
		a        Amount
		num, den int64
		want     Amount
	}{
		{1000, 1, 3, 333},
		{1000, 2, 3, 667},
		{5, 1, 2, 3},   // 2.5 -> 3
		{-5, 1, 2, -3}, // -2.5 -> -3
		{5, -1, 2, -3},
		{4, 1, 2, 2},
		{1999, 20000, 100000, 400}, // 19.99 * 20% = 3.998
		{math.MaxInt64 / 2, 2, 2, math.MaxInt64 / 2},
		{1 << 40, 1 << 40, 1 << 41, 1 << 39},
	}
	for _, c := range cases {
		if got := c.a.MulDiv(c.num, c.den); got != c.want {
			t.Errorf("%d*%d/%d = %d; want %d", c.a, c.num, c.den, got, c.want)
		}
	}
}

func TestAllocate(t *testing.T) {
	cases := []struct {
		a Amount
		w []int64
	}{
		{100, []int64{1, 1, 1}},
		{-100, []int64{1, 1, 1}},
		{1, []int64{5, 5}},
		{999, []int64{1000, 2000, 3333}},
		{0, []int64{1, 2}},
		{50, []int64{0, 0}},
	}
	for _, c := range cases {
		parts := c.a.Allocate(c.w)
		var sum Amount
		for _, p := range parts {
			sum += p
		}
		allZero := true
		for _, w := range c.w {
			allZero = allZero && w == 0
		}
		if !allZero && sum != c.a {
			t.Errorf("Allocate(%d,%v) = %v sums to %d", c.a, c.w, parts, sum)
		}
	}
	if got := Amount(100).Allocate([]int64{1, 1, 1}); got[0] != 34 || got[1] != 33 || got[2] != 33 {
		t.Errorf("tie-break not deterministic: %v", got)
	}
}

func FuzzParse(f *testing.F) {
	for _, s := range []string{"1.23", "-0.5", "1,000", ""} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		a, err := Parse(s, 2)
		if err != nil {
			return
		}
		b, err := Parse(a.Format(2), 2)
		if err != nil || a != b {
			t.Fatalf("round trip %q -> %d -> %q -> %d, %v", s, a, a.Format(2), b, err)
		}
	})
}
