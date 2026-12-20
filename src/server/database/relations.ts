/** How records lead to each other when they are read together. */
import { defineRelations } from "drizzle-orm";

import * as schema from "./schema/index.ts";

export const relations = defineRelations(schema, (r) => ({
  admins: {
    role: r.one.roles({ from: r.admins.roleId, to: r.roles.id, optional: false }),
    departments: r.many.departments({
      from: r.admins.id.through(r.adminDepartments.adminId),
      to: r.departments.id.through(r.adminDepartments.departmentId),
    }),
    passkeys: r.many.passkeys(),
  },
  identityProviders: { identities: r.many.identities() },
  identities: {
    provider: r.one.identityProviders({ from: r.identities.providerId, to: r.identityProviders.id, optional: false }),
    user: r.one.users({ from: r.identities.userId, to: r.users.id, optional: false }),
  },
  passkeys: {
    admin: r.one.admins({ from: r.passkeys.adminId, to: r.admins.id }),
    user: r.one.users({ from: r.passkeys.userId, to: r.users.id }),
  },
  apiKeys: { admin: r.one.admins({ from: r.apiKeys.adminId, to: r.admins.id, optional: false }) },
  productGroups: { products: r.many.products() },
  products: {
    group: r.one.productGroups({ from: r.products.groupId, to: r.productGroups.id, optional: false }),
    welcome: r.one.mailTemplates({ from: r.products.welcomeTemplateId, to: r.mailTemplates.id }),
    prices: r.many.prices(),
    upgrades: r.many.products({
      from: r.products.id.through(r.productUpgrades.productId),
      to: r.products.id.through(r.productUpgrades.upgradeId),
    }),
    addons: r.many.addons({
      from: r.products.id.through(r.addonProducts.productId),
      to: r.addons.id.through(r.addonProducts.addonId),
    }),
    optionGroups: r.many.optionGroups({
      from: r.products.id.through(r.optionGroupProducts.productId),
      to: r.optionGroups.id.through(r.optionGroupProducts.groupId),
    }),
  },
  addons: {
    prices: r.many.prices(),
    products: r.many.products(),
  },
  optionGroups: {
    options: r.many.options(),
    products: r.many.products(),
  },
  options: {
    group: r.one.optionGroups({ from: r.options.groupId, to: r.optionGroups.id, optional: false }),
    values: r.many.optionValues(),
  },
  optionValues: {
    option: r.one.options({ from: r.optionValues.optionId, to: r.options.id, optional: false }),
    prices: r.many.prices(),
  },
  prices: {
    product: r.one.products({ from: r.prices.productId, to: r.products.id }),
    addon: r.one.addons({ from: r.prices.addonId, to: r.addons.id }),
    value: r.one.optionValues({ from: r.prices.valueId, to: r.optionValues.id }),
  },
  tlds: { prices: r.many.tldPrices() },
  tldPrices: { extension: r.one.tlds({ from: r.tldPrices.tld, to: r.tlds.tld, optional: false }) },
  promotions: {
    products: r.many.products({
      from: r.promotions.id.through(r.promotionProducts.promotionId),
      to: r.products.id.through(r.promotionProducts.productId),
    }),
  },
  users: {
    owned: r.many.customers(),
    contacts: r.many.contacts(),
    passkeys: r.many.passkeys(),
    identities: r.many.identities(),
  },
  mailTemplates: { files: r.many.templateFiles() },
  templateFiles: {
    template: r.one.mailTemplates({ from: r.templateFiles.templateId, to: r.mailTemplates.id, optional: false }),
  },
  customers: {
    owner: r.one.users({ from: r.customers.ownerId, to: r.users.id, optional: false }),
    group: r.one.customerGroups({ from: r.customers.groupId, to: r.customerGroups.id }),
    money: r.one.currencies({ from: r.customers.currency, to: r.currencies.code, optional: false }),
    contacts: r.many.contacts({ from: r.customers.id, to: r.contacts.customerId }),
    payMethods: r.many.payMethods(),
    services: r.many.services(),
    domains: r.many.domains(),
    orders: r.many.orders(),
    invoices: r.many.invoices(),
    taxIdChecks: r.many.taxIdChecks(),
  },
  taxIdChecks: {
    customer: r.one.customers({ from: r.taxIdChecks.customerId, to: r.customers.id, optional: false }),
  },
  payMethods: {
    customer: r.one.customers({ from: r.payMethods.customerId, to: r.customers.id, optional: false }),
  },
  contacts: {
    customer: r.one.customers({ from: r.contacts.customerId, to: r.customers.id, optional: false }),
    user: r.one.users({ from: r.contacts.userId, to: r.users.id }),
    invitation: r.one.tokens({ from: r.contacts.id, to: r.tokens.contactId }),
  },
  tokens: { contact: r.one.contacts({ from: r.tokens.contactId, to: r.contacts.id }) },
  invoices: {
    customer: r.one.customers({ from: r.invoices.customerId, to: r.customers.id, optional: false }),
    items: r.many.invoiceItems(),
    transactions: r.many.transactions(),
    order: r.one.orders({ from: r.invoices.orderId, to: r.orders.id }),
  },
  invoiceItems: {
    invoice: r.one.invoices({ from: r.invoiceItems.invoiceId, to: r.invoices.id, optional: false }),
    upgrade: r.one.upgrades({ from: r.invoiceItems.upgradeId, to: r.upgrades.id }),
  },
  transactions: {
    invoice: r.one.invoices({ from: r.transactions.invoiceId, to: r.invoices.id, optional: false }),
    refunds: r.many.transactions({ from: r.transactions.id, to: r.transactions.refundOf }),
  },
  creditEntries: { admin: r.one.admins({ from: r.creditEntries.adminId, to: r.admins.id }) },
  activities: {
    /** Who acted is one of these two. */
    admin: r.one.admins({ from: r.activities.actorId, to: r.admins.id }),
    user: r.one.users({ from: r.activities.actorId, to: r.users.id }),
    /** Whom it concerns, and whose account. */
    person: r.one.users({ from: r.activities.userId, to: r.users.id }),
    customer: r.one.customers({ from: r.activities.customerId, to: r.customers.id }),
  },
  orders: {
    customer: r.one.customers({ from: r.orders.customerId, to: r.customers.id, optional: false }),
    invoice: r.one.invoices(),
    promotion: r.one.promotions({ from: r.orders.promotionId, to: r.promotions.id }),
    services: r.many.services(),
    addons: r.many.serviceAddons(),
    domains: r.many.domains(),
  },
  services: {
    customer: r.one.customers({ from: r.services.customerId, to: r.customers.id, optional: false }),
    order: r.one.orders({ from: r.services.orderId, to: r.orders.id }),
    product: r.one.products({ from: r.services.productId, to: r.products.id, optional: false }),
    server: r.one.servers({ from: r.services.serverId, to: r.servers.id }),
    promotion: r.one.promotions({ from: r.services.promotionId, to: r.promotions.id }),
    addons: r.many.serviceAddons(),
    cancelRequests: r.many.cancelRequests(),
    upgrades: r.many.upgrades(),
  },
  upgrades: {
    service: r.one.services({ from: r.upgrades.serviceId, to: r.services.id, optional: false }),
    product: r.one.products({ from: r.upgrades.productId, to: r.products.id, optional: false }),
    lines: r.many.invoiceItems(),
  },
  serviceAddons: {
    service: r.one.services({ from: r.serviceAddons.serviceId, to: r.services.id, optional: false }),
    order: r.one.orders({ from: r.serviceAddons.orderId, to: r.orders.id }),
  },
  cancelRequests: {
    service: r.one.services({ from: r.cancelRequests.serviceId, to: r.services.id, optional: false }),
  },
  domains: {
    customer: r.one.customers({ from: r.domains.customerId, to: r.customers.id, optional: false }),
    order: r.one.orders({ from: r.domains.orderId, to: r.orders.id }),
  },
  quotes: {
    customer: r.one.customers({ from: r.quotes.customerId, to: r.customers.id }),
    money: r.one.currencies({ from: r.quotes.currency, to: r.currencies.code }),
    invoice: r.one.invoices({ from: r.quotes.invoiceId, to: r.invoices.id }),
    items: r.many.quoteItems(),
  },
  quoteItems: { quote: r.one.quotes({ from: r.quoteItems.quoteId, to: r.quotes.id, optional: false }) },
  affiliates: {
    customer: r.one.customers({ from: r.affiliates.customerId, to: r.customers.id, optional: false }),
    referrals: r.many.referrals(),
  },
  referrals: {
    affiliate: r.one.affiliates({ from: r.referrals.affiliateId, to: r.affiliates.id, optional: false }),
    service: r.one.services({ from: r.referrals.serviceId, to: r.services.id, optional: false }),
    commissions: r.many.commissions(),
  },
  commissions: {
    affiliate: r.one.affiliates({ from: r.commissions.affiliateId, to: r.affiliates.id, optional: false }),
    referral: r.one.referrals({ from: r.commissions.referralId, to: r.referrals.id, optional: false }),
    invoice: r.one.invoices({ from: r.commissions.invoiceId, to: r.invoices.id, optional: false }),
  },
  payouts: {
    affiliate: r.one.affiliates({ from: r.payouts.affiliateId, to: r.affiliates.id, optional: false }),
  },
  departments: { admins: r.many.admins() },
  tickets: {
    department: r.one.departments({ from: r.tickets.departmentId, to: r.departments.id, optional: false }),
    customer: r.one.customers({ from: r.tickets.customerId, to: r.customers.id }),
    contact: r.one.contacts({ from: r.tickets.contactId, to: r.contacts.id }),
    service: r.one.services({ from: r.tickets.serviceId, to: r.services.id }),
    assignee: r.one.admins({ from: r.tickets.assigneeId, to: r.admins.id }),
    replies: r.many.ticketReplies(),
  },
  ticketReplies: {
    ticket: r.one.tickets({ from: r.ticketReplies.ticketId, to: r.tickets.id, optional: false }),
    admin: r.one.admins({ from: r.ticketReplies.adminId, to: r.admins.id }),
    contact: r.one.contacts({ from: r.ticketReplies.contactId, to: r.contacts.id }),
    attachments: r.many.attachments(),
    mail: r.one.incomingMails({ from: r.ticketReplies.id, to: r.incomingMails.replyId }),
  },
  incomingMails: { ticket: r.one.tickets({ from: r.incomingMails.ticketId, to: r.tickets.id }) },
  attachments: {
    reply: r.one.ticketReplies({ from: r.attachments.replyId, to: r.ticketReplies.id, optional: false }),
  },
  categories: { articles: r.many.articles() },
  articles: { category: r.one.categories({ from: r.articles.categoryId, to: r.categories.id, optional: false }) },
}));
