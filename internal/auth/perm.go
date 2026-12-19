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
