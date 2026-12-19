package auth

import "slices"

// Perm is an administrator permission.
type Perm string

// Permissions. "all" grants everything and belongs to the full-admin role.
const (
	PermAll           Perm = "all"
	PermClients       Perm = "clients"         // view & edit clients
	PermClientsDelete Perm = "clients.delete"  // close / delete clients
	PermOrders        Perm = "orders"          // view, accept, cancel orders
	PermBilling       Perm = "billing"         // invoices, payments, credit
	PermRefunds       Perm = "billing.refunds" // issue refunds
	PermServices      Perm = "services"        // services, domains, module commands
	PermSupport       Perm = "support"         // tickets
	PermCatalog       Perm = "catalog"         // products, addons, TLDs, promotions
	PermContent       Perm = "content"         // announcements, knowledgebase, network status
	PermReports       Perm = "reports"
	PermSettings      Perm = "settings" // system settings, gateways, servers, templates
	PermAdmins        Perm = "admins"   // admin users, roles, API keys
	PermLogs          Perm = "logs"
)

// AllPerms lists every assignable permission.
var AllPerms = []Perm{PermClients, PermClientsDelete, PermOrders, PermBilling, PermRefunds,
	PermServices, PermSupport, PermCatalog, PermContent, PermReports, PermSettings, PermAdmins, PermLogs}

// Has reports whether granted includes p.
func Has(granted []string, p Perm) bool {
	return slices.Contains(granted, string(PermAll)) || slices.Contains(granted, string(p))
}

// Covers reports whether someone holding granted may hand out wanted:
// nobody can give away more than they have.
func Covers(granted, wanted []string) bool {
	for _, w := range wanted {
		if !Has(granted, Perm(w)) {
			return false
		}
	}
	return true
}

// Contact permissions: what a client's sub-account may do in the client
// area. The account owner can do everything.
const (
	ContactProfile  = "profile"  // account details, contacts, security
	ContactOrders   = "orders"   // place orders
	ContactBilling  = "billing"  // invoices, quotes, payment methods
	ContactServices = "services" // view and manage services
	ContactDomains  = "domains"  // view and manage domains
	ContactSupport  = "support"  // open and read tickets
)

// ContactPerms lists every assignable contact permission.
var ContactPerms = []string{ContactProfile, ContactOrders, ContactBilling, ContactServices, ContactDomains, ContactSupport}

// ContactEmailKinds are the kinds of mail a contact may receive copies of.
var ContactEmailKinds = []string{"general", "invoice", "product", "domain", "support"}
