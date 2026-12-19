package secret

import (
	"errors"
	"testing"
)

func TestRoundTrip(t *testing.T) {
	b, err := FromBase64(GenerateKey())
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"", "hunter2", "ünïcødé ✓"} {
		got, err := b.Open(b.Seal(s))
		if err != nil || got != s {
			t.Errorf("round trip %q: %q %v", s, got, err)
		}
		got, err = b.OpenString(b.SealString(s))
		if err != nil || got != s {
			t.Errorf("string round trip %q: %q %v", s, got, err)
		}
	}
	other, _ := FromBase64(GenerateKey())
	if _, err := other.Open(b.Seal("x")); !errors.Is(err, ErrOpen) {
		t.Errorf("wrong key opened: %v", err)
	}
	sealed := b.Seal("x")
	sealed[len(sealed)-1] ^= 1
	if _, err := b.Open(sealed); !errors.Is(err, ErrOpen) {
		t.Error("tampering not detected")
	}
	if _, err := New([]byte("short")); err == nil {
		t.Error("short key accepted")
	}
}
