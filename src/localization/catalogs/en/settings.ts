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

    invoiceNumbers: {
      label: "Invoice numbers",
      help: "{NUMBER} stands for a number that counts up without gaps, {YEAR}, {MONTH} and {DAY} for the day of the invoice.",
    },
    proformaNumbers: {
      label: "Pro forma invoices",
      help: "If they are on, customers get a pro forma invoice with a number of its own. Once it is paid, it becomes an invoice with the next invoice number and the date of the payment.",
    },
    creditNoteNumbers: {
      label: "Credit note numbers",
      help: "A credit note takes back an invoice or a part of it. Issued invoices themselves never change.",
    },
    debitNoteNumbers: {
      label: "Debit note numbers",
      help: "A debit note adds something to an invoice, such as a late fee.",
    },
    invoiceDaysBefore: {
      label: "Invoice in advance (days)",
      help: "How many days before the due date a renewal is invoiced.",
    },
    invoiceDaysFor: {
      label: "Invoice in advance, by cycle",
      help: "Leave a field empty to use the number of days above. Customers who pay yearly often want more time.",
    },
    onlyOneUnpaid: {
      label: "One unpaid invoice at a time",
      help: "A service is not invoiced again while an earlier invoice for it is unpaid. What was missed follows one period a day. Otherwise, each period is invoiced when it is due.",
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
    creditMinimum: {
      label: "Smallest purchase of credit",
      help: "The least that a customer can add at once, in the default currency. Leave it empty for no limit.",
    },
    creditMaximum: {
      label: "Largest purchase of credit",
      help: "The most that a customer can add at once, in the default currency. Leave it empty for no limit.",
    },
    creditLimit: {
      label: "Highest credit that can be bought up to",
      help: "Customers can add credit only as long as they have less than this. Refunds and overpayments count, but are never refused. Leave it empty for no limit.",
    },
    creditNeedsOrder: {
      label: "Only customers with an active order can add credit",
      help: "This keeps strangers from trying stolen cards with it.",
    },
    groupLines: {
      label: "Group lines that are alike",
      help: "An invoice says “5 × Web hosting” instead of five lines. You can switch it off for a customer or a group.",
    },
    jointPayments: {
      label: "Let customers pay several invoices at once",
      help: "They choose unpaid invoices and pay the sum once. Each invoice stays and gets its part. Staff can ask for it in any case.",
    },
    chargeDaysBefore: {
      label: "Charge in advance (days)",
      help: "How many days before the due date a saved payment method is charged. With 0, it is charged on the due date.",
    },
    lateFee: {
      label: "Late fee",
      help: "Added once to an invoice that stays unpaid: a percentage of its total, or a fixed amount in the default currency.",
    },
    cancelInvoicesAfter: {
      label: "Cancel unpaid invoices (days)",
      help: "How many days after the due date an invoice is cancelled if nothing was paid for it. Invoices for services and domains that still exist stay. Leave it empty to keep all of them.",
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
