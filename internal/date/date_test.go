package date

import (
	"encoding/json"
	"testing"
)

func TestAddMonthsAnchored(t *testing.T) {
	d := MustParse("2023-01-31")
	want := []string{"2023-02-28", "2023-03-31", "2023-04-30", "2023-05-31", "2023-06-30",
		"2023-07-31", "2023-08-31", "2023-09-30", "2023-10-31", "2023-11-30", "2023-12-31", "2024-01-31", "2024-02-29"}
	cur := d
	for i, w := range want {
		cur = cur.AddMonths(1, 31)
		if cur.String() != w {
			t.Fatalf("step %d: got %s want %s", i+1, cur, w)
		}
	}
	if got := MustParse("2024-02-29").AddMonths(12, 29); got.String() != "2025-02-28" {
		t.Errorf("leap anniversary: %s", got)
	}
	if got := MustParse("2024-03-15").AddMonths(-3, 0); got.String() != "2023-12-15" {
		t.Errorf("negative months: %s", got)
	}
	if got := MustParse("2024-01-10").AddMonths(-13, 0); got.String() != "2022-12-10" {
		t.Errorf("negative year wrap: %s", got)
	}
}

func TestDaysUntilAndCompare(t *testing.T) {
	a, b := MustParse("2024-02-01"), MustParse("2024-03-01")
	if n := a.DaysUntil(b); n != 29 {
		t.Errorf("DaysUntil = %d", n)
	}
	if !a.Before(b) || b.Before(a) || a.Compare(a) != 0 {
		t.Error("compare broken")
	}
	if a.AddDays(29) != b {
		t.Error("AddDays broken")
	}
}

func TestJSON(t *testing.T) {
	var v struct{ D, Z Date }
	if err := json.Unmarshal([]byte(`{"D":"2024-05-06","Z":null}`), &v); err != nil {
		t.Fatal(err)
	}
	out, _ := json.Marshal(v)
	if string(out) != `{"D":"2024-05-06","Z":null}` {
		t.Errorf("got %s", out)
	}
}
