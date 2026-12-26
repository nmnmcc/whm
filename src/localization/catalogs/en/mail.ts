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
    SignInCode: {
      subject: "Your code for {{company}}",
      body: letter(
        "Here is your code to sign in at {{company}} or to choose a new password there:\n{{code}}",
        "It is good for 10 minutes, and only in the browser in which it was requested. Please do not give it to anybody. Nobody at {{company}} will ask you for it.",
        "Device: {{device}}\nNetwork address: {{origin}}",
        "If you did not request a code, you can ignore this message. Nobody gets in without it.",
      ),
    },
    AccountCode: {
      subject: "Your code for {{company}}",
      body: letter(
        "With this code you confirm your e-mail address for a new account at {{company}}:\n{{code}}",
        "It is good for 10 minutes, and only in the browser in which it was requested. Please do not give it to anybody. Nobody at {{company}} will ask you for it.",
        "Device: {{device}}\nNetwork address: {{origin}}",
        "If you do not want an account, you can ignore this message. None is made without the code.",
      ),
    },
    PhoneCode: {
      subject: "Your code for the call with {{company}}",
      body: letter(
        "Somebody is on the phone with {{company}} and says that they are you. If that is you, say this code now:\n{{code}}",
        "It is good once, and for 10 minutes. If you have not called us, do not give it to anybody, whoever asks for it, and tell us about it.",
      ),
    },
    MailCodesOff: {
      subject: "No codes by mail at {{company}}",
      body: letter(
        "Someone requested a code by mail for your address at {{company}}. There is none, because you turned off signing in with such codes.",
        "Please sign in with your password, a passkey or a connected service. If none of these is available to you any more, contact us, and we will help you.",
        "Device: {{device}}\nNetwork address: {{origin}}",
        "If this was not you, there is nothing to do. Nobody has signed in.",
      ),
    },
    SignInServiceOff: {
      subject: "Signing in with {{signInService}} at {{company}} ends",
      body: letter(
        "You can no longer sign in at {{company}} with your account at {{signInService}}. Your account at {{company}} stays as it is.",
        "Please enter the address {{email}} when you sign in, and we will send you a code by mail:\n{{link}}",
        "You can also choose a password or a passkey there afterwards, under Security.",
      ),
    },
    PasswordLocked: {
      subject: "Too many wrong passwords at {{company}}",
      body: letter(
        "Too many wrong passwords were tried for your address at {{company}}. That is why none is accepted from there until {{until}}. The other ways to sign in still work.",
        "Device: {{device}}\nNetwork address: {{origin}}",
        "If this was not you, there is nothing to do. Nobody has signed in.",
      ),
    },
    SecondStepLocked: {
      subject: "Too many wrong codes at {{company}}",
      body: letter(
        "Someone got past the first step of your sign-in at {{company}}, and then tried too many wrong codes for the second one. That is why none is accepted from there until {{until}}. Nobody has signed in.",
        "Device: {{device}}\nNetwork address: {{origin}}",
        "If this was you, there is nothing to do. If not, somebody else may know your password. Please choose a new one:\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "Two-step sign-in at {{company}} ends {{until}}",
      body: letter(
        "Our staff were asked to take the second step of your sign-in at {{company}} away, as if it had been lost. It ends {{until}}. After that, your password alone is enough.",
        "If this was not you, somebody else may know your password. Keep the second step here, and choose another password then:\n{{link}}",
        "If you sign in with the second step until then, it stays as well.",
      ),
    },
    Invitation: {
      subject: "Your account at {{company}}",
      body: letter(
        "An account at {{company}} was made for you. You sign in with the address {{email}}.",
        "Please choose a password here within 7 days:\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "Invitation to the account of {{customer}}",
      body: letter(
        "{{customer}} invites you to their account at {{company}}.",
        "Please open this link within 7 days to accept. If you already sign in at {{company}}, you can go on doing that as before:\n{{link}}",
        "If you did not expect this invitation, you can ignore this message.",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} declined the invitation",
      body: letter(
        "{{invited}} does not want to join the account of {{customer}} at {{company}}.",
        "The invitation is no longer valid. You can send another one from the list of members.",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} asks for a new invitation",
      body: letter(
        "{{invited}} wanted to accept the invitation to the account of {{customer}}, but it had expired.",
        "You can send it again from the list of members:\n{{link}}",
        "If you no longer want to let them in, there is nothing to do.",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} asks for more permissions",
      body: letter(
        "{{member}} would like to do more in the account of {{customer}}.",
        "Permissions: {{permissions}}\nPeriod: {{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "You can allow or decline this within 7 days:\n{{link}}",
        "If you do nothing, everything stays as it is.",
      ),
    },
    PermissionsGranted: {
      subject: "New permissions in the account of {{customer}}",
      body: letter(
        "You now have these permissions in the account of {{customer}} at {{company}}: {{permissions}}.{{#until}} They end on {{until}}.{{/until}}",
        "You can go on here:\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "Permissions in the account of {{customer}} declined",
      body: letter(
        "You were not given these permissions in the account of {{customer}} at {{company}}: {{permissions}}.",
        "The permissions that you have stay as they are.",
      ),
    },
    OwnerChanged: {
      subject: "A new owner for the account of {{customer}}",
      body: letter(
        "The account of {{customer}} at {{company}} now belongs to {{owner}}.",
        "The payment methods of the owner until then are deleted. Until a new one is added, nothing is charged automatically, and new invoices have to be paid by hand.",
        "If you did not expect this, please contact us at once.",
      ),
    },
    AccountsMerged: {
      subject: "Two accounts at {{company}} are now one",
      body: letter(
        "The account of {{other}} ({{email}}) at {{company}} is now part of the account of {{customer}}. Its services, domains, invoices and tickets are there, and whoever had access to one of the two now has it to both.",
        "If you did not expect this, please contact us at once.",
      ),
    },
    AccountsSplit: {
      subject: "Your account at {{company}} stands by itself again",
      body: letter(
        "The account of {{customer}} at {{company}} is no longer joined with that of {{other}} ({{email}}). Each has its own services, domains, invoices and tickets again, and whoever had access to only one of the two before now has it to that one only.",
        "If you did not expect this, please contact us at once.",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} offers you the account of {{customer}}",
      body: letter(
        "{{owner}} wants to hand the account of {{customer}} at {{company}} over to you.",
        "It belongs to you once you accept. You can accept or decline here until {{until}}:\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} does not take over the account",
      body: letter(
        "{{invited}} does not want to take over the account of {{customer}} at {{company}}.",
        "The account still belongs to you. You can offer it to another member.",
      ),
    },
    AccountClosed: {
      subject: "The account of {{customer}} is closed",
      body: letter(
        "The account of {{customer}} at {{company}} is closed. Nobody can sign in to it any more, and nothing is charged.",
        "If you did not expect this, please contact us at once. We can open the account again.",
      ),
    },
    SignatureWanted: {
      subject: "To be signed: {{file}}",
      body: letter(
        "Please sign “{{file}}” and send it back to us.",
        given("dueOn", "Please do so by {{dueOn}}."),
        "You can download the file and upload it signed here:\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Your address for signing in was changed",
      body: letter(
        "You now sign in at {{company}} with {{email}}, and no longer with this address.",
        "If you did not make this change, please contact us at once, because someone else may be able to sign in in your name.",
      ),
    },
    EmailReplaced: {
      subject: "Your address for signing in was changed",
      body: letter(
        "You now sign in at {{company}} with {{email}}, and no longer with this address.",
        "If you did not make this change, take it back here until {{until}}. Everybody is signed out then, and you choose a new password:\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "Your sign-in at {{company}} was changed",
      body: letter(
        "{{change}}",
        "If this was not you, please choose a new password at once and contact us, because someone else may be able to sign in in your name.",
      ),
    },
    NewSignIn: {
      subject: "New sign-in at {{company}}",
      body: letter(
        "Someone has signed in as you at {{company}} with a browser that you have not used there before, or not since you were signed out everywhere.",
        "Time: {{at}}\nDevice: {{device}}\nNetwork address: {{origin}}",
        "If this was you, there is nothing to do. If not, please choose a new password at once and sign out everywhere else:\n{{link}}",
      ),
    },
    AddressChanged: {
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
    OrderCancelled: {
      subject: "Your order {{order}} has been cancelled",
      body: letter(
        "Your order {{order}} has been cancelled.",
        given("message", "{{message}}"),
        "You can see the order here:\n{{link}}",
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
        "Invoice {{invoice}} was due on {{dueOn}} and has not been paid yet. This is overdue notice number {{notice}}.",
        "Still to pay: {{balance}}\nOverdue by: {{daysLate}}",
        given("suspendOn", "If the payment does not arrive before, your service is suspended on {{suspendOn}}."),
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
    PaymentPending: {
      subject: "Payment for {{invoice}} under way",
      body: letter(
        "Your payment for {{invoice}} is under way. It can take several days until the money arrives.",
        "Amount: {{balance}}",
        "You do not need to do anything, and should not pay again. We will write to you when the money has arrived, or if the payment fails. We wait for it until {{awaitedUntil}} and send you no reminders before that.",
        "You can see how it stands here:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Payment failed: {{invoice}}",
      body: letter(
        "Your payment for {{invoice}} did not go through.",
        "Still to pay: {{balance}}\nDue date: {{dueOn}}",
        "Please check the payment method, or pay here:\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "We will charge {{balance}} for {{invoice}} on {{day}}",
      body: letter(
        "We will charge {{invoice}} automatically on {{day}}.",
        "Amount: {{balance}}\nPayment method: {{description}}",
        "If you would like to pay in another way, you can do so before then:\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "Nothing to charge for {{invoice}}",
      body: letter(
        "We wanted to charge {{invoice}} automatically, but no payment method is kept for that.",
        "Still to pay: {{balance}}\nDue date: {{dueOn}}",
        "Please pay here. You can also keep a payment method there for the next time:\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "Your card {{description}} ends this month",
      body: letter(
        "Your card {{description}} is valid until {{validUntil}}. After that, we cannot charge your renewals to it.",
        "If your bank has sent you a new card, please add it or enter its new expiry date here:\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "Payment reminder: {{invoice}}",
      body: letter(
        "There is still something to pay for these invoices: {{invoice}}.",
        details(["Still to pay: ", "balance"], ["Due date: ", "dueOn"], ["Overdue by: ", "daysLate"]),
        given(
          "awaitedUntil",
          "As agreed, we expect your payment by {{awaitedUntil}}. Until then nothing is suspended, and you get no more reminders.",
        ),
        given("link", "You can pay here:\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "Pay {{invoice}} together",
      body: letter(
        "You can pay these invoices with one payment: {{invoice}}.",
        "To pay for all of them: {{balance}}\nFirst due date: {{dueOn}}",
        "You can pay them here:\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "Invoice for {{customer}}: {{invoice}}",
      body: letter(
        "{{customer}} asks you to pay for them: {{invoice}}.",
        given("message", "{{message}}"),
        "To pay: {{balance}}\nDue date: {{dueOn}}",
        "You can pay here until {{validUntil}}, without an account:\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "Payment for {{invoice}} received",
      body: letter("Thank you for your payment. {{invoice}} of {{customer}} for {{total}} is paid."),
    },
    PaymentRefunded: {
      subject: "Refund for invoice {{invoice}}",
      body: letter(
        "We have paid back {{amount}} of your payment for invoice {{invoice}}. It may take a few days until the money reaches you.",
        "You can see the invoice here:\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "Credit from invoice {{invoice}}",
      body: letter(
        "We have added {{amount}} of your payment for invoice {{invoice}} to your account credit. You can use it for other invoices.",
        "You can see the invoice here:\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "Payment received: {{amount}}{{#invoice}} for {{invoice}}{{/invoice}}",
      body: letter(
        "Thank you for your payment. We have received {{amount}}.",
        "Date: {{day}}\nReference: {{reference}}{{#invoice}}\nInvoices: {{invoice}}{{/invoice}}{{#credit}}\nCredit now: {{credit}}{{/credit}}",
        "You can see all payments of the month here:\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "Payment to you: {{amount}}",
      body: letter(
        "We have paid you {{amount}}.",
        "Date: {{day}}\nReference: {{reference}}{{#credit}}\nCredit now: {{credit}}{{/credit}}",
        "You can see all payments of the month here:\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "Your credit has changed: {{amount}}",
      body: letter(
        "We have changed the credit of your account.",
        "Change: {{amount}}\nReason: {{reason}}\nCredit now: {{credit}}",
        "You can see all changes here:\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "Credit note {{note}} for invoice {{invoice}}",
      body: letter(
        "Here is credit note {{note}} for {{total}}. It corrects invoice {{invoice}}.",
        "Reason: {{reason}}",
        "You can see the invoice here:\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "Debit note {{note}} for invoice {{invoice}}",
      body: letter(
        "Here is debit note {{note}} for {{total}}. It adds to invoice {{invoice}}.",
        "Reason: {{reason}}",
        "Still to pay: {{balance}}\nDue date: {{dueOn}}",
        "You can see and pay it here:\n{{link}}",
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
    ServicePassword: {
      subject: `New password: ${service}`,
      body: letter(`Your service ${service} has a new password.`, "The link shows it once, until {{until}}:\n{{link}}"),
    },
    MailboxSettings: {
      subject: "Mailbox: {{mailbox}}",
      body: letter(
        "The mailbox {{mailbox}} is ready. Mail programs need these settings.",
        details(["User name: ", "mailbox"], ["Server: ", "server"]),
        "Incoming mail: IMAP, port 993, SSL/TLS\nOutgoing mail: SMTP, port 465, SSL/TLS",
        "The password is with whoever created the mailbox.",
      ),
    },
    ServiceSuspended: {
      subject: `Service suspended: ${service}`,
      body: letter(
        `Your service ${service} has been suspended.`,
        "Reason: {{reason}}",
        given("resumesOn", "It will be available again on {{resumesOn}}."),
        "You can see the details here:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Service active again: ${service}`,
      body: letter(`Your service ${service} is active again.`, "You can manage it here:\n{{link}}"),
    },
    ServiceChanged: {
      subject: `Service changed: ${service}`,
      body: letter(
        `Your service has been changed. You now have ${service}.{{#price}} It costs {{price}} ({{cycle}}).{{/price}}`,
        "You can manage it here:\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "New prices from {{day}}",
      body: letter(
        "From {{day}} on, what you have with us costs something else:",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "The new price is charged with the first renewal on that day or later. What is paid already stays as it is.",
        "You can see your services and domains here:\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `{{share}} of the included amount used: ${service}`,
      body: letter(
        `Your service ${service} has used {{share}} of what a month includes.`,
        "{{metric}}: {{used}}\nIncluded: {{included}}",
        "What goes beyond it is charged at the prices of the plan, on the invoice after the end of the month.",
        "You can see the use and set a limit here:\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `Limit of use reached: ${service}`,
      body: letter(
        `What your service ${service} has used in this month has come to the limit that you have set.`,
        "Until now: {{amount}}\nLimit: {{limit}}",
        "The service goes on, and what it uses is charged. You can change the limit here, or have the service suspended when it is reached:\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `Your cancellation: ${service}`,
      body: letter(
        `We have received your cancellation of ${service}. {{#endsOn}}The service runs until {{endsOn}} and is then deleted with all its data.{{/endsOn}}{{^endsOn}}The service is being deleted with all its data.{{/endsOn}}`,
        "If you did not want this, write to us right away:\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `Service ends: ${service}`,
      body: letter(
        `Your service ${service} runs until {{endsOn}} and is then deleted with all its data.`,
        given("reason", "Reason: {{reason}}"),
        "Please save what you need before that day. If you have a question, write to us:\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `Ends on {{endsOn}}: ${service}`,
      body: letter(
        `Your service ${service} runs until {{endsOn}} and is then deleted with all its data.`,
        given("change", "To go on with it, change to another plan by then:\n{{change}}"),
        "Please save what you need before that day. Your service is here:\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `Service ended: ${service}`,
      body: letter(
        `Your service ${service} has ended. Nothing more is billed for it.`,
        "If you need it again or have a question, write to us.",
      ),
    },
    HoldingsGiven: {
      subject: "Moved to another customer: {{holdings}}",
      body: letter(
        "We have moved the following from your account to that of another customer: {{holdings}}.",
        "You pay nothing more for it. Your invoices stay in your account.",
        "If you did not expect this, write to us.",
      ),
    },
    HoldingsTaken: {
      subject: "Moved to your account: {{holdings}}",
      body: letter(
        "We have moved the following to your account: {{holdings}}.",
        "From now on it is billed to you. You find everything about it here:\n{{link}}",
      ),
    },
    DomainRegistered: {
      subject: "{{domain}} is registered",
      body: letter(
        "The domain {{domain}} is now registered for you{{#expiresOn}} until {{expiresOn}}{{/expiresOn}}.",
        "You can manage it here:\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "The transfer of {{domain}} needs its transfer code",
      body: letter(
        "The transfer of the domain {{domain}} to us can begin as soon as we have its transfer code. You get it from the present registrar, where it may also be called auth code or EPP code. The domain must not be locked there.",
        "You can enter the code here:\n{{link}}",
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
        "Often the domain is still locked at its previous registrar, or the transfer code is no longer valid. Once this is settled, you can start the transfer again with a new code.",
        "You can do that here:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "{{domain}} is renewed",
      body: letter(
        "The domain {{domain}} has been renewed{{#expiresOn}} until {{expiresOn}}{{/expiresOn}}.",
        "You can manage it here:\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "{{domain}} is available",
      body: letter(
        "The domain {{domain}}, which was taken when you asked for this message, is available now. Whoever orders it first gets it.",
        "You can register it here:\n{{link}}",
        "This is the only message about it. If somebody else is faster, you can have the domain watched again.",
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
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "We can do this for your request {{ticket}} as soon as you accept it:",
        "{{description}}\nAt most: {{total}}\nValid until: {{validUntil}}",
        given("link", "You can accept or decline it here:\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "Here is a new link to your request {{ticket}}. It works until {{validUntil}}, and the former ones no longer do.",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "We have not heard from you for a while, so we have closed your request {{ticket}}. If something is still open, just answer this mail. That opens it again.",
        given("link", "Here is all that was said:\n{{link}}"),
        given("opinion", "How did we do? You can tell us here:\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "How good was our help? {{subject}}",
      body: letter(
        "We have closed your request {{ticket}}. How good was our help?",
        given("link", "It takes a minute to tell us:\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "Your message was not accepted",
      body: letter(
        "Your message{{#subject}} “{{subject}}”{{/subject}} was not accepted, and nobody has read it.",
        "{{reason}}",
      ),
    },
    IssueTold: {
      subject: "{{status}}: {{subject}}",
      body: letter(
        "There is news about “{{subject}}”: {{status}}",
        "{{message}}",
        given("until", "Expected end: {{until}}"),
        given("link", "All that we have told of it is here:\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "Planned work: {{subject}}",
      body: letter(
        "We are going to work on our network.",
        "Begin: {{at}}{{#until}}\nExpected end: {{until}}{{/until}}",
        "{{message}}",
        given("link", "More about it is here:\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "What had happened: {{subject}}",
      body: letter(
        "This is over. Here is what had happened, and what we do about it:",
        "{{message}}",
        given("link", "The measures and all updates are here:\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "Please confirm: waiting list for {{product}}",
      body: letter(
        "Someone asked us to tell this address when {{product}} is available again. If that was you, please open this link by {{validUntil}}:\n{{link}}",
        "If it was not you, ignore this message. No more will come.",
      ),
    },
    StockArrived: {
      subject: "{{product}} is available",
      body: letter(
        "{{product}} is available again, and reserved for you until {{until}}.",
        "You can order it here:\n{{link}}",
        "After that it goes to whoever is next on the waiting list.",
      ),
    },
    FollowerInvited: {
      subject: "Please confirm: news about the network of {{company}}",
      body: letter(
        "Someone asked us to send news about our network to this address. If that was you, please open this link by {{validUntil}}:\n{{link}}",
        "If it was not you, ignore this message. No more will come.",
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
    QuoteShared: {
      subject: "Quote {{quote}} for {{customer}}: {{subject}}",
      body: letter(
        "An order for {{customer}} is waiting for a decision: {{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "Total: {{total}}\nValid until: {{validUntil}}",
        given("link", "You can see and accept it here:\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "Quote {{quote}} is valid until {{validUntil}}: {{subject}}",
      body: letter(
        "Our quote ends soon: {{subject}}",
        "{{items}}",
        "Total: {{total}}\nValid until: {{validUntil}}",
        given("link", "You can see and accept it here:\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "Quote {{quote}} accepted: {{subject}}",
      body: letter(
        "Thank you for accepting quote {{quote}}. This is what we have agreed on: {{subject}}",
        "{{items}}",
        `Total: {{total}}\n${details(["Deposit: ", "deposit"], ["Rest: ", "rest"])}`,
        "{{#deposit}}What happens next: the deposit is due on {{dueOn}} and the rest on {{restOn}}. You get an invoice for each of them in a mail of its own.{{/deposit}}{{^deposit}}What happens next: you get the invoice in a mail of its own. It is due on {{dueOn}}.{{/deposit}}",
        "You can see and pay the invoice here:\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "Quote {{quote}}: answer from {{actor}}",
      body: letter(
        "{{actor}} has written about your quote “{{subject}}”:",
        "{{message}}",
        "You can see the quote and answer here:\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}: message from {{actor}}",
      body: letter(
        "{{actor}} has written about the project “{{project}}”:",
        "{{message}}",
        "You can see the project and answer here:\n{{link}}",
      ),
    },
    TaskWaiting: {
      subject: "{{project}} – to be confirmed: {{task}}",
      body: letter(
        "In the project “{{project}}” this task waits for your confirmation: {{task}}",
        given("dueOn", "It is due on {{dueOn}}."),
        "You can confirm it or give it back here:\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}} – {{event}}: {{task}}",
      body: letter(
        "This is what was answered to the task “{{task}}” in the project “{{project}}”.",
        "Answer: {{event}}",
        given("details", "{{details}}"),
        given("message", "Note: {{message}}"),
        "You can see the project here:\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "Your commission: {{amount}}",
      body: letter(
        "We have added {{amount}} of affiliate commission to the credit of your account. Thank you for recommending us.",
      ),
    },
    PayoutRequested: {
      subject: "Payout of {{amount}} requested",
      body: letter(
        "We have received your request to pay out {{amount}}. We will send it to the bank account of {{holder}} that ends in {{ending}}, and write to you once it is on its way.",
        "If you did not request this, please contact us at once.",
      ),
    },
    PayoutSent: {
      subject: "Payout of {{amount}} sent",
      body: letter(
        "We have sent {{amount}} to the bank account of {{holder}} that ends in {{ending}}.",
        "Reference: {{reference}}",
      ),
    },
    PayoutDeclined: {
      subject: "Payout of {{amount}} declined",
      body: letter(
        "We cannot make the payout of {{amount}} that you requested.",
        "Reason: {{reason}}",
        "The amount is available in your account again.",
      ),
    },
    AffiliateMonthly: {
      subject: "Your affiliate figures: {{period}}",
      body: letter(
        "These are your figures as an affiliate for {{period}}.",
        "Services ordered: {{referred}}\nCommission earned: {{earned}}\nCommission paid out: {{paidOut}}",
        "This is how your commission stands today.",
        "Ready to be paid out: {{payable}}\nNot confirmed yet: {{maturing}}",
        "You can see all of it here:\n{{link}}",
      ),
    },
    Statement: {
      subject: "Statement of your account: {{period}}",
      body: letter(
        "Attached is the statement of your account for {{period}}.",
        "Balance at the end: {{closing}}",
        given("link", "You can also see it here:\n{{link}}"),
      ),
    },
    TaxIdUnknown: {
      subject: "We could not confirm your VAT number",
      body: letter(
        "The tax authority does not know the VAT number {{taxId}} that is in your account.",
        "As long as your number is not confirmed, we charge taxes as for everyone without one.",
        "Please check the number here:\n{{link}}",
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
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} wrote a mail to ticket {{ticket}}, but has no part in it. Only the staff see the message until someone lets it in:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "Ticket {{ticket}} has been given to you. The latest message, from {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffProfileChanged: {
      subject: "{{customer}} has changed their details",
      body: paragraphs(
        "{{customer}} has changed the details of the account:",
        "{{changes}}",
        "The customer is here:\n{{link}}",
      ),
    },
    StaffFileReceived: {
      subject: "File from {{customer}}: {{file}}",
      body: paragraphs(
        "{{customer}} has uploaded the file “{{file}}”.",
        "The files of the customer are here:\n{{link}}",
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
    StaffKeyEnding: {
      subject: "API key “{{description}}” ends on {{until}}",
      body: paragraphs(
        "Your API key “{{description}}”, which ends in {{ending}}, works until {{until}}. Programs that use it are refused after that.",
        given("at", "Last used: {{at}}"),
        "A key that takes its place has the same rights. The one before works on for some days, so that you can enter the new one in peace:\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "Ticket left waiting: {{subject}} ({{rule}})",
      body: paragraphs(
        "Ticket {{ticket}} is left waiting. The rule “{{rule}}” has found it. The latest message, from {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "Answer due {{dueBy}}: {{subject}}",
      body: paragraphs(
        "An answer in ticket {{ticket}} is due by {{dueBy}}. What waits for it, from {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "Not sent: answer to {{subject}}",
      body: paragraphs(
        "Your answer in ticket {{ticket}} of {{customer}} was not sent. It waits there as a draft.",
        "Reason: {{reason}}",
        "The last message in the ticket:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "News: {{subject}}",
      body: paragraphs(
        "{{actor}} has done something in ticket {{ticket}}, which you watch:",
        "{{event}}",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffMention: {
      subject: "{{actor}} names you: {{subject}}",
      body: paragraphs("{{actor}} has named you in a note in ticket {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "News: {{project}}",
      body: paragraphs(
        "{{actor}} has done something in the project “{{project}}”, which you watch:",
        "{{event}}",
        "{{link}}",
      ),
    },
    StaffProjectMention: {
      subject: "{{actor}} names you: {{project}}",
      body: paragraphs("{{actor}} has named you in a message in the project “{{project}}”:", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "Cancellation: {{product}}{{#domain}} – {{domain}}{{/domain}}",
      body: paragraphs(
        "{{customer}} wants this service to end: {{product}}{{#domain}} – {{domain}}{{/domain}}",
        "When: {{endsOn}}",
        given("reason", "Reason: {{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "Quote {{quote}} – {{event}}",
      body: paragraphs(
        "{{customer}} has answered this quote: {{subject}}",
        "Quote: {{quote}}\nAnswer: {{event}}\nTotal: {{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "Quote {{quote}} – {{#event}}{{event}}{{/event}}{{^event}}message from {{customer}}{{/event}}",
      body: paragraphs(
        "{{customer}} has written about this quote: {{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "To do: {{todo}}",
      body: paragraphs(
        "This is to be done: {{todo}}",
        given("dueOn", "Until: {{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}: {{count}} new",
      body: paragraphs("New in the view “{{view}}”: {{count}}", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "Reports: {{period}}",
      body: "Period: {{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "Daily work of {{day}}{{#failures}}: {{failures}} failed{{/failures}}",
      body: paragraphs(
        "This was done on {{day}}:",
        "{{details}}",
        given("failures", "Failed: {{failures}}"),
        given("heldBack", "Waiting for approval:\n{{heldBack}}"),
        "Everything in detail:\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} names you: {{customer}}",
      body: paragraphs("{{actor}} has named you in a note about {{customer}}:", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "Daily digest, {{day}}",
      body: "What came in since the last digest:\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "Failed: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "This task has failed: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Reason: {{reason}}",
        "You can repeat or dismiss it here:\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "Disputed: {{amount}} of {{customer}}",
      body: paragraphs(
        "{{customer}} disputes {{amount}} of payment {{payment}} through {{provider}}. Reason: {{reason}}",
        "{{#dueBy}}It can be answered until {{dueBy}}.{{/dueBy}}{{^dueBy}}Nothing needs to be answered for now.{{/dueBy}}",
        "The dispute is here:\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "Dispute decided: {{amount}} of {{customer}}",
      body: paragraphs(
        "The dispute of {{customer}} about {{amount}} of payment {{payment}} through {{provider}} is decided.",
        "{{event}}",
        "The dispute is here:\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "Refund failed: {{customer}}",
      body: paragraphs(
        "{{customer}} did not get a refund: {{event}}",
        "What was booked for it stays until you settle it. The payment is here:\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "E-invoice for {{customer}}: {{event}}",
      body: paragraphs(
        "{{event}}",
        "Customer: {{customer}}",
        given("reason", "The access point says: {{reason}}"),
        "The invoice is here:\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs(
        "{{event}}",
        "wsctl tries every minute to connect to the server from the machine on which it runs. What it found last is here:\n{{link}}",
      ),
    },
    StaffMailReturned: {
      subject: "Mail to {{email}} came back",
      body: paragraphs(
        "A mail could not be delivered to {{email}}.",
        given("customer", "Customer: {{customer}}"),
        "The mail server says: {{reason}}",
        "Mails to this address are probably not read by anybody. You are not told of others that come back from there within a month. The mail is here:\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "Campaign stopped: {{event}}",
      body: paragraphs(
        "The campaign “{{event}}” is not going on.",
        "Reason: {{reason}}",
        "Once that is settled, you can let it begin or go on here:\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "Too many failed sign-ins as {{email}}",
      body: paragraphs(
        "Someone in the network {{network}} has tried to sign in as staff too often without success, the last time as {{email}}.",
        "Nobody can sign in from there with a password until {{until}}.",
        "If that was not you or a colleague, look at what else came from there and block the network for longer if needed:\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "Event: {{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "You will find it here:\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "Accept invitation",
    see_members: "Open members",
    see_accounts: "Open accounts",
    answer: "Reply",
    check_details: "Check details",
    choose_password: "Choose a password",
    keep_second_step: "Keep second step",
    take_back: "Take back address",
    see_password: "Show password",
    confirm_address: "Confirm address",
    open: "Open",
    pay: "Pay now",
    rate: "Rate our help",
    see_account: "Open your account",
    see_issue: "View details",
    see_blocks: "View blocked networks",
    see_commissions: "View commissions",
    see_customer: "Open customer",
    see_day: "View daily work",
    replace_key: "Replace key",
    see_differences: "View differences",
    see_dispute: "Open dispute",
    see_domain: "View domain",
    order_domain: "Register domain",
    order_product: "Order now",
    see_failures: "View failed work",
    see_invoice: "View invoice",
    see_credit: "View credit",
    see_notes: "View notes",
    see_order: "Open order",
    see_payment: "Open payment",
    see_pay_methods: "View payment methods",
    see_project: "View project",
    see_files: "View files",
    see_quote: "View quote",
    see_service: "View service",
    see_services: "View services",
    see_mail: "View mail",
    see_campaign: "Open campaign",
    see_servers: "View servers",
    see_statement: "View statement",
    see_ticket: "Open ticket",
    see_todo: "Open to-do",
    see_view: "Open view",
    sign_in: "Sign in",
    see_sign_ins: "See your sign-ins",
  },
  greeting: (name) => (name === null ? "Hello," : `Hello ${name},`),
  signature: (company) => `Kind regards\n${company}`,
  border: "Please write your answer above this line",
  refusal: {
    unreadable: "This message cannot be read.",
    too_large: "This message is too large.",
    no_sender: "This message does not say who sent it.",
    empty: "This message is empty.",
    no_department: "Nobody here has this address.",
    customers_only: "This address only takes messages from customers.",
    replies_only: "This address only takes answers to tickets. Please write to us on our website instead.",
    ticket_closed: "This ticket is closed. Please write a new message, without its number in the subject.",
  },
  trial: {
    subject: "A mail from wsctl",
    body: letter("wsctl sent this mail through {{way}}. It works."),
  },
  item: (description, amount) => `${description}: ${amount}`,
  changed: (what, before, after) => `${what}: ${before} → ${after}`,
  findings: { taken: "Taken over:", open: "Waiting for your decision:", more: "The page has more of them." },
  fault: "Error in wsctl; details in the log of the program",
  undelivered: (failed, of) => `${failed} of ${of} mails not delivered`,
  repriced: ({ cycle, next, now }) =>
    cycle === null ? `${next} instead of ${now}` : `${next} instead of ${now} (${cycle})`,
  renewal: {
    automatic: (price) => `It will be renewed as soon as the renewal is paid. The renewal costs ${price}.`,
    paid: "The renewal is paid and will be carried out. You do not need to do anything.",
    off: "Automatic renewal is off. If you want to keep the domain, please renew it in time.",
  },
  ending: {
    news: "You get this message because you asked for news and offers. You can unsubscribe here:",
    following: "Which of these messages come, and to whom, is set here:",
    follower: "You get this message because you follow our network status. You can unsubscribe here:",
  },
  reports: {
    entries: "Entries",
    tooLarge: "No file, as it would be too large for a mail",
  },
  signInChange: {
    password: "Your password was changed",
    password_removed: "Your password was removed. You sign in without it from now on.",
    mail_codes_on: "Codes by mail for signing in were turned on",
    mail_codes_off: "Codes by mail for signing in were turned off. No new password can be chosen by mail either.",
    notices: "You get fewer mails about your sign-in from now on, as chosen under “Sign-in and security”",
    authenticator_added: "An authenticator was set up",
    authenticator_removed: "The authenticator was removed",
    passkey_added: "A passkey was added",
    passkey_removed: "A passkey was removed",
    identity_added: "An account at another service was connected. You can sign in with it.",
    identity_removed: "An account at another service was disconnected",
    application_allowed:
      "An application of ours now learns who you are when you sign in there with your sign-in here. You can withdraw that under “Sign-in and security”.",
    recovery_codes: "New recovery codes were made. The old ones no longer work.",
    recovery_code_used: "Someone signed in with one of your recovery codes",
    second_steps_removed: "Two-step sign-in was removed for you, so that your password alone is enough",
    let_in: "A browser was let in from one of your other devices, without the second step",
  },
  disputeOutcome: {
    won: "The dispute is won. The money is yours.",
    takenBack:
      "The dispute is lost. The payment has left the books, and the invoices that it paid are to be paid again.",
    refunded: "The dispute is lost. The payment provider gives the money back, which is booked as a refund.",
    left: "The dispute is lost, but the payment is still in the books: some of it went back before, the customer took back only a part, or the credit that came of it is spent. Decide on the payment what becomes of it.",
  },
  sample: {
    customer: "Sam Taylor",
    message: "Thank you for your message.\n\nWe have looked into it, and everything works again.",
    name: "Sam Taylor",
    product: "Web hosting M",
    project: "Website relaunch",
    status: "In progress",
    reason: "Payment overdue",
    event: "Priority: Medium → High",
    rule: "Nobody has answered for a day",
    subject: "Question about my website",
  },
};
