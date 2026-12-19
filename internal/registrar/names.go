package registrar

import (
	"errors"
	"fmt"
	"strings"
)

// CheckName reports whether name is a domain or host name in the canonical
// form every registrar integration expects: lower case ASCII (an
// internationalised name in its punycode "xn--" form), no trailing dot, at
// least two labels, each of 1 to 63 bytes drawn from [a-z0-9-] and neither
// beginning nor ending with a hyphen, and at most 253 bytes in all. The last
// label may not be all digits, so a dotted-quad IP address is not taken for
// a name.
//
// Names reach registrar APIs from client input; checking them here, before
// any request is built, means a malformed name fails with a clear message
// instead of a registrar-specific one, or worse, a different request.
func CheckName(name string) error {
	if err := checkName(name); err != nil {
		return fmt.Errorf("registrar: invalid name %q: %w", name, err)
	}
	return nil
}

func checkName(name string) error {
	if name == "" {
		return errors.New("empty")
	}
	if len(name) > 253 {
		return errors.New("longer than 253 bytes")
	}
	labels := strings.Split(name, ".")
	if len(labels) < 2 {
		return errors.New("needs at least two labels")
	}
	for _, l := range labels {
		if err := checkLabel(l); err != nil {
			return err
		}
	}
	if strings.Trim(labels[len(labels)-1], "0123456789") == "" {
		return errors.New("top-level label is numeric")
	}
	return nil
}

func checkLabel(l string) error {
	switch {
	case l == "":
		return errors.New("empty label")
	case len(l) > 63:
		return fmt.Errorf("label %q is longer than 63 bytes", l)
	case l[0] == '-' || l[len(l)-1] == '-':
		return fmt.Errorf("label %q begins or ends with a hyphen", l)
	}
	for i := 0; i < len(l); i++ {
		c := l[i]
		switch {
		case 'a' <= c && c <= 'z', '0' <= c && c <= '9', c == '-':
		default:
			return fmt.Errorf("label %q contains %q (want lower-case a-z, 0-9, hyphen)", l, c)
		}
	}
	return nil
}

// Split checks name and splits it at its first dot into the second-level
// label and the rest, which registrar APIs call the SLD and TLD:
// "example.co.uk" splits into "example" and "co.uk".
//
// Split does not consult the public suffix list. It relies on the caller
// passing a registrable domain, never a host beneath one: "www.example.com"
// would split into "www" and "example.com".
func Split(name string) (sld, tld string, err error) {
	if err := CheckName(name); err != nil {
		return "", "", err
	}
	sld, tld, _ = strings.Cut(name, ".")
	return sld, tld, nil
}
