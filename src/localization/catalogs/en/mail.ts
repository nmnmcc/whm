import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}} for {{domain}}{{/domain}}";
const paidMeanwhile = "If you have paid in the meantime, please ignore this message.";

export const mail: Messages["mail"] = {
  ...templates,
  draft: {
    Welcome: {
      subject: "Welcome to {{company}}",
      body: letter("Thank you for creating an account with us.", "Sign in with the address {{email}} here:\n{{link}}"),
    },
    VerifyEmail: {
      subject: "Please confirm your e-mail address",
      body: letter(
        "Please open this link within 24 hours to confirm your e-mail address:\n{{link}}",
        "If you did not ask for this, you can ignore this message.",
      ),
    },
    ResetPassword: {
      subject: "Reset your password",
      body: letter(
        "Someone asked to reset the password of your account at {{company}}. If that was you, choose a new password here within one hour:\n{{link}}",
        "If it was not you, ignore this message. Your password stays as it is.",
      ),
    },
    Invitation: {
      subject: "Your account at {{company}}",
      body: letter(
        "An account at {{company}} was made for you. You sign in with the address {{email}}.",
        "Please choose a password here within 7 days:\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Your e-mail address was changed",
      body: letter(
        "The account at {{company}} that used this address now uses {{email}}. We will not write to the old address any more.",
        "If you did not make this change, please contact us at once, because someone else may have access to the account.",
      ),
    },
    OrderConfirmation: {
      subject: "Your order {{order}}",
      body: letter(
        "Thank you for your order {{order}}:",
        "{{items}}",
        "Total: {{total}}",
        given("link", "You can see the invoice here:\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "Invoice {{invoice}}",
      body: letter(
        "Here is your invoice {{invoice}}:",
        "{{items}}",
        "Total: {{total}}\nStill to pay: {{balance}}\nDue date: {{dueOn}}",
        "You can see and pay it here:\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "Reminder: invoice {{invoice}} is due on {{dueOn}}",
      body: letter(
        "Invoice {{invoice}} is due on {{dueOn}}. There is {{balance}} still to pay.",
        "You can pay it here:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "Overdue: invoice {{invoice}}",
      body: letter(
        "Invoice {{invoice}} was due on {{dueOn}}. There is {{balance}} still to pay.",
        "Please pay it soon, so that your services are not interrupted:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "Payment received for invoice {{invoice}}",
      body: letter(
        "Thank you for your payment. Invoice {{invoice}} for {{total}} is paid.",
        "You can see it here:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Payment failed for invoice {{invoice}}",
      body: letter(
        "We could not charge your saved payment method for invoice {{invoice}}.",
        "Still to pay: {{balance}}\nDue date: {{dueOn}}",
        "Please check the payment method, or pay the invoice here:\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `Your service is ready: ${service}`,
      body: letter(
        `Your service ${service} is ready.`,
        details(
          ["Server: ", "server"],
          ["IP address: ", "ip"],
          ["Name servers: ", "nameservers"],
          ["User name: ", "username"],
          ["Password: ", "password"],
        ),
        "You can manage the service here:\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `Service suspended: ${service}`,
      body: letter(
        `Your service ${service} has been suspended.`,
        "Reason: {{reason}}",
        "You can see the details here:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Service active again: ${service}`,
      body: letter(`Your service ${service} is active again.`, "You can manage it here:\n{{link}}"),
    },
    DomainRegistered: {
      subject: "{{domain}} is registered",
      body: letter(
        "The domain {{domain}} is now registered for you{{#expiresOn}} until {{expiresOn}}{{/expiresOn}}.",
        "You can manage it here:\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "The transfer of {{domain}} has begun",
      body: letter(
        "We have asked for the transfer of the domain {{domain}} to us. This can take several days. Its previous registrar may ask you by e-mail to agree.",
        "We will write to you when it is done. You can follow it here:\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "The transfer of {{domain}} is complete",
      body: letter(
        "The domain {{domain}} has been transferred to us.{{#expiresOn}} It is registered until {{expiresOn}}.{{/expiresOn}}",
        "You can manage it here:\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "The transfer of {{domain}} has failed",
      body: letter(
        "The domain {{domain}} could not be transferred to us.{{#reason}} The registrar gives this reason:\n{{reason}}{{/reason}}",
        "Often the domain is still locked at its previous registrar, or the transfer code is no longer valid. Please tell us when this is settled, and we will start the transfer again.",
        "You can find the domain here:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "{{domain}} is renewed",
      body: letter(
        "The domain {{domain}} has been renewed{{#expiresOn}} until {{expiresOn}}{{/expiresOn}}.",
        "You can manage it here:\n{{link}}",
      ),
    },
    DomainExpiring: {
      subject: "{{domain}} expires on {{expiresOn}}",
      body: letter(
        "The registration of the domain {{domain}} ends on {{expiresOn}}.",
        "{{renewal}}",
        given("link", "You can manage it here:\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "{{domain}} has expired",
      body: letter(
        "The registration of the domain {{domain}} ended on {{expiresOn}}. Websites and e-mail addresses that use it may no longer work.",
        "You can still renew it until {{renewableUntil}}. After that it may be lost, and others can register it.",
        "{{renewal}}",
        given("link", "You can manage it here:\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "{{domain}} can no longer be renewed",
      body: letter(
        "The registration of the domain {{domain}} ended on {{expiresOn}}, and it was not renewed in time. We can no longer renew it for you.",
        "As soon as the registry releases the domain, anyone can register it.",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "We have received your request {{ticket}} and will answer as soon as we can.",
        given("link", "You can follow it here:\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "There is an answer to your request {{ticket}}:",
        "{{message}}",
        given("link", "You can reply here:\n{{link}}"),
      ),
    },
    QuoteDelivered: {
      subject: "Quote {{quote}}: {{subject}}",
      body: letter(
        "We have prepared a quote for you: {{subject}}",
        "{{items}}",
        "Total: {{total}}\nValid until: {{validUntil}}",
        given("link", "You can see and accept it here:\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "Your commission: {{amount}}",
      body: letter(
        "We have added {{amount}} of affiliate commission to the credit of your account. Thank you for recommending us.",
      ),
    },
    StaffNewOrder: {
      subject: "New order {{order}}",
      body: paragraphs("{{customer}} placed order {{order}}:", "{{items}}", "Total: {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} wrote in ticket {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "Ticket {{ticket}} has been given to you. The latest message, from {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffDomains: {
      subject: "Differences at registrars",
      body: paragraphs(
        "Registrars know something else of these domains than what was recorded here:",
        "{{items}}",
        "{{link}}",
      ),
    },
    StaffFailure: {
      subject: "Failed: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "This task has failed: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Reason: {{reason}}",
        "You can repeat or dismiss it here:\n{{link}}",
      ),
    },
  },
  greeting: (name) => (name === null ? "Hello," : `Hello ${name},`),
  signature: (company) => `Kind regards\n${company}`,
  item: (description, amount) => `${description}: ${amount}`,
  findings: { taken: "Taken over:", open: "Waiting for your decision:", more: "The page has more of them." },
  renewal: {
    automatic: (price) => `It will be renewed as soon as the renewal is paid. The renewal costs ${price}.`,
    paid: "The renewal is paid and will be carried out. You do not need to do anything.",
    off: "Automatic renewal is off. If you want to keep the domain, please renew it in time.",
  },
  unsubscribe: "You get this message because you asked for news and offers. You can unsubscribe here:",
  sample: {
    customer: "Sam Taylor",
    message: "Thank you for your message.\n\nWe have looked into it, and everything works again.",
    name: "Sam Taylor",
    product: "Web hosting M",
    reason: "Payment overdue",
    subject: "Question about my website",
  },
};
