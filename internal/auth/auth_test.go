package auth

import (
	"errors"
	"testing"
	"time"

	"github.com/pquerna/otp/totp"
)

func TestPassword(t *testing.T) {
	h, err := HashPassword("correct horse battery")
	if err != nil {
		t.Fatal(err)
	}
	if err := VerifyPassword(h, "correct horse battery"); err != nil {
		t.Errorf("verify: %v", err)
	}
	if err := VerifyPassword(h, "wrong"); !errors.Is(err, ErrMismatch) {
		t.Errorf("wrong password: %v", err)
	}
	if err := VerifyPassword("", "x"); !errors.Is(err, ErrMismatch) {
		t.Errorf("empty hash: %v", err)
	}
	if NeedsRehash(h) {
		t.Error("fresh hash needs rehash")
	}
	if CheckNewPassword("short") == nil || CheckNewPassword("long enough pw") != nil {
		t.Error("CheckNewPassword")
	}
}

func TestTOTP(t *testing.T) {
	url, err := NewTOTP("WHM", "a@example.com")
	if err != nil {
		t.Fatal(err)
	}
	sec, err := TOTPSecret(url)
	if err != nil || sec == "" {
		t.Fatalf("TOTPSecret = %q, %v", sec, err)
	}
	if img, err := TOTPImage(url); err != nil || len(img) == 0 {
		t.Errorf("TOTPImage: %v", err)
	}
	code, _ := totp.GenerateCode(sec, time.Now().UTC())
	if !CheckTOTP(sec, code) {
		t.Error("valid code rejected")
	}
	if CheckTOTP(sec, "000000") && code != "000000" {
		t.Error("bad code accepted")
	}
}

func TestTokenAndRandom(t *testing.T) {
	tok, dig := Token()
	if len(tok) < 40 || string(Digest(tok)) != string(dig) {
		t.Error("token digest")
	}
	s := RandomString(1000, "ab")
	for _, c := range s {
		if c != 'a' && c != 'b' {
			t.Fatal("alphabet violated")
		}
	}
	if Has([]string{"billing"}, PermSupport) || !Has([]string{"all"}, PermSupport) {
		t.Error("Has")
	}
}
