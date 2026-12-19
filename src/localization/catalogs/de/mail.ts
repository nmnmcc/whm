import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

// The first sentence after the greeting goes on after a comma and begins with a small letter.

const service = "{{product}}{{#domain}} für {{domain}}{{/domain}}";
const paidMeanwhile = "Falls Sie inzwischen bezahlt haben, betrachten Sie diese Nachricht bitte als gegenstandslos.";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "Willkommen",
    VerifyEmail: "E-Mail-Adresse bestätigen",
    ResetPassword: "Passwort zurücksetzen",
    Invitation: "Einladung zu einem Konto",
    EmailChanged: "E-Mail-Adresse geändert",
    OrderConfirmation: "Bestellbestätigung",
    InvoiceCreated: "Neue Rechnung",
    InvoiceReminder: "Zahlungserinnerung",
    InvoiceOverdue: "Rechnung überfällig",
    InvoicePaid: "Zahlung erhalten",
    PaymentFailed: "Automatische Zahlung fehlgeschlagen",
    ServiceWelcome: "Dienst eingerichtet",
    ServiceSuspended: "Dienst gesperrt",
    ServiceUnsuspended: "Dienst wieder aktiv",
    DomainRegistered: "Domain registriert",
    DomainTransferred: "Domain transferiert",
    DomainRenewed: "Domain verlängert",
    TicketOpened: "Anfrage erhalten",
    TicketReplied: "Antwort auf ein Ticket",
    QuoteDelivered: "Angebot",
    CommissionPaid: "Provision ausgezahlt",
    Custom: "Nachricht vom Team",
    StaffNewOrder: "Ans Team: neue Bestellung",
    StaffTicket: "Ans Team: Nachricht in einem Ticket",
    StaffFailure: "Ans Team: fehlgeschlagene Aufgabe",
  },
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
    EmailChanged: {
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
    StaffNewOrder: {
      subject: "Neue Bestellung {{order}}",
      body: paragraphs("Bestellung {{order}} von {{customer}}:", "{{items}}", "Gesamtbetrag: {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} schreibt im Ticket {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "Fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Diese Aufgabe ist fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Grund: {{reason}}",
        "Hier können Sie die Aufgabe wiederholen oder verwerfen:\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "Der ausgezahlte Betrag",
    balance: "Was von der Rechnung noch zu zahlen ist",
    company: "Der Name Ihrer Firma",
    customer: "Der Name des Kunden oder Gastes",
    domain: "Der Domainname",
    dueOn: "Der Tag, bis zu dem die Rechnung zu bezahlen ist",
    email: "Die E-Mail-Adresse, mit der man sich anmeldet",
    expiresOn: "Der Tag, bis zu dem die Domain registriert ist",
    greeting: "Die Anrede, mit dem Namen, falls er bekannt ist",
    invoice: "Die Nummer der Rechnung",
    ip: "Die IP-Adresse des Dienstes",
    items: "Was bestellt oder berechnet wurde, mit den Beträgen, je eine Zeile",
    link: "Die Adresse der Seite, um die es geht",
    message: "Was im Ticket geschrieben wurde",
    name: "Der Name der angeschriebenen Person, falls er bekannt ist",
    nameservers: "Die Nameserver für die Domain",
    order: "Die Nummer der Bestellung",
    password: "Das Passwort des Dienstes",
    product: "Der Name des Produkts",
    quote: "Die Nummer des Angebots",
    reason: "Der Grund",
    server: "Der Name des Servers",
    signature: "Die Grußformel mit dem Namen Ihrer Firma",
    subject: "Worum es im Ticket, im Angebot oder bei der Aufgabe geht",
    task: "Was zu tun war",
    ticket: "Die Nummer des Tickets",
    total: "Der Gesamtbetrag",
    username: "Der Benutzername des Dienstes",
    validUntil: "Der letzte Tag, an dem das Angebot angenommen werden kann",
  },
  greeting: (name) => (name === null ? "Guten Tag," : `Guten Tag ${name},`),
  signature: (company) => `Mit freundlichen Grüßen\n${company}`,
  item: (description, amount) => `${description}: ${amount}`,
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
