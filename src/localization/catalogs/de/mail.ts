import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

// The first sentence after the greeting goes on after a comma and begins with a small letter.

const service = "{{product}}{{#domain}} für {{domain}}{{/domain}}";
const paidMeanwhile = "Falls Sie inzwischen bezahlt haben, betrachten Sie diese Nachricht bitte als gegenstandslos.";

export const mail: Messages["mail"] = {
  ...templates,
  draft: {
    Welcome: {
      subject: "Willkommen bei {{company}}",
      body: letter(
        "vielen Dank, dass Sie bei uns ein Konto eingerichtet haben.",
        "Mit der Adresse {{email}} melden Sie sich hier an:\n{{link}}",
      ),
    },
    VerifyEmail: {
      subject: "Bitte bestätigen Sie Ihre E-Mail-Adresse",
      body: letter(
        "bitte öffnen Sie innerhalb von 24 Stunden diesen Link, um Ihre E-Mail-Adresse zu bestätigen:\n{{link}}",
        "Falls Sie das nicht veranlasst haben, können Sie diese Nachricht ignorieren.",
      ),
    },
    ResetPassword: {
      subject: "Passwort zurücksetzen",
      body: letter(
        "für Ihr Konto bei {{company}} wurde ein neues Passwort angefordert. Falls Sie das waren, legen Sie es innerhalb einer Stunde hier fest:\n{{link}}",
        "Andernfalls ignorieren Sie diese Nachricht bitte. Ihr Passwort bleibt dann unverändert.",
      ),
    },
    Invitation: {
      subject: "Ihr Konto bei {{company}}",
      body: letter(
        "für Sie wurde ein Konto bei {{company}} eingerichtet. Sie melden sich mit der Adresse {{email}} an.",
        "Bitte legen Sie innerhalb von 7 Tagen hier ein Passwort fest:\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "Einladung zum Konto von {{customer}}",
      body: letter(
        "{{customer}} lädt Sie zum eigenen Konto bei {{company}} ein.",
        "Bitte öffnen Sie innerhalb von 7 Tagen diesen Link, um die Einladung anzunehmen. Falls Sie sich bereits bei {{company}} anmelden, tun Sie das weiterhin wie bisher:\n{{link}}",
        "Falls Sie diese Einladung nicht erwartet haben, können Sie diese Nachricht ignorieren.",
      ),
    },
    OwnerChanged: {
      subject: "Das Konto von {{customer}} gehört jetzt jemand anderem",
      body: letter(
        "das Konto von {{customer}} bei {{company}} gehört ab jetzt {{owner}}.",
        "Falls Sie das nicht erwartet haben, wenden Sie sich bitte umgehend an uns.",
      ),
    },
    EmailChanged: {
      subject: "Ihre Adresse für die Anmeldung wurde geändert",
      body: letter(
        "bei {{company}} melden Sie sich ab jetzt mit {{email}} an und nicht mehr mit dieser Adresse.",
        "Falls Sie das nicht veranlasst haben, wenden Sie sich bitte umgehend an uns. Möglicherweise kann sich jemand anderes in Ihrem Namen anmelden.",
      ),
    },
    SignInChanged: {
      subject: "Ihre Anmeldung bei {{company}} wurde geändert",
      body: letter(
        "an Ihrer Anmeldung bei {{company}} hat sich etwas geändert: {{change}}",
        "Falls Sie das nicht waren, legen Sie bitte umgehend ein neues Passwort fest und wenden Sie sich an uns. Möglicherweise kann sich jemand anderes in Ihrem Namen anmelden.",
      ),
    },
    AddressChanged: {
      subject: "Ihre E-Mail-Adresse wurde geändert",
      body: letter(
        "das Konto bei {{company}}, zu dem diese Adresse gehörte, verwendet jetzt {{email}}. An die bisherige Adresse schreiben wir nicht mehr.",
        "Falls Sie das nicht veranlasst haben, wenden Sie sich bitte umgehend an uns. Möglicherweise hat jemand anderes Zugriff auf das Konto.",
      ),
    },
    OrderConfirmation: {
      subject: "Ihre Bestellung {{order}}",
      body: letter(
        "vielen Dank für Ihre Bestellung {{order}}:",
        "{{items}}",
        "Gesamtbetrag: {{total}}",
        given("link", "Die Rechnung finden Sie hier:\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "Rechnung {{invoice}}",
      body: letter(
        "hier ist Ihre Rechnung {{invoice}}:",
        "{{items}}",
        "Gesamtbetrag: {{total}}\nNoch zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Hier können Sie die Rechnung ansehen und bezahlen:\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "Erinnerung: Rechnung {{invoice}} ist am {{dueOn}} fällig",
      body: letter(
        "die Rechnung {{invoice}} ist am {{dueOn}} fällig. Noch zu zahlen: {{balance}}.",
        "Hier können Sie die Rechnung bezahlen:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "Überfällig: Rechnung {{invoice}}",
      body: letter(
        "die Rechnung {{invoice}} war am {{dueOn}} fällig. Noch zu zahlen: {{balance}}.",
        "Bitte bezahlen Sie bald, damit Ihre Dienste nicht unterbrochen werden:\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "Zahlung für Rechnung {{invoice}} erhalten",
      body: letter(
        "vielen Dank für Ihre Zahlung. Die Rechnung {{invoice}} über {{total}} ist bezahlt.",
        "Sie finden die Rechnung hier:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Zahlung für Rechnung {{invoice}} fehlgeschlagen",
      body: letter(
        "die Rechnung {{invoice}} konnte nicht mit Ihrem gespeicherten Zahlungsmittel bezahlt werden.",
        "Noch zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Bitte prüfen Sie das Zahlungsmittel oder bezahlen Sie die Rechnung hier:\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `Ihr Dienst ist bereit: ${service}`,
      body: letter(
        `Ihr Dienst ${service} ist eingerichtet.`,
        details(
          ["Server: ", "server"],
          ["IP-Adresse: ", "ip"],
          ["Nameserver: ", "nameservers"],
          ["Benutzername: ", "username"],
          ["Passwort: ", "password"],
        ),
        "Hier können Sie den Dienst verwalten:\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `Dienst gesperrt: ${service}`,
      body: letter(
        `Ihr Dienst ${service} wurde gesperrt.`,
        "Grund: {{reason}}",
        "Einzelheiten finden Sie hier:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Dienst wieder aktiv: ${service}`,
      body: letter(`Ihr Dienst ${service} ist wieder aktiv.`, "Hier können Sie ihn verwalten:\n{{link}}"),
    },
    DomainRegistered: {
      subject: "Domain {{domain}} registriert",
      body: letter(
        "die Domain {{domain}} ist jetzt{{#expiresOn}} bis zum {{expiresOn}}{{/expiresOn}} für Sie registriert.",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "Transfer der Domain {{domain}} abgeschlossen",
      body: letter(
        "die Domain {{domain}} wurde zu uns transferiert.{{#expiresOn}} Sie ist bis zum {{expiresOn}} registriert.{{/expiresOn}}",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "Domain {{domain}} verlängert",
      body: letter(
        "die Domain {{domain}} wurde{{#expiresOn}} bis zum {{expiresOn}}{{/expiresOn}} verlängert.",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "wir haben Ihre Anfrage {{ticket}} erhalten und antworten Ihnen so bald wie möglich.",
        given("link", "Den Verlauf finden Sie hier:\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "auf Ihre Anfrage {{ticket}} gibt es eine Antwort:",
        "{{message}}",
        given("link", "Hier können Sie darauf antworten:\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "Ihre Nachricht wurde nicht angenommen",
      body: letter(
        "Ihre Nachricht{{#subject}} „{{subject}}“{{/subject}} wurde nicht angenommen, und niemand hat sie gelesen.",
        "{{reason}}",
      ),
    },
    QuoteDelivered: {
      subject: "Angebot {{quote}}: {{subject}}",
      body: letter(
        "wir haben ein Angebot für Sie erstellt: {{subject}}",
        "{{items}}",
        "Gesamtbetrag: {{total}}\nGültig bis: {{validUntil}}",
        given("link", "Hier können Sie das Angebot ansehen und annehmen:\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "Ihre Provision: {{amount}}",
      body: letter(
        "wir haben Ihrem Kontoguthaben {{amount}} Partnerprovision gutgeschrieben. Vielen Dank für Ihre Empfehlungen.",
      ),
    },
    TaxIdUnknown: {
      subject: "Ihre USt-IdNr. konnte nicht bestätigt werden",
      body: letter(
        "die Steuerbehörde kennt die USt-IdNr. {{taxId}} nicht, die in Ihrem Konto steht.",
        "Solange keine Nummer bestätigt ist, berechnen wir Steuern wie bei allen, die keine haben.",
        "Bitte prüfen Sie die Nummer hier:\n{{link}}",
      ),
    },
    StaffNewOrder: {
      subject: "Neue Bestellung {{order}}",
      body: paragraphs("Bestellung {{order}} von {{customer}}:", "{{items}}", "Gesamtbetrag: {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} schreibt in der Anfrage {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} hat eine E-Mail zur Anfrage {{ticket}} geschrieben, ist daran aber nicht beteiligt. Nur das Team sieht die Nachricht, bis jemand sie aufnimmt:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "Die Anfrage {{ticket}} ist jetzt Ihnen zugewiesen. Die letzte Nachricht, von {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffProfileChanged: {
      subject: "{{customer}} hat Angaben geändert",
      body: paragraphs(
        "{{customer}} hat Angaben zum Konto geändert:",
        "{{changes}}",
        "Hier geht es zum Konto:\n{{link}}",
      ),
    },
    StaffFailure: {
      subject: "Fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Diese Aufgabe ist fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Grund: {{reason}}",
        "Hier können Sie die Aufgabe wiederholen oder verwerfen:\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "Zu viele Fehlversuche bei der Anmeldung als {{email}}",
      body: paragraphs(
        "Jemand aus dem Netz {{network}} hat zu oft vergeblich versucht, sich beim Team anzumelden, zuletzt als {{email}}.",
        "Bis {{until}} kann sich von dort niemand anmelden.",
        "Wenn das weder Sie noch jemand aus dem Team war, sehen Sie nach, was sonst von dort kam, und sperren Sie das Netz bei Bedarf für länger:\n{{link}}",
      ),
    },
  },
  greeting: (name) => (name === null ? "Guten Tag," : `Guten Tag ${name},`),
  signature: (company) => `Mit freundlichen Grüßen\n${company}`,
  border: "Bitte antworten Sie oberhalb dieser Zeile",
  refusal: {
    unreadable: "Diese Nachricht lässt sich nicht lesen.",
    too_large: "Diese Nachricht ist zu groß.",
    no_sender: "Diese Nachricht nennt niemanden, der sie gesendet hat.",
    empty: "Diese Nachricht ist leer.",
    no_department: "Diese Adresse gibt es hier nicht.",
    customers_only: "Diese Adresse nimmt nur Nachrichten unserer Kundschaft an.",
    ticket_closed:
      "Diese Anfrage ist geschlossen. Bitte schreiben Sie eine neue Nachricht, ohne deren Nummer im Betreff.",
  },
  trial: {
    subject: "Eine E-Mail von wsctl",
    body: letter("diese E-Mail wurde über das E-Mail-Konto {{account}} gesendet. Es funktioniert."),
  },
  item: (description, amount) => `${description}: ${amount}`,
  changed: (what, before, after) => `${what}: ${before} → ${after}`,
  unsubscribe:
    "Sie erhalten diese Nachricht, weil Sie Neuigkeiten und Angebote wünschen. Hier können Sie sie abbestellen:",
  sample: {
    customer: "Kim Schneider",
    message: "Vielen Dank für Ihre Nachricht.\n\nWir haben das geprüft. Jetzt funktioniert alles wieder.",
    name: "Kim Schneider",
    product: "Webhosting M",
    reason: "Zahlung überfällig",
    subject: "Frage zu meiner Website",
  },
};
