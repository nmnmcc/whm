import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Company",
    invoices: "Invoices",
    services: "Orders and services",
    taxes: "Taxes",
    accounts: "Accounts",
    affiliates: "Affiliates",
    support: "Support",
    mails: "Mails",
    automation: "Automation",
  },
  setting: {
    companyName: { label: "Company name", help: "Appears on invoices, in mails and at the top of every page." },
    companyEmail: {
      label: "Company e-mail address",
      help: "Receives replies from customers, and notices for the staff that nobody else would get.",
    },
    companyAddress: {
      label: "Company address",
      help: "Printed line by line on invoices and at the end of every e-mail.",
    },
    companyTaxId: { label: "Tax number", help: "Printed on invoices. Leave it empty if you have none." },
    companyCountry: { label: "Country or region", help: "Addresses there are written without its name." },
    language: {
      label: "Default language",
      help: "For visitors whose language is not available, for texts without a translation, and for the log.",
    },
    footerLinks: {
      label: "Links at the bottom of every page",
      help: "Such as a legal notice where the law requires one.",
    },
    timeZone: { label: "Time zone", help: "Decides when a day begins and when something is due." },
    termsUrl: { label: "Terms of service", help: "Address of the page that customers agree to when they order." },

    invoicePrefix: { label: "Invoice number prefix", help: "Followed by a number that counts up without gaps." },
    invoiceDaysBefore: {
      label: "Invoice in advance (days)",
      help: "How many days before the due date a renewal is invoiced.",
    },
    billOnRegistrationDay: {
      label: "Bill on the day of registration",
      help: "Each customer pays for everything on the day of the month on which they have registered. This goes before the billing day of a product, and does not apply to domains and add-ons.",
    },
    renewAhead: {
      label: "Customers can renew early",
      help: "Customers can pay for the next period of a service before you send the invoice for it. This is not possible while an invoice for the service is open or its cancellation is requested.",
    },
    renewAheadDays: {
      label: "How early customers can renew (days before the next due date)",
      help: "For each billing cycle. 0 means that services with this cycle cannot be renewed early. A product can have limits of its own.",
    },
    remindDaysBefore: {
      label: "Payment reminder (days)",
      help: "How many days before the due date a reminder is sent for an unpaid invoice. Leave it empty to send none.",
    },
    overdueNoticeDays: {
      label: "Overdue notices (days)",
      help: "How many days after the due date notices are sent, such as 1, 3 and 7. Saved payment methods are charged again on these days.",
    },
    applyCredit: {
      label: "Pay with credit",
      help: "New invoices are paid from the customer’s credit as far as it goes.",
    },
    chargeDaysBefore: {
      label: "Charge in advance (days)",
      help: "How many days before the due date a saved payment method is charged. With 0, it is charged on the due date.",
    },
    lateFee: {
      label: "Late fee",
      help: "Added once to an invoice that stays unpaid: a percentage of its total, or a fixed amount in the default currency.",
    },

    suspendAfter: {
      label: "Suspend services (days)",
      help: "How many days after the due date an unpaid service is suspended. Leave it empty to suspend nothing automatically.",
    },
    unsuspendWhenPaid: {
      label: "Reactivate after payment",
      help: "A service that was suspended for late payment is reactivated as soon as it is paid.",
    },
    terminateAfter: {
      label: "Delete services (days)",
      help: "How many days after the due date a suspended service is deleted with all its data. This has to be later than the suspension. Leave it empty to delete nothing automatically.",
    },
    cancelOrdersAfter: {
      label: "Cancel unpaid orders (days)",
      help: "How many days after the due date of its invoice an unpaid order is cancelled. Leave it empty to keep unpaid orders.",
    },
    creditDowngrades: {
      label: "Credit for downgrades",
      help: "Customers who switch to a cheaper plan get the difference for the remaining paid time as credit.",
    },
    acceptPaidOrders: {
      label: "Accept paid orders automatically",
      help: "Otherwise, staff accept every order. Products that are set up once their order is accepted wait for that.",
    },
    checkNewCustomers: {
      label: "Check orders of new customers",
      help: "Orders of customers without a running service wait until staff accept them, even if they are paid. Nothing is set up or registered before.",
    },
    afterOrder: {
      label: "After ordering, show",
      help: "What customers see first. They are only led to the payment provider if they chose one; otherwise they see the invoice.",
    },
    mailFirstInvoice: {
      label: "Mail the first invoice",
      help: "Whether customers get the invoice of their order by mail as well. Without it, they find it on its page and in the confirmation of the order.",
    },
    firstInvoiceDays: {
      label: "Days to pay for an order",
      help: "How many days after the order its invoice is due.",
    },
    cancellation: {
      label: "Customers can cancel services",
      help: "Customers can request the end of a service, either immediately or at the end of the paid period.",
    },

    taxes: { label: "Charge taxes", help: "Taxes are calculated with the tax rules." },
    taxInclusive: {
      label: "Prices include taxes",
      help: "Whoever pays no taxes is charged the price without the tax of your country. If this is off, taxes are added to the prices.",
    },
    taxCompound: {
      label: "Apply the second tax to the first",
      help: "The second tax is calculated on the amount including the first tax.",
    },
    taxPerLine: {
      label: "Round taxes for each line",
      help: "Each tax is rounded for each line and then added up. Otherwise, it is rounded once for the whole invoice.",
    },
    taxDomains: { label: "Tax domains", help: "Registrations, transfers and renewals of domains are taxed." },
    taxLateFees: { label: "Tax late fees", help: "Whether this is required depends on the law that applies to you." },
    taxWrittenLines: {
      label: "Tax lines written by hand",
      help: "Whether a line that you write on an invoice or a quote is taxed at first. You can change it at each line.",
    },

    registration: { label: "Open registration", help: "Otherwise, only staff can create customer accounts." },
    verifyEmail: {
      label: "Require a confirmed e-mail address",
      help: "Customers can order only after opening the link that was sent to their address.",
    },

    affiliates: {
      label: "Affiliate programme",
      help: "Customers earn a commission when someone orders through their link.",
    },
    commission: {
      label: "Commission",
      help: "A percentage of each payment, or a fixed amount in the default currency. Applies to customers who join from now on.",
    },
    commissionMaturesAfter: {
      label: "Waiting period (days)",
      help: "How many days pass before a commission can be paid out. Payments are sometimes refunded in that time.",
    },
    minimumPayout: {
      label: "Minimum payout",
      help: "The balance, in the default currency, from which customers can have their commissions paid out.",
    },

    closeTicketsAfter: {
      label: "Close answered tickets (hours)",
      help: "How many hours after your answer a ticket is closed if the customer does not reply. Leave it empty to keep tickets open.",
    },
    reopenByMail: {
      label: "A mail opens a closed ticket again",
      help: "Otherwise the mail is refused, and its sender is asked to write a new one.",
    },
    copiesByMail: {
      label: "Copies to those whom a mail names in Cc",
      help: "They get all answers in the ticket from then on, and can write to it. Switch this on only if your mail server checks who a message is from.",
    },
    attachmentTypes: {
      label: "Allowed file types",
      help: "Extensions of files that can be attached to tickets, such as .pdf.",
    },
    attachmentMegabytes: { label: "Maximum file size (MB)", help: "Applies to each file attached to a ticket." },

    sendMails: {
      label: "Send mails",
      help: "Otherwise wsctl only writes them down in the log, for example while you are moving your customers here.",
    },
    copyOfAll: {
      label: "Copy of every mail",
      help: "Every mail also goes to this address, and its readers do not see that. Passwords, and links with which someone gets into an account, are left out.",
    },
    staffSender: {
      label: "Sender of mails to your colleagues",
      help: "Otherwise they come from the name of your company.",
    },
    mailHeader: {
      label: "Above every mail",
      help: "Stands above the text of every mail to customers. Addresses of pages become links.",
    },
    mailSignature: {
      label: "Signature",
      help: "Is what {{signature}} becomes in all mails. Without a text it is a short closing with the name of your company.",
    },
    mailFooter: {
      label: "Below every mail",
      help: "Stands below every mail to customers, after the name and the address of your company, such as what the law demands in business letters.",
    },
    dailyHour: {
      label: "Hour of the daily tasks",
      help: "Renewals, reminders, suspensions and the like run once a day from this hour on, in your time zone.",
    },
    syncDomainsEvery: {
      label: "Check domains (hours)",
      help: "How many hours pass before a domain is compared with its registrar again.",
    },
    nameservers: {
      label: "Default name servers",
      help: "For new domains if the customer enters none. If this is empty, the registrar uses its own.",
    },
    keepModuleLogs: {
      label: "Keep the module log (days)",
      help: "How long calls to panels, registrars and payment providers stay in the log.",
    },
    keepIncomingMails: {
      label: "Keep received mails (days)",
      help: "How long the log keeps the mails that people write to the departments. What is in a ticket stays there.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Bank transfer",
  setting: {
    account: "Account",
    apiKey: "API key",
    apiUser: "API user",
    bridge: "Network bridge",
    clientId: "Client ID",
    clientSecret: "Client secret",
    clientIp: "IP address of this server",
    clone: "Virtual machine to clone",
    cloudInit: "Use cloud-init",
    cores: "CPU cores",
    customerId: "Customer ID",
    dedicatedIp: "Dedicated IP address",
    diskGigabytes: "Disk (GB)",
    guest: "Type of guest",
    instructions: "Payment instructions",
    ip: "IP address",
    memoryMegabytes: "Memory (MB)",
    node: "Node",
    package: "Package",
    plan: "Service plan",
    reseller: "Reseller account",
    resellerId: "Reseller ID",
    sandbox: "Test environment",
    saveCards: "Save cards for renewals",
    secret: "Secret",
    secretKey: "Secret key",
    start: "Start after creation",
    storage: "Storage",
    template: "Container template",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook signing secret",
  },
  help: {
    "banktransfer.instructions":
      "Bank, account holder, account number or IBAN, and whatever else is needed for the transfer.",
    "cpanel.dedicatedIp": "Every account gets a free IP address of the server.",
    "cpanel.package":
      "Name of the package in WHM, including the prefix of the reseller if there is one, such as reseller_basic.",
    "cpanel.reseller": "Customers can create and manage accounts of their own.",
    "directadmin.ip": "Leave it empty to use the IP address of the server.",
    "hmrc.clientId":
      "In the HMRC Developer Hub at your application, with the secret. It needs the API “Check a UK VAT number”, version 2.",
    "hmrc.sandbox": "Uses test-api.service.hmrc.gov.uk, which only knows invented numbers.",
    "namecheap.account": "The account in which domains are registered. Leave it empty if it is that of the API user.",
    "namecheap.apiKey": "In your Namecheap account under Profile > Tools > API Access.",
    "namecheap.clientIp": "Public IPv4 address of this server. Add it to the whitelist under API Access as well.",
    "namecheap.sandbox": "Uses sandbox.namecheap.com, which requires a separate account.",
    "namesilo.apiKey": "In your NameSilo account under API Manager. Restrict the key to the IP address of this server.",
    "namesilo.sandbox": "Uses ote.namesilo.com, which requires a separate API key.",
    "paypal.clientId": "In the PayPal Developer Dashboard under Apps & Credentials, together with the secret.",
    "paypal.webhookId":
      "Create a webhook in the same app with the address and the events from above. Then copy its ID.",
    "plesk.ip": "Leave it empty to use the IP address of the server.",
    "proxmox.clone": "The ID of the template that new machines are cloned from.",
    "proxmox.cloudInit": "Only if the template has a cloud-init drive. It sets the user and the password.",
    "proxmox.template": "The volume of the template, such as local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "resellerclub.apiKey":
      "In the ResellerClub control panel under Settings > API. Allow the IP address of this server there as well.",
    "resellerclub.customerId": "The customer at ResellerClub under which all domains are registered.",
    "resellerclub.resellerId": "Shown in your profile in the ResellerClub control panel.",
    "resellerclub.sandbox": "Uses test.httpapi.com, which requires a demo account.",
    "stripe.saveCards": "Customers can save their card at checkout, and renewals are then charged automatically.",
    "stripe.secretKey": "In the Stripe Dashboard under Developers > API keys. It begins with sk_ or rk_.",
    "stripe.webhookSecret":
      "Create a webhook endpoint in the Stripe Dashboard with the address and the events from above. Then copy its signing secret, which begins with whsec_.",
  },
  guest: { lxc: "Container (LXC)", qemu: "Virtual machine (QEMU)" },
};
