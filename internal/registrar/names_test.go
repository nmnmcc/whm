package registrar

import (
	"strings"
	"testing"
)

func TestCheckName(t *testing.T) {
	long := strings.Repeat("a", 63)
	tests := []struct {
		name string
		ok   bool
	}{
		{"example.com", true},
		{"example.co.uk", true},
		{"a.io", true},
		{"xn--bcher-kva.de", true},
		{"my-site9.net", true},
		{"9.example.com", true},
		{long + ".com", true},
		{strings.Repeat(long+".", 3) + strings.Repeat("a", 61), true}, // 253 bytes

		{"", false},
		{"com", false},
		{"Example.com", false},
		{"example.com.", false},
		{".example.com", false},
		{"example..com", false},
		{"-example.com", false},
		{"example-.com", false},
		{"exa_mple.com", false},
		{"exa mple.com", false},
		{"exämple.com", false},
		{"example.com/x", false},
		{"example.com?a=b", false},
		{"example.com&key=x", false},
		{long + "a.com", false},
		{strings.Repeat(long+".", 3) + strings.Repeat("a", 62), false}, // 254 bytes
		{"192.168.0.1", false},
	}
	for _, tt := range tests {
		err := CheckName(tt.name)
		if (err == nil) != tt.ok {
			t.Errorf("CheckName(%q) = %v, want ok=%v", tt.name, err, tt.ok)
		}
	}
}

func TestSplit(t *testing.T) {
	tests := []struct {
		name, sld, tld string
	}{
		{"example.com", "example", "com"},
		{"example.co.uk", "example", "co.uk"},
		{"xn--bcher-kva.com.br", "xn--bcher-kva", "com.br"},
	}
	for _, tt := range tests {
		sld, tld, err := Split(tt.name)
		if err != nil || sld != tt.sld || tld != tt.tld {
			t.Errorf("Split(%q) = %q, %q, %v; want %q, %q", tt.name, sld, tld, err, tt.sld, tt.tld)
		}
	}
	if _, _, err := Split("Example.com"); err == nil {
		t.Error("Split accepted an invalid name")
	}
}
