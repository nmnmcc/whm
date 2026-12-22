import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Company",
    look: "Look",
    front: "Start page",
    frame: "Menu and foot",
    web: "Search, statistics, scripts",
    documents: "Documents",
    maintenance: "Maintenance",
    invoices: "Invoices",
    services: "Orders and services",
    domains: "Domains",
    taxes: "Taxes",
    accounts: "Accounts",
    security: "Sign-in and security",
    retention: "Data retention",
    affiliates: "Affiliates",
    support: "Support",
    content: "Help, news and network",
    mails: "Mails",
    automation: "Automation",
    projects: "Projects",
    books: "Books",
    einvoicing: "E-invoices",
  },
  setting: {
    companyName: { label: "Company name", help: "Appears on invoices, in mails and at the top of every page." },
    companyEmail: {
      label: "Company e-mail address",
      help: "Receives replies from customers, and notices for the staff that nobody else would get.",
    },
    companyAddress: {
      label: "Company address",
      help: "Printed line by line on invoices and at the end of every e-mail. Addresses in its country are written without the country’s name.",
    },
    companyTaxId: { label: "Tax number", help: "Printed on invoices. Leave it empty if you have none." },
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
    privacyUrl: {
      label: "Address of your privacy policy",
      help: "Stands at the foot of every page, and wherever visitors are asked for their consent.",
    },
    brandColor: {
      label: "Colour",
      help: "All other colours of pages and mails follow from it, so that everything can be read by day and by night.",
    },
    brandPalette: {
      label: "Shades",
      help: "How the other colours are made from it.",
    },
    brandCorners: {
      label: "Corners",
      help: "Of buttons, cards and fields.",
    },
    ownStyles: {
      label: "Style sheet of your own",
      help: "CSS for the pages for customers, which has the last word. Staff never get it, so a mistake locks nobody out.",
    },
    startHeadline: {
      label: "Headline",
      help: "Without one, visitors are welcomed by the name of your company.",
    },
    startText: {
      label: "Text",
      help: "What you want to say first.",
    },
    startParts: {
      label: "What the page has",
      help: "From top to bottom.",
    },
    startPanels: {
      label: "Your panels",
      help: "Why one should come to you, for example, each with a link if you like.",
    },
    menu: {
      label: "Menu",
      help: "What everyone sees at the top of the pages, in this order.",
    },
    socialAccounts: {
      label: "Your accounts elsewhere",
      help: "Each stands as a sign at the foot of every page.",
    },
    pageHeader: {
      label: "Text above every page",
      help: "For customers and visitors, such as news about an offer.",
    },
    pageFooter: {
      label: "Text below every page",
      help: "Above the links at the foot.",
    },
    indexed: {
      label: "Search engines may list the pages",
      help: "Only those that everyone can read. wsctl makes a map of them for search engines.",
    },
    statistics: {
      label: "Statistics",
      help: "A service that counts visits. wsctl writes its script, and tells it of each paid order without saying who ordered.",
    },
    statisticsAsks: {
      label: "Ask visitors first",
      help: "Only those who agree are counted. Leave it on unless the service needs no consent where your customers live.",
    },
    ownScript: {
      label: "A script of another maker",
      help: "Such as that of a chat. It runs on the pages for customers, never on those of staff.",
    },
    websites: {
      label: "Your websites",
      help: "Such as https://example.com, one per line. Their pages may show prices from the store.",
    },
    maintenance: {
      label: "Close the pages for customers",
      help: "Staff who are signed in still see them. The API, mails, jobs and payments go on.",
    },
    maintenanceText: {
      label: "What the pages say then",
      help: "Without a text, wsctl asks everyone to come back later.",
    },
    maintenanceUrl: {
      label: "Send everyone elsewhere",
      help: "An address such as that of your status page. Then nobody sees the text.",
    },
    documentPaper: {
      label: "Paper",
      help: "Of invoices and quotes as PDF.",
    },
    documentLogoWidth: {
      label: "Width of the logo",
      help: "In millimetres, from 10 to 120. A logo that would be higher than 30 becomes narrower.",
    },
    documentHeader: {
      label: "Text at the top",
      help: "Beside the logo, on the first page.",
    },
    documentFooter: {
      label: "Text at the foot",
      help: "On every page, at most eight lines. Such as what the law wants on letters of your company.",
    },
    payTo: {
      label: "Pay to",
      help: "Your bank account, for example. Stands on invoices that are not paid yet.",
    },
    documentFileName: {
      label: "Name of the file",
      help: "{{number}} must be in it. It can also have {{title}}, {{date}} and {{company}}.",
    },
    mailsCarryDocuments: {
      label: "Mails carry the PDF",
      help: "Otherwise they only lead to the page with the invoice or the quote.",
    },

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
    invoiceDaysBefore: { label: "Invoice renewals", help: "So that there is time to pay them." },
    billOnRegistrationDay: {
      label: "Bill on the day of registration",
      help: "Each customer pays for everything on the day of the month on which they have registered. This goes before the billing day of a product, and does not apply to domains and add-ons.",
    },
    renewAhead: {
      label: "Customers can renew early",
      help: "Customers can pay for the next period of a service before you send the invoice for it. This is not possible while an invoice for the service is open or its cancellation is requested.",
    },
    renewAheadDays: {
      label: "How early customers can renew",
      help: "For each billing cycle. 0 means that services with this cycle cannot be renewed early. A product can have limits of its own.",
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
      label: "Remind before the due date",
      help: "A mail reminds of an invoice that is still unpaid.",
    },
    overdueNoticeDays: {
      label: "Overdue notices",
      help: "On each of these days, such as 1, 3 and 7, a notice is sent. Without any day, nothing is sent.",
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
      label: "Credit can be bought up to",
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
    chargeDaysBefore: { label: "Charge saved payment methods", help: "With 0, they are charged on the due date." },
    chargeAgain: {
      label: "Charge again after a decline",
      help: "Counted from the first try. Payment providers count declined tries, so they are not made every day.",
    },
    gatewayChoice: {
      label: "Let customers choose another payment provider for an invoice",
      help: "An invoice of a service or an order is paid through the provider chosen for it. If this is off, customers pay through that one, and only staff can change it.",
    },
    payMethodsRemovable: {
      label: "Let customers remove kept payment methods",
      help: "Otherwise only staff can remove them, so that renewals are charged as agreed. Customers can always add others and choose which one is charged.",
    },
    endingNoticeDay: {
      label: "Tell customers whose card ends this month",
      help: "With a mail for each card, on this day of the month.",
    },
    keepExpiredMethods: {
      label: "Keep cards that have ended",
      help: "Otherwise a card is removed in the month after its last one, here and at the payment provider.",
    },
    lateFee: { label: "Charge a late fee", help: "It is added once to an invoice that stays unpaid." },
    cancelInvoicesAfter: {
      label: "Cancel unpaid invoices",
      help: "If nothing was paid for them. Invoices for services and domains that still exist stay.",
    },

    suspendAfter: { label: "Suspend unpaid services", help: "A suspended service stops working and keeps its data." },
    unsuspendWhenPaid: {
      label: "Reactivate after payment",
      help: "A service that was suspended for late payment is reactivated as soon as it is paid.",
    },
    terminateAfter: {
      label: "Delete services that stay unpaid",
      help: "They are deleted with all their data. This has to be later than the suspension.",
    },
    cancelOrdersAfter: {
      label: "Cancel orders that stay unpaid",
      help: "Otherwise they wait until somebody pays or cancels them.",
    },
    restAfter: {
      label: "Mark customers as inactive (days)",
      help: "How many days after the last sign-in customers count as inactive if nothing runs for them and nothing is open. An order makes them active again. Leave it empty to leave that to staff.",
    },
    creditDowngrades: {
      label: "Credit for downgrades",
      help: "Customers who switch to a cheaper plan get the difference for the remaining paid time as credit.",
    },
    customerActions: {
      label: "What customers may do to their machines",
      help: "Only where the panel of the machine can. Reinstalling deletes everything on it.",
    },
    handWork: {
      label: "Department for work by hand",
      help: "For a product without a panel, wsctl opens a ticket there when a service is to be set up, suspended, reactivated, deleted or changed, unless staff did it themselves. None: nobody is told.",
    },
    accountNames: { label: "How account names are made", help: "Panels that keep their own limits may shorten them." },
    panelPasswordLength: {
      label: "Length of new passwords",
      help: "Of accounts at panels. They have small and capital letters and digits.",
    },
    panelPasswordSigns: {
      label: "With signs in new passwords",
      help: "Such as ! or %. Some panels and programs of customers handle them badly.",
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
      label: "Time to pay for an order",
      help: "How many days after the order its invoice is due.",
    },
    cancellation: {
      label: "Customers can cancel services",
      help: "Customers can request the end of a service, either immediately or at the end of the paid period.",
    },
    panelLinks: {
      label: "Links in the panels of services",
      help: "cPanel shows them in each account, in this order, and they lead to these pages here. If links that sign customers in are allowed, they sign in the owner of the account.",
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

    registration: {
      label: "Who can make an account",
      help: "Staff can always make accounts for customers.",
    },
    verifyEmail: {
      label: "Require a confirmed e-mail address",
      help: "Customers can order only after opening the link that was sent to their address.",
    },
    requiredFields: {
      label: "What customers have to fill in",
      help: "Their name and their e-mail address are always needed. Tax is calculated from the address.",
    },
    lockedFields: {
      label: "What customers cannot change by themselves",
      help: "They can still fill in what is empty. After that, only staff change it.",
    },
    askForConsent: {
      label: "Ask about news and offers when someone registers",
      help: "With a box to tick. Only what people tick themselves is consent.",
    },
    consentText: {
      label: "Words beside the box",
      help: "Say what you send and how often. Without any, wsctl asks in its own words. The history of a customer keeps the words that were there.",
    },
    chooseMails: {
      label: "Customers choose their mails",
      help: "Owners of an account decide what is sent about invoices, services and the rest. Somebody always gets the mails about domains. Mails about passwords and sign-in always go.",
    },
    staffSecondStep: {
      label: "Require two-step sign-in of staff",
      help: "Whoever has not set it up yet, you included, can do nothing else before. API keys keep working.",
    },
    customerSecondStep: {
      label: "Require two-step sign-in of customers",
      help: "Everyone who signs in on the side of customers has to set it up before they get into an account.",
    },
    passwordLength: {
      label: "Characters that a password needs",
      help: "From 12 to 64. It counts for passwords that are chosen from now on.",
    },
    passwordHistory: {
      label: "Earlier passwords to refuse",
      help: "The present one always counts, and so many before it. wsctl keeps only their hashes.",
    },
    askForLeaks: {
      label: "Ask Have I Been Pwned about leaked passwords",
      help: "It knows far more than the list that comes with wsctl. It learns the first five characters of a hash, which many passwords share, and never the password. If it does not answer, wsctl goes by its own list.",
    },
    entryLinks: {
      label: "Links that sign customers in",
      help: "A program of yours, such as a portal, can ask the API for a link with which a customer comes in without a password. Customers can refuse that.",
    },
    phonePin: {
      label: "Telephone PIN",
      help: "Customers see a PIN in their account and say it when they call. Staff enter it on the page of the person, and learn only whether it is right.",
    },
    staffReset: {
      label: "Staff can have a link sent to choose a new password",
      help: "Without it, whoever reads a mailbox does not get in by that alone. A colleague can still send a link, and so can the command line.",
    },
    blockStaffAfter: {
      label: "Failed sign-ins of staff before a pause",
      help: "So many failed attempts from one network within the time of a pause are too many. Leave it empty for no pause.",
    },
    blockStaffFor: {
      label: "Length of the pause (minutes)",
      help: "For this long nobody can sign in as staff from that network.",
    },
    trustedNetworks: {
      label: "Networks that are never blocked",
      help: "One on each line, such as the one of your office. They are let in whatever the list of blocked networks says.",
    },

    projects: {
      label: "Projects",
      help: "Staff plan work for customers in projects, with tasks, time worked, files and messages. Switched off, nobody sees anything of them.",
    },
    projectRate: {
      label: "Rate per hour",
      help: "What an hour of work costs when time is billed, unless staff enter another rate. Customers who pay in another currency get it converted.",
    },
    projectsShown: {
      label: "Show customers their projects",
      help: "They see how their projects stand, and the parts that you choose. They never see messages that staff write to each other.",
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
      label: "Waiting period",
      help: "A commission can be paid out after it, as payments are sometimes refunded.",
    },
    minimumPayout: {
      label: "Minimum payout",
      help: "The balance, in the default currency, from which customers can have their commissions paid out.",
    },

    closeTicketsAfter: {
      label: "Close silent tickets",
      help: "When the customer does not reply to a ticket whose status waits for them. They get a mail about it.",
    },
    ticketNumbers: {
      label: "Numbers of tickets",
      help: "{{code}} is a code that nobody can guess, and {{number}} counts up. You can add {{year}}, {{month}}, {{day}}, capital letters, digits and hyphens, for example HELP-{{year}}-{{number}}. Tickets that exist keep their numbers.",
    },
    keepPlaceInQueue: {
      label: "Keep the place in the queue",
      help: "Tickets that wait are sorted by the first message that nobody has answered. Whoever writes again does not go to the end. Otherwise the last message counts.",
    },
    latestMessageFirst: {
      label: "Latest message first",
      help: "The messages of a ticket stand with the latest at the top, for staff and customers. Otherwise they stand as they were written.",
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
    attachmentMegabytes: { label: "Maximum file size", help: "Applies to each file attached to a ticket." },

    networkReaders: {
      label: "Who sees the network status",
      help: "Customers are told in their account in any case what is wrong with a server that has a service of theirs.",
    },
    shareOn: {
      label: "Share news on",
      help: "Below each piece of news there is a link to these networks. They learn of readers only when somebody follows it.",
    },
    downloadMegabytes: {
      label: "Maximum size of files to download",
      help: "For files that staff offer to customers. The web server in front of wsctl must let requests of this size through.",
    },
    sendMails: {
      label: "Send mails",
      help: "Otherwise wsctl only writes them down in the log, for example while you are moving your customers here.",
    },
    copyOfAll: {
      label: "Copy of every mail",
      help: "Every mail also goes to this address, and its readers do not see that. Passwords, and links with which someone gets into an account, are left out.",
    },
    staffSender: {
      label: "Sender of mails to staff",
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
    ratesDaily: {
      label: "Take the exchange rates of the European Central Bank every day",
      help: "With the daily tasks. It publishes about 30 currencies on working days. The others keep the rate that you enter.",
    },
    pricesFollowRates: {
      label: "Let prices follow the exchange rates",
      help: "Whenever rates are taken, the prices in other currencies are calculated anew from those in your default currency: of products, add-ons, options and domains. A price that exists only in another currency stays as it is.",
    },
    domainNoticesBefore: {
      label: "Notices before expiry",
      help: "How many days before a domain expires its customer and registrant are told, such as 30 and 7. For generic domains, ICANN demands one notice about a month and one about a week before.",
    },
    domainNoticesAfter: {
      label: "Notices after expiry",
      help: "How many days after a domain has expired they are told, such as 3. For generic domains, ICANN demands one within 5 days.",
    },
    domainsDueBefore: {
      label: "Renewals of domains are due",
      help: "With 0 they are due on the day on which the domain expires. A few days earlier leave time, as a domain that is renewed late can cost more or be lost.",
    },
    syncDomainsEvery: {
      label: "Check domains every",
      help: "Each domain is compared with what its registrar knows of it.",
    },
    syncComingEvery: {
      label: "Check domains on their way every",
      help: "The same for registrations and transfers that take a while. Customers are told as soon as a domain has arrived.",
    },
    followRegistrars: {
      label: "Take over what registrars say",
      help: "If a registrar knows another expiry date, state or other name servers, the record follows. Otherwise staff find the differences in a list and decide about each.",
    },
    internationalNames: {
      label: "Sell names in other scripts",
      help: "Such as bücher.example or 例え.example. Only where the registrar of the extension registers them; customers say the language of the name, as some registries want to know it.",
    },
    nameservers: {
      label: "Default name servers",
      help: "For new domains if the customer enters none. If this is empty, the registrar uses its own.",
    },
    keepModuleLogs: {
      label: "Keep the module log for",
      help: "Calls to panels, registrars and payment providers, failed work, errors of wsctl, what notifications sent, and the days of the daily work.",
    },
    deleteActivitiesAfter: {
      label: "Delete entries of the activity log after",
      help: "At least 30 days. What customers and staff did before that can no longer be looked up.",
    },
    deleteMailsAfter: {
      label: "Delete sent mails after",
      help: "At least 30 days. They go from the log of the staff and from the account of the customer.",
    },
    deleteAttachmentsAfter: {
      label: "Delete attachments after",
      help: "At least 30 days, counted from the last message of a closed ticket. The messages stay.",
    },
    deleteTicketsAfter: {
      label: "Delete closed tickets after",
      help: "At least 30 days, counted from the last message. Messages, notes and attachments go with them.",
    },
    eraseAccountsAfter: {
      label: "Erase inactive and closed accounts",
      help: "Counted from the last paid invoice or payment. An account that never paid goes at once. Invoices, credit notes and payments stay, as the law wants them kept.",
    },
    eraseLoneUsers: {
      label: "Erase people who are in no other account",
      help: "Whoever signs in to this account alone goes with it.",
    },
    domainContact: {
      label: "Contact for all domains",
      help: "Whoever looks after the administration, the technology and the bills of all domains, for registries. If nobody is entered, the registrant of each domain does so.",
    },
    lateRenewals: {
      label: "Expired domains can still be renewed",
      help: "For as long as their extension says, with the fees that it has. Otherwise a domain is lost here on the day after it expires.",
    },
    customersRelease: {
      label: "Customers hand over domains by themselves",
      help: "Domains of the United Kingdom go to the tag of another registrar. Otherwise only staff do that.",
    },
    customersRemove: {
      label: "Customers delete domains by themselves",
      help: "The registry deletes the domain before it expires, where the registrar offers that. Otherwise only staff have it done.",
    },
    premiumDomains: {
      label: "Sell premium names",
      help: "Registries want more for some names than for others. Customers then see what your registrar asks, with your margin, and can order and renew them year by year. Otherwise they are asked to write to you.",
    },
    spotlight: {
      label: "Extensions that come first",
      help: "One per line, at most eight. They are at the top of the results for any name, with their prices.",
    },
    suggestions: {
      label: "Number of suggestions",
      help: "How many other names that are free are shown to somebody who looks for one. 0 for none.",
    },
    suggestedExtensions: {
      label: "Extensions for suggestions",
      help: "One per line. If this is empty, the first four on sale for which wsctl can see what is free.",
    },
    keepIncomingMails: {
      label: "Keep received mails for",
      help: "What people write to the departments. What is in a ticket stays there.",
    },
    askForReleases: {
      label: "Ask GitHub about new releases",
      help: "When wsctl starts and once a day. GitHub learns from where it is asked, and nothing else. Without it, the overview does not say when a newer release is out.",
    },
    watchServers: {
      label: "Look at servers every minute",
      help: "Whether they answer, and what their status address tells, as each is set up under Servers. Without it, no server is asked.",
    },
    lookAtHostedDomains: {
      label: "Look at hosted domains every day",
      help: "Where their names lead, and which certificate their websites show. Without it, nothing is asked, and what was seen before stays.",
    },
    bookAccounts: {
      label: "Accounts of the books",
      help: "Where the journal and DATEV put each kind of money. All have the same number of digits, as in your chart of accounts.",
    },
    datev: {
      label: "DATEV",
      help: "The numbers by which your tax consultant knows you, and the month in which your fiscal year begins.",
    },
    invoiceFormat: {
      label: "What customers receive",
      help: "Unless an account chooses for itself. Each format comes with the PDF.",
    },
    companyRegistration: {
      label: "Trade register number",
      help: "E-invoices need it if your company has no VAT number.",
    },
    invoiceContact: {
      label: "Contact for invoices",
      help: "A person or a department whom buyers can ask. XRechnung needs it.",
    },
    invoicePhone: {
      label: "Telephone for invoices",
      help: "XRechnung needs it, together with the e-mail address of your company. Without + and the country calling code, it is read as it is dialled where your company is.",
    },
    bankAccount: {
      label: "Bank account",
      help: "The IBAN or account number to which customers transfer the money.",
    },
    bankCode: {
      label: "BIC",
      help: "The code of your bank, if transfers need it.",
    },
    untaxedCategory: {
      label: "Lines without tax",
      help: "What e-invoices call lines that your tax rules do not tax.",
    },
    untaxedReason: {
      label: "Why they are not taxed",
      help: "Stands on e-invoices beside these lines, such as the law that exempts them.",
    },
    peppolId: {
      label: "Peppol ID",
      help: "Where your company receives documents through Peppol, and from where they are sent.",
    },
  },
  lookFile: {
    logo: {
      label: "Logo",
      help: "At the top of every page, in the place of the name. SVG, PNG or JPEG.",
    },
    darkLogo: {
      label: "Logo on dark pages",
      help: "Without one, the other stands there as well.",
    },
    paperLogo: {
      label: "Logo in mails and documents",
      help: "PNG or JPEG, as mail programs show no SVG. Without one, the logo of the pages is used if it is such a file.",
    },
    icon: {
      label: "Icon",
      help: "In the tab of the browser, and for whoever keeps the pages as an app. A square SVG, or a PNG with at least 192 pixels. Without one, it is the first letter of your company.",
    },
    typeface: {
      label: "Typeface",
      help: "A file in WOFF2 for all pages, best one with all weights. Letters that it lacks come from another.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Bank transfer",
  setting: {
    accessToken: "Access token",
    account: "Account",
    apiKey: "API key",
    apiLoginId: "API login ID",
    apiUser: "API user",
    bridge: "Network bridge",
    clientId: "Client ID",
    clientSecret: "Client secret",
    clientIp: "IP address of this server",
    clone: "Virtual machine to clone",
    cloudInit: "Use cloud-init",
    allocations: "Additional ports",
    backups: "Backups",
    cpuPercent: "CPU (%)",
    databases: "Databases",
    diskMegabytes: "Disk (MB)",
    dockerImage: "Docker image",
    eggId: "Egg ID",
    environment: "Variables",
    io: "Block I/O weight",
    startup: "Startup command",
    swapMegabytes: "Swap (MB)",
    cores: "CPU cores",
    currency: "Currency",
    customerId: "Customer ID",
    dedicatedIp: "Dedicated IP address",
    diskGigabytes: "Disk (GB)",
    guest: "Type of guest",
    instructions: "Payment instructions",
    ip: "IP address",
    image: "Image",
    ips: "IPv4 addresses",
    keepDns: "Keep the DNS zone",
    keepMethods: "Keep payment methods for renewals",
    location: "Location",
    locationId: "Location ID",
    memoryMegabytes: "Memory (MB)",
    node: "Node",
    nodeGroup: "Node group ID",
    osId: "Operating system ID",
    osTemplate: "Operating system template",
    package: "Package",
    plan: "Service plan",
    planId: "Plan ID",
    planName: "Plan name",
    projectId: "Project ID",
    publishableKey: "Publishable key",
    serverType: "Server type",
    reseller: "Reseller account",
    resellerAccounts: "Accounts of the reseller",
    resellerDiskGigabytes: "Disk of the reseller in GB",
    resellerTrafficGigabytes: "Traffic of the reseller in GB",
    oversell: "Overselling",
    resellerId: "Reseller ID",
    sandbox: "Test environment",
    secret: "Secret",
    secretKey: "Secret key",
    serverId: "Server ID",
    start: "Start after creation",
    storage: "Storage",
    template: "Container template",
    virtualization: "Virtualization",
    transactionKey: "Transaction key",
    webhookId: "Webhook ID",
    webhookSecret: "Webhook signing secret",
  },
  help: {
    "authorizenet.apiLoginId":
      "In the Merchant Interface under Account › Settings › API Credentials and Keys, together with a new transaction key.",
    "authorizenet.currency":
      "The one currency of your account at Authorize.net. Invoices in others can only be paid with it if the way converts them.",
    "authorizenet.keepMethods":
      "Saved cards and bank accounts are kept in customer profiles at Authorize.net, and renewals are then charged automatically.",
    "authorizenet.sandbox": "Uses apitest.authorize.net, which requires a separate account.",
    "banktransfer.instructions":
      "Bank, account holder, account number or IBAN, and whatever else is needed for the transfer.",
    "cpanel.dedicatedIp": "Every account gets a free IP address of the server.",
    "cpanel.keepDns":
      "When the account is deleted, its domain stays in the DNS of the server, for instance for mail elsewhere.",
    "cpanel.oversell":
      "The reseller may give its customers more disk and traffic than it has. Only with limits of both.",
    "cpanel.package":
      "Name of the package in WHM, including the prefix of the reseller if there is one, such as reseller_basic.",
    "cpanel.reseller": "Customers can create and manage accounts of their own.",
    "einvoicebe.apiKey":
      "In e-invoice.be under API settings of the company. With the key of a sandbox company, every document goes by e-mail to the company instead of through Peppol.",
    "directadmin.ip": "Leave it empty to use the IP address of the server.",
    "directadmin.reseller":
      "Customers can create and manage accounts of their own. The package is then a reseller package, and the IP address stays empty.",
    "enhance.plan": "Name of a hosting plan of your organisation in Enhance. It holds all limits of the subscription.",
    "gocardless.accessToken": "An access token of GoCardless with read and write access.",
    "gocardless.sandbox": "Uses api-sandbox.gocardless.com, which requires a separate account.",
    "gocardless.webhookSecret":
      "Create a webhook endpoint at GoCardless with the address from above. Then copy its secret.",
    "hestiacp.ip": "Leave it empty to let HestiaCP choose the address.",
    "hestiacp.package": "Name of a package in HestiaCP. It holds all limits of the account.",
    "hetzner.image": "The image from which machines are made and reinstalled, such as ubuntu-24.04.",
    "hetzner.location": "Where machines are made, such as nbg1.",
    "hetzner.serverType": "Such as cpx22. A machine gets its cores, memory and disk from it.",
    "hmrc.clientId":
      "In the HMRC Developer Hub at your application, with the secret. It needs the API “Check a UK VAT number”, version 2.",
    "hmrc.sandbox": "Uses test-api.service.hmrc.gov.uk, which only knows invented numbers.",
    "interworx.ip": "Leave it empty to use the IP address of the server.",
    "interworx.package": "Name of a SiteWorx package in NodeWorx. Its limits are copied into the account.",
    "mollie.apiKey":
      "In the Mollie Dashboard under Developers › API keys. A test key, which begins with test_, makes payments that are only tried.",
    "mollie.keepMethods":
      "The first payment of a customer leaves a mandate at Mollie, from which renewals are then charged automatically. Mollie then offers only the ways to pay that it can charge again, and checks a card that is added without paying with a payment of nothing.",
    "namecheap.account": "The account in which domains are registered. Leave it empty if it is that of the API user.",
    "namecheap.apiKey": "In your Namecheap account under Profile > Tools > API Access.",
    "namecheap.clientIp": "Public IPv4 address of this server. Add it to the whitelist under API Access as well.",
    "namecheap.sandbox": "Uses sandbox.namecheap.com, which requires a separate account.",
    "namesilo.apiKey": "In your NameSilo account under API Manager. Restrict the key to the IP address of this server.",
    "namesilo.sandbox": "Uses ote.namesilo.com, which requires a separate API key.",
    "paypal.keepMethods":
      "PayPal accounts that customers approve are kept at PayPal, and their renewals are then charged automatically. PayPal has to allow the app to save payment methods.",
    "paypal.clientId": "In the PayPal Developer Dashboard under Apps & Credentials, together with the secret.",
    "paypal.webhookId":
      "Create a webhook in the same app with the address and the events from above. Then copy its ID.",
    "plesk.ip": "Leave it empty to use the IP address of the server.",
    "plesk.reseller":
      "Customers can create and manage customers of their own. The service plan is then a reseller plan, and the IP address stays empty.",
    "proxmox.clone": "The ID of the template that new machines are cloned from.",
    "proxmox.cloudInit": "Only if the template has a cloud-init drive. It sets the user and the password.",
    "proxmox.template": "The volume of the template, such as local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "pterodactyl.cpuPercent": "100 for each core. 0 lifts the limit.",
    "pterodactyl.diskMegabytes": "0 lifts the limit.",
    "pterodactyl.environment": 'The variables of the egg as a JSON object, such as {"SERVER_JARFILE": "server.jar"}.',
    "pterodactyl.io": "Between 10 and 1000.",
    "pterodactyl.locationId": "Pterodactyl chooses a node there, and free ports on it.",
    "pterodactyl.swapMegabytes": "-1 lifts the limit, 0 switches swap off.",
    "resellerclub.apiKey":
      "In the ResellerClub control panel under Settings > API. Allow the IP address of this server there as well.",
    "resellerclub.customerId": "The customer at ResellerClub under which all domains are registered.",
    "resellerclub.resellerId": "Shown in your profile in the ResellerClub control panel.",
    "resellerclub.sandbox": "Uses test.httpapi.com, which requires a demo account.",
    "solusvm1.node": "The name of the node on which machines are made. Leave it empty for a group of nodes.",
    "solusvm1.nodeGroup": "Where no node is named, SolusVM chooses one of this group.",
    "solusvm1.osTemplate":
      "The file name of the template without its extension, such as centos-7-x86_64. Machines are made and reinstalled from it.",
    "solusvm1.planName": "The name of the plan in SolusVM. A machine gets its resources from it.",
    "solusvm2.osId": "The OS image from which machines are made and reinstalled.",
    "solusvm2.projectId": "A project of the user whose token wsctl uses. All machines are made in it.",
    "stripe.keepMethods":
      "Cards and bank accounts that customers pay with are kept at Stripe, and their renewals are then charged automatically.",
    "stripe.publishableKey":
      "Next to the secret key, beginning with pk_. With it, customers pay in a form of Stripe on your pages, with whatever Stripe offers for the amount and their country. Without it, they pay on a page of Stripe.",
    "stripe.secretKey": "In the Stripe Dashboard under Developers > API keys. It begins with sk_ or rk_.",
    "stripe.webhookSecret":
      "Create a webhook endpoint in the Stripe Dashboard with the address and the events from above. Then copy its signing secret, which begins with whsec_.",
    "virtualizor.cores": "Leave it empty to take it from the plan.",
    "virtualizor.memoryMegabytes": "Leave it empty to take it from the plan.",
    "virtualizor.osId": "The OS template from which machines are made and reinstalled.",
    "virtualizor.planId": "The plan in Virtualizor. A machine gets from it everything that the product does not set.",
    "virtualizor.serverId": "The server on which machines are made. The master is 0.",
    "virtualmin.plan":
      "Name of an account plan in Virtualmin. A new server gets its features and limits, a change only its limits.",
  },
  guest: {
    lxc: "Container (LXC)",
    qemu: "Virtual machine (QEMU)",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
  limit: {
    disk: "Disk space (GB)",
    traffic: "Traffic per month (GB)",
    domains: "Domains",
    subdomains: "Subdomains",
    parkedDomains: "Parked domains",
    mailboxes: "Mailboxes",
    forwarders: "Mail forwarders",
    mailingLists: "Mailing lists",
    autoresponders: "Autoresponders",
    databases: "Databases",
    ftpAccounts: "FTP accounts",
    anonymousFtp: "Anonymous FTP (1 or 0)",
    cgi: "CGI scripts (1 or 0)",
    php: "PHP (1 or 0)",
    shell: "Shell access (1 or 0)",
    cron: "Cron jobs (1 or 0)",
    ssl: "SSL (1 or 0)",
    spamFilter: "Spam filter (1 or 0)",
    dnsControl: "DNS records (1 or 0)",
    systemInfo: "System information (1 or 0)",
  },
  addons: "Add-on plan",
};
