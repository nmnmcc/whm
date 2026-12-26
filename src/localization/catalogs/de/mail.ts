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
    SignInCode: {
      subject: "Ihr Code für {{company}}",
      body: letter(
        "mit diesem Code melden Sie sich bei {{company}} an oder legen dort ein neues Passwort fest:\n{{code}}",
        "Er gilt 10 Minuten lang und nur in dem Browser, in dem er angefordert wurde. Bitte geben Sie ihn nicht weiter. Bei {{company}} wird Sie niemand danach fragen.",
        "Gerät: {{device}}\nNetzadresse: {{origin}}",
        "Falls Sie keinen Code angefordert haben, können Sie diese Nachricht ignorieren. Ohne ihn kommt niemand hinein.",
      ),
    },
    AccountCode: {
      subject: "Ihr Code für {{company}}",
      body: letter(
        "mit diesem Code bestätigen Sie Ihre E-Mail-Adresse für ein neues Konto bei {{company}}:\n{{code}}",
        "Er gilt 10 Minuten lang und nur in dem Browser, in dem er angefordert wurde. Bitte geben Sie ihn nicht weiter. Bei {{company}} wird Sie niemand danach fragen.",
        "Gerät: {{device}}\nNetzadresse: {{origin}}",
        "Falls Sie kein Konto möchten, können Sie diese Nachricht ignorieren. Ohne den Code wird keines angelegt.",
      ),
    },
    PhoneCode: {
      subject: "Ihr Code für das Telefonat mit {{company}}",
      body: letter(
        "jemand telefoniert gerade mit {{company}} und meldet sich mit Ihrem Namen. Wenn Sie das sind, nennen Sie jetzt diesen Code:\n{{code}}",
        "Er gilt einmal und 10 Minuten lang. Falls Sie uns nicht angerufen haben, geben Sie ihn nicht weiter, wer auch immer danach fragt, und sagen Sie uns bitte Bescheid.",
      ),
    },
    MailCodesOff: {
      subject: "Keine Codes per E-Mail bei {{company}}",
      body: letter(
        "für Ihre Adresse bei {{company}} wurde ein Code per E-Mail angefordert. Es gibt keinen, weil Sie die Anmeldung mit solchen Codes ausgeschaltet haben.",
        "Bitte melden Sie sich mit Ihrem Passwort, einem Passkey oder einem verbundenen Dienst an. Falls Ihnen nichts davon mehr zur Verfügung steht, wenden Sie sich an uns. Wir helfen Ihnen weiter.",
        "Gerät: {{device}}\nNetzadresse: {{origin}}",
        "Falls Sie das nicht waren, ist nichts zu tun. Es hat sich niemand angemeldet.",
      ),
    },
    SignInServiceOff: {
      subject: "Anmeldung mit {{signInService}} bei {{company}} endet",
      body: letter(
        "die Anmeldung bei {{company}} mit Ihrem Konto bei {{signInService}} ist nicht mehr möglich. Ihr Konto bei {{company}} bleibt, wie es ist.",
        "Bitte geben Sie bei der Anmeldung die Adresse {{email}} ein. Wir senden Ihnen dann einen Code per E-Mail:\n{{link}}",
        "Danach können Sie dort unter „Sicherheit“ auch ein Passwort oder einen Passkey einrichten.",
      ),
    },
    PasswordLocked: {
      subject: "Zu viele falsche Passwörter bei {{company}}",
      body: letter(
        "für Ihre Adresse wurden bei {{company}} zu viele falsche Passwörter eingegeben. Deshalb wird von dort bis {{until}} keines mehr angenommen. Die anderen Wege zur Anmeldung funktionieren weiterhin.",
        "Gerät: {{device}}\nNetzadresse: {{origin}}",
        "Falls Sie das nicht waren, ist nichts zu tun. Es hat sich niemand angemeldet.",
      ),
    },
    SecondStepLocked: {
      subject: "Zu viele falsche Codes bei {{company}}",
      body: letter(
        "jemand ist bei Ihrer Anmeldung bei {{company}} über den ersten Schritt hinausgekommen und hat dann für den zweiten zu viele falsche Codes eingegeben. Deshalb wird von dort bis {{until}} keiner mehr angenommen. Es hat sich niemand angemeldet.",
        "Gerät: {{device}}\nNetzadresse: {{origin}}",
        "Wenn Sie das waren, ist nichts zu tun. Falls nicht, kennt womöglich jemand anderes Ihr Passwort. Bitte legen Sie ein neues fest:\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "Anmeldung in zwei Schritten bei {{company}} endet am {{until}}",
      body: letter(
        "unser Team wurde gebeten, den zweiten Schritt Ihrer Anmeldung bei {{company}} aufzuheben, weil er verloren gegangen sei. Er endet am {{until}}. Danach genügt Ihr Passwort allein.",
        "Falls Sie das nicht waren, kennt womöglich jemand anderes Ihr Passwort. Behalten Sie den zweiten Schritt hier bei und legen Sie dann ein neues Passwort fest:\n{{link}}",
        "Er bleibt auch bestehen, wenn Sie sich bis dahin mit dem zweiten Schritt anmelden.",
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
    InvitationDeclined: {
      subject: "{{invited}} hat die Einladung abgelehnt",
      body: letter(
        "{{invited}} möchte dem Konto von {{customer}} bei {{company}} nicht beitreten.",
        "Die Einladung ist nicht mehr gültig. In der Liste der Mitglieder können Sie eine neue senden.",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} bittet um eine neue Einladung",
      body: letter(
        "{{invited}} wollte die Einladung zum Konto von {{customer}} annehmen, sie war aber schon abgelaufen.",
        "In der Liste der Mitglieder können Sie die Einladung erneut senden:\n{{link}}",
        "Falls Sie diesen Zugang nicht mehr geben möchten, brauchen Sie nichts zu tun.",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} bittet um weitere Rechte",
      body: letter(
        "{{member}} möchte im Konto von {{customer}} mehr tun können.",
        "Rechte: {{permissions}}\nDauer: {{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "Sie können das innerhalb von 7 Tagen erlauben oder ablehnen:\n{{link}}",
        "Wenn Sie nichts tun, bleibt alles, wie es ist.",
      ),
    },
    PermissionsGranted: {
      subject: "Neue Rechte im Konto von {{customer}}",
      body: letter(
        "Sie haben jetzt diese Rechte im Konto von {{customer}} bei {{company}}: {{permissions}}.{{#until}} Sie enden am {{until}}.{{/until}}",
        "Hier geht es weiter:\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "Rechte im Konto von {{customer}} abgelehnt",
      body: letter(
        "Diese Rechte im Konto von {{customer}} bei {{company}} haben Sie nicht erhalten: {{permissions}}.",
        "Ihre bisherigen Rechte bleiben, wie sie sind.",
      ),
    },
    OwnerChanged: {
      subject: "Das Konto von {{customer}} gehört jetzt jemand anderem",
      body: letter(
        "das Konto von {{customer}} bei {{company}} gehört ab jetzt {{owner}}.",
        "Die bisher hinterlegten Zahlungsmittel sind gelöscht. Bis ein neues hinterlegt ist, wird nichts automatisch abgebucht, und neue Rechnungen sind selbst zu bezahlen.",
        "Falls Sie das nicht erwartet haben, wenden Sie sich bitte umgehend an uns.",
      ),
    },
    AccountsMerged: {
      subject: "Zwei Konten bei {{company}} sind jetzt eines",
      body: letter(
        "das Konto von {{other}} ({{email}}) bei {{company}} gehört jetzt zum Konto von {{customer}}. Seine Dienste, Domains, Rechnungen und Anfragen sind dort, und wer auf eines der beiden Zugriff hatte, hat ihn jetzt auf alles.",
        "Falls Sie das nicht erwartet haben, wenden Sie sich bitte umgehend an uns.",
      ),
    },
    AccountsSplit: {
      subject: "Ihr Konto bei {{company}} ist wieder eigenständig",
      body: letter(
        "das Konto von {{customer}} bei {{company}} ist nicht mehr mit dem von {{other}} ({{email}}) zusammengeführt. Jedes hat wieder seine eigenen Dienste, Domains, Rechnungen und Anfragen, und wer vorher nur auf eines der beiden Zugriff hatte, hat ihn jetzt wieder nur auf dieses.",
        "Falls Sie das nicht erwartet haben, wenden Sie sich bitte umgehend an uns.",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} möchte Ihnen das Konto von {{customer}} übergeben",
      body: letter(
        "{{owner}} möchte Ihnen das Konto von {{customer}} bei {{company}} übergeben.",
        "Es gehört Ihnen, sobald Sie annehmen. Bis {{until}} können Sie hier annehmen oder ablehnen:\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} übernimmt das Konto nicht",
      body: letter(
        "{{invited}} möchte das Konto von {{customer}} bei {{company}} nicht übernehmen.",
        "Das Konto gehört weiterhin Ihnen. Sie können es einem anderen Mitglied anbieten.",
      ),
    },
    AccountClosed: {
      subject: "Das Konto von {{customer}} ist geschlossen",
      body: letter(
        "das Konto von {{customer}} bei {{company}} ist geschlossen. Niemand kann sich dort mehr anmelden, und es wird nichts mehr berechnet.",
        "Falls Sie das nicht erwartet haben, wenden Sie sich bitte umgehend an uns. Wir können das Konto wieder öffnen.",
      ),
    },
    SignatureWanted: {
      subject: "Zu unterschreiben: {{file}}",
      body: letter(
        "bitte unterschreiben Sie „{{file}}“ und senden Sie es uns zurück.",
        given("dueOn", "Wir benötigen es bis {{dueOn}}."),
        "Hier können Sie die Datei herunterladen und unterschrieben hochladen:\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Ihre Adresse für die Anmeldung wurde geändert",
      body: letter(
        "bei {{company}} melden Sie sich ab jetzt mit {{email}} an und nicht mehr mit dieser Adresse.",
        "Falls Sie das nicht veranlasst haben, wenden Sie sich bitte umgehend an uns. Möglicherweise kann sich jemand anderes in Ihrem Namen anmelden.",
      ),
    },
    EmailReplaced: {
      subject: "Ihre Adresse für die Anmeldung wurde geändert",
      body: letter(
        "bei {{company}} melden Sie sich ab jetzt mit {{email}} an und nicht mehr mit dieser Adresse.",
        "Falls Sie das nicht veranlasst haben, können Sie es hier bis {{until}} zurücknehmen. Dann werden alle Geräte abgemeldet, und Sie legen ein neues Passwort fest:\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "Ihre Anmeldung bei {{company}} wurde geändert",
      body: letter(
        "an Ihrer Anmeldung bei {{company}} hat sich etwas geändert: {{change}}",
        "Falls Sie das nicht waren, legen Sie bitte umgehend ein neues Passwort fest und wenden Sie sich an uns. Möglicherweise kann sich jemand anderes in Ihrem Namen anmelden.",
      ),
    },
    NewSignIn: {
      subject: "Neue Anmeldung bei {{company}}",
      body: letter(
        "jemand hat sich in Ihrem Namen bei {{company}} angemeldet, mit einem Browser, den Sie dort noch nicht verwendet haben, oder nicht mehr, seit Sie überall abgemeldet wurden.",
        "Zeit: {{at}}\nGerät: {{device}}\nNetzadresse: {{origin}}",
        "Wenn Sie das waren, ist nichts zu tun. Falls nicht, legen Sie bitte umgehend ein neues Passwort fest und melden Sie sich überall sonst ab:\n{{link}}",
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
    OrderCancelled: {
      subject: "Ihre Bestellung {{order}} wurde storniert",
      body: letter(
        "Ihre Bestellung {{order}} wurde storniert.",
        given("message", "{{message}}"),
        "Hier sehen Sie die Bestellung:\n{{link}}",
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
        "die Rechnung {{invoice}} war am {{dueOn}} fällig und ist noch nicht bezahlt. Dies ist die {{notice}}. Mahnung.",
        "Noch zu zahlen: {{balance}}\nÜberfällig: {{daysLate}}",
        given("suspendOn", "Geht die Zahlung nicht vorher ein, wird Ihr Dienst am {{suspendOn}} gesperrt."),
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
    PaymentPending: {
      subject: "Zahlung für {{invoice}} unterwegs",
      body: letter(
        "Ihre Zahlung für {{invoice}} ist unterwegs. Es kann einige Tage dauern, bis das Geld eingeht.",
        "Betrag: {{balance}}",
        "Sie müssen nichts tun und sollten nicht noch einmal bezahlen. Wir schreiben Ihnen, sobald das Geld eingegangen ist oder falls die Zahlung fehlschlägt. Wir warten bis zum {{awaitedUntil}} darauf und senden Ihnen vorher keine Erinnerungen.",
        "Den Stand sehen Sie hier:\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Zahlung fehlgeschlagen: {{invoice}}",
      body: letter(
        "Ihre Zahlung für {{invoice}} ist fehlgeschlagen.",
        "Noch zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Bitte prüfen Sie das Zahlungsmittel oder bezahlen Sie hier:\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "Wir buchen {{balance}} für {{invoice}} am {{day}} ab",
      body: letter(
        "Wir buchen {{invoice}} am {{day}} automatisch ab.",
        "Betrag: {{balance}}\nZahlungsmittel: {{description}}",
        "Wenn Sie anders bezahlen möchten, können Sie das bis dahin hier tun:\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "Nichts hinterlegt für {{invoice}}",
      body: letter(
        "Wir wollten {{invoice}} automatisch abbuchen, aber dafür ist kein Zahlungsmittel hinterlegt.",
        "Noch zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Bitte bezahlen Sie hier. Dort können Sie auch ein Zahlungsmittel für das nächste Mal hinterlegen:\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "Ihre Karte {{description}} läuft diesen Monat ab",
      body: letter(
        "Ihre Karte {{description}} ist bis {{validUntil}} gültig. Danach können wir Verlängerungen nicht mehr darüber abbuchen.",
        "Wenn Ihre Bank Ihnen eine neue Karte geschickt hat, hinterlegen Sie sie bitte oder tragen Sie hier das neue Ablaufdatum ein:\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "Zahlungserinnerung: {{invoice}}",
      body: letter(
        "zu diesen Rechnungen ist noch etwas offen: {{invoice}}.",
        details(["Noch zu zahlen: ", "balance"], ["Fällig am: ", "dueOn"], ["Überfällig: ", "daysLate"]),
        given(
          "awaitedUntil",
          "Wie vereinbart erwarten wir Ihre Zahlung bis {{awaitedUntil}}. Bis dahin wird nichts gesperrt, und Sie erhalten keine weiteren Mahnungen.",
        ),
        given("link", "Hier können Sie bezahlen:\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "Gemeinsam bezahlen: {{invoice}}",
      body: letter(
        "Sie können diese Rechnungen mit einer einzigen Zahlung begleichen: {{invoice}}.",
        "Zusammen zu zahlen: {{balance}}\nZuerst fällig am: {{dueOn}}",
        "Hier können Sie bezahlen:\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "Rechnung für {{customer}}: {{invoice}}",
      body: letter(
        "{{customer}} bittet Sie, diese Zahlung zu übernehmen: {{invoice}}.",
        given("message", "{{message}}"),
        "Zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Hier können Sie bis {{validUntil}} ohne Konto bezahlen:\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "Zahlung für {{invoice}} erhalten",
      body: letter("vielen Dank für Ihre Zahlung. {{invoice}} von {{customer}} über {{total}} ist bezahlt."),
    },
    PaymentRefunded: {
      subject: "Erstattung zu Rechnung {{invoice}}",
      body: letter(
        "wir haben Ihnen {{amount}} Ihrer Zahlung für Rechnung {{invoice}} erstattet. Es kann einige Tage dauern, bis das Geld bei Ihnen eingeht.",
        "Sie finden die Rechnung hier:\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "Guthaben aus Rechnung {{invoice}}",
      body: letter(
        "wir haben Ihrem Guthaben {{amount}} Ihrer Zahlung für Rechnung {{invoice}} gutgeschrieben. Sie können damit andere Rechnungen bezahlen.",
        "Sie finden die Rechnung hier:\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "Zahlung erhalten: {{amount}}{{#invoice}} für {{invoice}}{{/invoice}}",
      body: letter(
        "vielen Dank für Ihre Zahlung. Wir haben {{amount}} erhalten.",
        "Datum: {{day}}\nReferenz: {{reference}}{{#invoice}}\nRechnungen: {{invoice}}{{/invoice}}{{#credit}}\nGuthaben jetzt: {{credit}}{{/credit}}",
        "Alle Zahlungen des Monats finden Sie hier:\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "Auszahlung an Sie: {{amount}}",
      body: letter(
        "wir haben Ihnen {{amount}} ausgezahlt.",
        "Datum: {{day}}\nReferenz: {{reference}}{{#credit}}\nGuthaben jetzt: {{credit}}{{/credit}}",
        "Alle Zahlungen des Monats finden Sie hier:\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "Ihr Guthaben hat sich geändert: {{amount}}",
      body: letter(
        "wir haben das Guthaben Ihres Kundenkontos geändert.",
        "Änderung: {{amount}}\nGrund: {{reason}}\nGuthaben jetzt: {{credit}}",
        "Alle Änderungen finden Sie hier:\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "Rechnungskorrektur {{note}} zu Rechnung {{invoice}}",
      body: letter(
        "hier ist die Rechnungskorrektur {{note}} über {{total}}. Sie berichtigt die Rechnung {{invoice}}.",
        "Grund: {{reason}}",
        "Sie finden die Rechnung hier:\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "Nachbelastung {{note}} zu Rechnung {{invoice}}",
      body: letter(
        "hier ist die Nachbelastung {{note}} über {{total}}. Sie ergänzt die Rechnung {{invoice}}.",
        "Grund: {{reason}}",
        "Noch zu zahlen: {{balance}}\nFällig am: {{dueOn}}",
        "Hier können Sie die Rechnung ansehen und bezahlen:\n{{link}}",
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
    ServicePassword: {
      subject: `Neues Passwort: ${service}`,
      body: letter(
        `Ihr Dienst ${service} hat ein neues Passwort.`,
        "Dieser Link zeigt es einmal an, bis {{until}}:\n{{link}}",
      ),
    },
    MailboxSettings: {
      subject: "Postfach: {{mailbox}}",
      body: letter(
        "das Postfach {{mailbox}} ist eingerichtet. Mailprogramme brauchen diese Einstellungen.",
        details(["Benutzername: ", "mailbox"], ["Server: ", "server"]),
        "Posteingang: IMAP, Port 993, SSL/TLS\nPostausgang: SMTP, Port 465, SSL/TLS",
        "Das Passwort kennt, wer das Postfach angelegt hat.",
      ),
    },
    ServiceSuspended: {
      subject: `Dienst gesperrt: ${service}`,
      body: letter(
        `Ihr Dienst ${service} wurde gesperrt.`,
        "Grund: {{reason}}",
        given("resumesOn", "Ab dem {{resumesOn}} ist er wieder verfügbar."),
        "Einzelheiten finden Sie hier:\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Dienst wieder aktiv: ${service}`,
      body: letter(`Ihr Dienst ${service} ist wieder aktiv.`, "Hier können Sie ihn verwalten:\n{{link}}"),
    },
    ServiceChanged: {
      subject: `Dienst geändert: ${service}`,
      body: letter(
        `Ihr Dienst wurde geändert. Sie haben jetzt ${service}.{{#price}} Er kostet {{price}} ({{cycle}}).{{/price}}`,
        "Hier können Sie ihn verwalten:\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "Neue Preise ab {{day}}",
      body: letter(
        "ab {{day}} ändern sich diese Preise:",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "Der neue Preis gilt ab der ersten Verlängerung an diesem Tag oder danach. Bereits Bezahltes bleibt unverändert.",
        "Ihre Dienste und Domains finden Sie hier:\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `{{share}} der enthaltenen Menge verbraucht: ${service}`,
      body: letter(
        `Ihr Dienst ${service} hat {{share}} dessen verbraucht, was in einem Monat enthalten ist.`,
        "{{metric}}: {{used}}\nEnthalten: {{included}}",
        "Was darüber hinausgeht, wird zu den Preisen des Tarifs berechnet und steht auf der Rechnung nach dem Ende des Monats.",
        "Den Verbrauch sehen Sie hier, und Sie können eine Grenze festlegen:\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `Verbrauchsgrenze erreicht: ${service}`,
      body: letter(
        `Der Verbrauch Ihres Dienstes ${service} hat in diesem Monat die Grenze erreicht, die Sie festgelegt haben.`,
        "Bisher: {{amount}}\nGrenze: {{limit}}",
        "Der Dienst läuft weiter, und sein Verbrauch wird berechnet. Hier können Sie die Grenze ändern oder festlegen, dass der Dienst gesperrt wird, wenn sie erreicht ist:\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `Ihre Kündigung: ${service}`,
      body: letter(
        `Ihre Kündigung von ${service} ist bei uns eingegangen. {{#endsOn}}Der Dienst läuft bis zum {{endsOn}} und wird dann mit allen Daten gelöscht.{{/endsOn}}{{^endsOn}}Der Dienst wird jetzt mit allen Daten gelöscht.{{/endsOn}}`,
        "Falls Sie das nicht wollten, schreiben Sie uns bitte gleich:\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `Dienst endet: ${service}`,
      body: letter(
        `Ihr Dienst ${service} läuft bis zum {{endsOn}} und wird dann mit allen Daten gelöscht.`,
        given("reason", "Grund: {{reason}}"),
        "Bitte sichern Sie bis dahin, was Sie brauchen. Wenn Sie Fragen haben, schreiben Sie uns:\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `Endet am {{endsOn}}: ${service}`,
      body: letter(
        `Ihr Dienst ${service} läuft bis zum {{endsOn}} und wird dann mit allen Daten gelöscht.`,
        given("change", "Wenn Sie ihn weiter nutzen möchten, wechseln Sie bis dahin den Tarif:\n{{change}}"),
        "Bitte sichern Sie bis dahin, was Sie brauchen. Hier ist Ihr Dienst:\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `Dienst beendet: ${service}`,
      body: letter(
        `Ihr Dienst ${service} ist beendet. Dafür wird nichts mehr berechnet.`,
        "Wenn Sie ihn wieder brauchen oder Fragen haben, schreiben Sie uns.",
      ),
    },
    HoldingsGiven: {
      subject: "An ein anderes Kundenkonto übertragen: {{holdings}}",
      body: letter(
        "wir haben Folgendes aus Ihrem Kundenkonto auf ein anderes übertragen: {{holdings}}.",
        "Dafür berechnen wir Ihnen nichts mehr. Ihre Rechnungen bleiben in Ihrem Kundenkonto.",
        "Wenn Sie davon nichts wissen, schreiben Sie uns.",
      ),
    },
    HoldingsTaken: {
      subject: "Auf Ihr Kundenkonto übertragen: {{holdings}}",
      body: letter(
        "wir haben Folgendes auf Ihr Kundenkonto übertragen: {{holdings}}.",
        "Ab jetzt berechnen wir es Ihnen. Alles dazu finden Sie hier:\n{{link}}",
      ),
    },
    DomainRegistered: {
      subject: "Domain {{domain}} registriert",
      body: letter(
        "die Domain {{domain}} ist jetzt{{#expiresOn}} bis zum {{expiresOn}}{{/expiresOn}} für Sie registriert.",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "Für den Transfer der Domain {{domain}} fehlt der Transfercode",
      body: letter(
        "der Transfer der Domain {{domain}} zu uns kann beginnen, sobald uns der Transfercode vorliegt. Sie erhalten ihn beim bisherigen Registrar, wo er auch Auth-Code oder EPP-Code heißt. Die Domain darf dort nicht gesperrt sein.",
        "Den Code können Sie hier eintragen:\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "Transfer der Domain {{domain}} hat begonnen",
      body: letter(
        "wir haben den Transfer der Domain {{domain}} zu uns beantragt. Das kann einige Tage dauern. Möglicherweise bittet Sie der bisherige Registrar per E-Mail um Ihre Zustimmung.",
        "Wir schreiben Ihnen, sobald der Transfer abgeschlossen ist. Den Stand finden Sie hier:\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "Transfer der Domain {{domain}} abgeschlossen",
      body: letter(
        "die Domain {{domain}} wurde zu uns transferiert.{{#expiresOn}} Sie ist bis zum {{expiresOn}} registriert.{{/expiresOn}}",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "Transfer der Domain {{domain}} fehlgeschlagen",
      body: letter(
        "die Domain {{domain}} konnte nicht zu uns transferiert werden.{{#reason}} Der Registrar nennt diesen Grund:\n{{reason}}{{/reason}}",
        "Oft ist die Domain noch beim bisherigen Registrar gesperrt, oder der Transfercode ist nicht mehr gültig. Sobald das geklärt ist, können Sie den Transfer mit einem neuen Code erneut starten.",
        "Das geht hier:\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "Domain {{domain}} verlängert",
      body: letter(
        "die Domain {{domain}} wurde{{#expiresOn}} bis zum {{expiresOn}}{{/expiresOn}} verlängert.",
        "Hier können Sie die Domain verwalten:\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "{{domain}} ist verfügbar",
      body: letter(
        "die Domain {{domain}}, die bei Ihrer Anfrage vergeben war, ist jetzt verfügbar. Wer sie zuerst bestellt, bekommt sie.",
        "Hier können Sie sie registrieren:\n{{link}}",
        "Dies ist die einzige Nachricht dazu. Falls jemand schneller ist, können Sie die Domain erneut beobachten lassen.",
      ),
    },
    DomainExpiring: {
      subject: "Domain {{domain}} läuft am {{expiresOn}} ab",
      body: letter(
        "die Registrierung der Domain {{domain}} endet am {{expiresOn}}.",
        "{{renewal}}",
        given("link", "Hier können Sie die Domain verwalten:\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "Domain {{domain}} ist abgelaufen",
      body: letter(
        "die Registrierung der Domain {{domain}} endete am {{expiresOn}}. Websites und E-Mail-Adressen unter dieser Domain funktionieren möglicherweise nicht mehr.",
        "Sie können die Domain noch bis zum {{renewableUntil}} verlängern. Danach kann sie verloren gehen und von anderen registriert werden.",
        "{{renewal}}",
        given("link", "Hier können Sie die Domain verwalten:\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "Domain {{domain}} kann nicht mehr verlängert werden",
      body: letter(
        "die Registrierung der Domain {{domain}} endete am {{expiresOn}} und wurde nicht rechtzeitig verlängert. Wir können die Domain nicht mehr für Sie verlängern.",
        "Sobald die Registry die Domain freigibt, kann sie von jedem registriert werden.",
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
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "zu Ihrer Anfrage {{ticket}} können wir Folgendes erledigen, sobald Sie es annehmen:",
        "{{description}}\nHöchstens: {{total}}\nGültig bis: {{validUntil}}",
        given("link", "Hier können Sie es annehmen oder ablehnen:\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "hier ist ein neuer Link zu Ihrer Anfrage {{ticket}}. Er gilt bis {{validUntil}}, frühere Links gelten nicht mehr.",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "wir haben seit einiger Zeit nichts mehr von Ihnen gehört und Ihre Anfrage {{ticket}} deshalb geschlossen. Ist noch etwas offen, antworten Sie einfach auf diese E-Mail. Damit öffnen Sie die Anfrage wieder.",
        given("link", "Hier finden Sie alle Nachrichten:\n{{link}}"),
        given("opinion", "Wie gut war unsere Hilfe? Das können Sie uns hier sagen:\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "Wie gut war unsere Hilfe? {{subject}}",
      body: letter(
        "wir haben Ihre Anfrage {{ticket}} geschlossen. Wie gut war unsere Hilfe?",
        given("link", "Es dauert nur eine Minute, uns das zu sagen:\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "Ihre Nachricht wurde nicht angenommen",
      body: letter(
        "Ihre Nachricht{{#subject}} „{{subject}}“{{/subject}} wurde nicht angenommen, und niemand hat sie gelesen.",
        "{{reason}}",
      ),
    },
    IssueTold: {
      subject: "{{status}}: {{subject}}",
      body: letter(
        "zu „{{subject}}“ gibt es Neues: {{status}}",
        "{{message}}",
        given("until", "Voraussichtliches Ende: {{until}}"),
        given("link", "Hier finden Sie alles, was wir dazu gemeldet haben:\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "Geplante Arbeiten: {{subject}}",
      body: letter(
        "wir arbeiten an unserem Netzwerk.",
        "Beginn: {{at}}{{#until}}\nVoraussichtliches Ende: {{until}}{{/until}}",
        "{{message}}",
        given("link", "Mehr dazu finden Sie hier:\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "Was geschehen war: {{subject}}",
      body: letter(
        "die Störung ist vorbei. Hier lesen Sie, was geschehen war und was wir dagegen tun:",
        "{{message}}",
        given("link", "Die Maßnahmen und den ganzen Verlauf finden Sie hier:\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "Bitte bestätigen: Warteliste für {{product}}",
      body: letter(
        "jemand hat uns gebeten, dieser Adresse Bescheid zu geben, sobald {{product}} wieder verfügbar ist. Wenn Sie das waren, öffnen Sie bitte bis {{validUntil}} diesen Link:\n{{link}}",
        "Wenn Sie das nicht waren, ignorieren Sie diese Nachricht. Es kommt dann keine weitere.",
      ),
    },
    StockArrived: {
      subject: "{{product}} ist verfügbar",
      body: letter(
        "{{product}} ist wieder verfügbar und bis {{until}} für Sie reserviert.",
        "Hier können Sie bestellen:\n{{link}}",
        "Danach geht die Reservierung an die nächste Person auf der Warteliste.",
      ),
    },
    FollowerInvited: {
      subject: "Bitte bestätigen: Netzwerkstatus von {{company}}",
      body: letter(
        "jemand hat uns gebeten, Meldungen zu unserem Netzwerk an diese Adresse zu senden. Wenn Sie das waren, öffnen Sie bitte bis {{validUntil}} diesen Link:\n{{link}}",
        "Wenn Sie das nicht waren, ignorieren Sie diese Nachricht. Es kommt dann keine weitere.",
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
    QuoteShared: {
      subject: "Angebot {{quote}} für {{customer}}: {{subject}}",
      body: letter(
        "eine Bestellung für {{customer}} wartet auf eine Entscheidung: {{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "Gesamtbetrag: {{total}}\nGültig bis: {{validUntil}}",
        given("link", "Hier können Sie das Angebot ansehen und annehmen:\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "Angebot {{quote}} gilt bis {{validUntil}}: {{subject}}",
      body: letter(
        "unser Angebot läuft bald ab: {{subject}}",
        "{{items}}",
        "Gesamtbetrag: {{total}}\nGültig bis: {{validUntil}}",
        given("link", "Hier können Sie das Angebot ansehen und annehmen:\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "Angebot {{quote}} angenommen: {{subject}}",
      body: letter(
        "vielen Dank, dass Sie das Angebot {{quote}} angenommen haben. Das haben wir vereinbart: {{subject}}",
        "{{items}}",
        `Gesamtbetrag: {{total}}\n${details(["Anzahlung: ", "deposit"], ["Restbetrag: ", "rest"])}`,
        "{{#deposit}}So geht es weiter: Die Anzahlung ist am {{dueOn}} fällig, der Restbetrag am {{restOn}}. Für beides erhalten Sie je eine Rechnung in einer eigenen E-Mail.{{/deposit}}{{^deposit}}So geht es weiter: Sie erhalten die Rechnung in einer eigenen E-Mail. Sie ist am {{dueOn}} fällig.{{/deposit}}",
        "Hier können Sie die Rechnung ansehen und bezahlen:\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "Angebot {{quote}}: Antwort von {{actor}}",
      body: letter(
        "{{actor}} hat Ihnen zum Angebot „{{subject}}“ geschrieben:",
        "{{message}}",
        "Hier sehen Sie das Angebot und können antworten:\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}}: Nachricht von {{actor}}",
      body: letter(
        "{{actor}} hat Ihnen zum Projekt „{{project}}“ geschrieben:",
        "{{message}}",
        "Hier sehen Sie das Projekt und können antworten:\n{{link}}",
      ),
    },
    TaskWaiting: {
      subject: "{{project}} – zu bestätigen: {{task}}",
      body: letter(
        "im Projekt „{{project}}“ wartet diese Aufgabe auf Ihre Bestätigung: {{task}}",
        given("dueOn", "Sie ist am {{dueOn}} fällig."),
        "Hier können Sie sie bestätigen oder zurückgeben:\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}} – {{event}}: {{task}}",
      body: letter(
        "das wurde auf die Aufgabe „{{task}}“ im Projekt „{{project}}“ geantwortet.",
        "Antwort: {{event}}",
        given("details", "{{details}}"),
        given("message", "Anmerkung: {{message}}"),
        "Hier sehen Sie das Projekt:\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "Ihre Provision: {{amount}}",
      body: letter(
        "wir haben Ihrem Kontoguthaben {{amount}} Partnerprovision gutgeschrieben. Vielen Dank für Ihre Empfehlungen.",
      ),
    },
    PayoutRequested: {
      subject: "Auszahlung von {{amount}} beantragt",
      body: letter(
        "wir haben Ihren Antrag auf Auszahlung von {{amount}} erhalten. Wir überweisen den Betrag auf das Bankkonto von {{holder}} mit der Endung {{ending}} und schreiben Ihnen, sobald er unterwegs ist.",
        "Falls Sie das nicht beantragt haben, melden Sie sich bitte sofort bei uns.",
      ),
    },
    PayoutSent: {
      subject: "Auszahlung von {{amount}} überwiesen",
      body: letter(
        "wir haben {{amount}} auf das Bankkonto von {{holder}} mit der Endung {{ending}} überwiesen.",
        "Verwendungszweck: {{reference}}",
      ),
    },
    PayoutDeclined: {
      subject: "Auszahlung von {{amount}} abgelehnt",
      body: letter(
        "die beantragte Auszahlung von {{amount}} können wir nicht vornehmen.",
        "Grund: {{reason}}",
        "Der Betrag steht in Ihrem Konto wieder zur Verfügung.",
      ),
    },
    AffiliateMonthly: {
      subject: "Ihr Partnerprogramm: {{period}}",
      body: letter(
        "das sind Ihre Zahlen im Partnerprogramm für {{period}}.",
        "Bestellte Dienste: {{referred}}\nVerdiente Provision: {{earned}}\nAusgezahlte Provision: {{paidOut}}",
        "So steht Ihre Provision heute.",
        "Zur Auszahlung bereit: {{payable}}\nNoch nicht bestätigt: {{maturing}}",
        "Alles im Einzelnen finden Sie hier:\n{{link}}",
      ),
    },
    Statement: {
      subject: "Ihr Kontoauszug: {{period}}",
      body: letter(
        "anbei erhalten Sie den Auszug Ihres Kontos für {{period}}.",
        "Saldo am Ende: {{closing}}",
        given("link", "Sie können ihn auch hier ansehen:\n{{link}}"),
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
    StaffFileReceived: {
      subject: "Datei von {{customer}}: {{file}}",
      body: paragraphs(
        "{{customer}} hat die Datei „{{file}}“ hochgeladen.",
        "Hier geht es zu den Dateien des Kontos:\n{{link}}",
      ),
    },
    StaffDomains: {
      subject: "Abweichungen bei Registraren",
      body: paragraphs("Registrare wissen über diese Domains etwas anderes, als hier stand:", "{{items}}", "{{link}}"),
    },
    StaffKeyEnding: {
      subject: "API-Schlüssel „{{description}}“ endet am {{until}}",
      body: paragraphs(
        "Ihr API-Schlüssel „{{description}}“ mit den letzten Zeichen {{ending}} gilt bis {{until}}. Danach werden Programme, die ihn verwenden, abgewiesen.",
        given("at", "Zuletzt verwendet: {{at}}"),
        "Ein Schlüssel, der ihn ersetzt, hat dieselben Rechte. Der bisherige gilt noch einige Tage weiter, damit Sie den neuen in Ruhe eintragen können:\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "Anfrage wartet: {{subject}} ({{rule}})",
      body: paragraphs(
        "Die Anfrage {{ticket}} wartet zu lange. Gefunden hat sie die Regel „{{rule}}“. Die letzte Nachricht, von {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "Antwort fällig bis {{dueBy}}: {{subject}}",
      body: paragraphs(
        "Die Anfrage {{ticket}} ist bis {{dueBy}} zu beantworten. Darauf wartet eine Antwort, von {{customer}}:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "Nicht gesendet: Antwort zu {{subject}}",
      body: paragraphs(
        "Ihre Antwort auf die Anfrage {{ticket}} von {{customer}} wurde nicht gesendet. Sie wartet dort als Entwurf.",
        "Grund: {{reason}}",
        "Die letzte Nachricht in der Anfrage:",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "Neues: {{subject}}",
      body: paragraphs(
        "{{actor}} hat etwas in der Anfrage {{ticket}} getan, die Sie beobachten:",
        "{{event}}",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffMention: {
      subject: "{{actor}} nennt Sie: {{subject}}",
      body: paragraphs("{{actor}} nennt Sie in einer Notiz zur Anfrage {{ticket}}:", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "Neues: {{project}}",
      body: paragraphs(
        "{{actor}} hat etwas im Projekt „{{project}}“ getan, das Sie beobachten:",
        "{{event}}",
        "{{link}}",
      ),
    },
    StaffProjectMention: {
      subject: "{{actor}} nennt Sie: {{project}}",
      body: paragraphs("{{actor}} nennt Sie in einer Nachricht im Projekt „{{project}}“:", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "Kündigung: {{product}}{{#domain}} – {{domain}}{{/domain}}",
      body: paragraphs(
        "{{customer}} möchte diesen Dienst beenden: {{product}}{{#domain}} – {{domain}}{{/domain}}",
        "Wann: {{endsOn}}",
        given("reason", "Grund: {{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "Angebot {{quote}} – {{event}}",
      body: paragraphs(
        "{{customer}} hat auf dieses Angebot geantwortet: {{subject}}",
        "Angebot: {{quote}}\nAntwort: {{event}}\nGesamtbetrag: {{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "Angebot {{quote}} – {{#event}}{{event}}{{/event}}{{^event}}Nachricht von {{customer}}{{/event}}",
      body: paragraphs(
        "{{customer}} hat zu diesem Angebot geschrieben: {{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "Aufgabe: {{todo}}",
      body: paragraphs(
        "Das ist zu tun: {{todo}}",
        given("dueOn", "Bis: {{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}}: {{count}} neu",
      body: paragraphs("Neu in der Ansicht „{{view}}“: {{count}}", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "Berichte: {{period}}",
      body: "Zeitraum: {{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "Tägliche Arbeiten vom {{day}}{{#failures}}: {{failures}} fehlgeschlagen{{/failures}}",
      body: paragraphs(
        "Das wurde am {{day}} erledigt:",
        "{{details}}",
        given("failures", "Fehlgeschlagen: {{failures}}"),
        given("heldBack", "Wartet auf Freigabe:\n{{heldBack}}"),
        "Alle Einzelheiten:\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} nennt Sie: {{customer}}",
      body: paragraphs("{{actor}} nennt Sie in einer Notiz zum Kundenkonto {{customer}}:", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "Tagesübersicht, {{day}}",
      body: "Seit der letzten Übersicht eingegangen:\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "Fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Diese Aufgabe ist fehlgeschlagen: {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Grund: {{reason}}",
        "Hier können Sie die Aufgabe wiederholen oder verwerfen:\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "Angefochten: {{amount}} von {{customer}}",
      body: paragraphs(
        "{{customer}} ficht {{amount}} der Zahlung {{payment}} über {{provider}} an. Grund: {{reason}}",
        "{{#dueBy}}Sie können bis {{dueBy}} antworten.{{/dueBy}}{{^dueBy}}Vorerst ist keine Antwort nötig.{{/dueBy}}",
        "Hier finden Sie den Streitfall:\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "Streitfall entschieden: {{amount}} von {{customer}}",
      body: paragraphs(
        "Der Streitfall von {{customer}} über {{amount}} der Zahlung {{payment}} über {{provider}} ist entschieden.",
        "{{event}}",
        "Hier finden Sie den Streitfall:\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "Rückzahlung fehlgeschlagen: {{customer}}",
      body: paragraphs(
        "{{customer}} hat eine Rückzahlung nicht erhalten: {{event}}",
        "Was dafür gebucht wurde, bleibt bestehen, bis Sie es klären. Hier finden Sie die Zahlung:\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "E-Rechnung für {{customer}}: {{event}}",
      body: paragraphs(
        "{{event}}",
        "Kundenkonto: {{customer}}",
        given("reason", "Antwort des Zugangspunkts: {{reason}}"),
        "Hier finden Sie die Rechnung:\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs(
        "{{event}}",
        "wsctl versucht jede Minute von seinem eigenen Rechner aus, den Server zu erreichen. Das letzte Ergebnis finden Sie hier:\n{{link}}",
      ),
    },
    StaffMailReturned: {
      subject: "E-Mail an {{email}} zurückgekommen",
      body: paragraphs(
        "Eine E-Mail konnte nicht an {{email}} zugestellt werden.",
        given("customer", "Kundenkonto: {{customer}}"),
        "Antwort des Mailservers: {{reason}}",
        "Vermutlich liest niemand, was an diese Adresse geht. Weitere E-Mails, die von dort zurückkommen, werden Ihnen einen Monat lang nicht gemeldet. Hier finden Sie die E-Mail:\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "Kampagne angehalten: {{event}}",
      body: paragraphs(
        "Die Kampagne „{{event}}“ läuft nicht weiter.",
        "Grund: {{reason}}",
        "Sobald das geklärt ist, können Sie sie hier beginnen oder fortsetzen:\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "Zu viele Fehlversuche bei der Anmeldung als {{email}}",
      body: paragraphs(
        "Jemand aus dem Netz {{network}} hat zu oft vergeblich versucht, sich beim Team anzumelden, zuletzt als {{email}}.",
        "Bis {{until}} kann sich von dort niemand mit einem Passwort anmelden.",
        "Wenn das weder Sie noch jemand aus dem Team war, sehen Sie nach, was sonst von dort kam, und sperren Sie das Netz bei Bedarf für länger:\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "Ereignis: {{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "Hier finden Sie es:\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "Einladung annehmen",
    see_members: "Mitglieder öffnen",
    see_accounts: "Konten öffnen",
    answer: "Antworten",
    check_details: "Angaben prüfen",
    choose_password: "Passwort festlegen",
    keep_second_step: "Zweiten Schritt behalten",
    take_back: "Adresse zurückholen",
    see_password: "Passwort anzeigen",
    confirm_address: "Adresse bestätigen",
    open: "Öffnen",
    pay: "Jetzt bezahlen",
    rate: "Hilfe bewerten",
    see_account: "Konto öffnen",
    see_issue: "Details ansehen",
    see_blocks: "Gesperrte Netze ansehen",
    see_commissions: "Provisionen ansehen",
    see_customer: "Kundenkonto öffnen",
    see_day: "Tägliche Arbeiten ansehen",
    replace_key: "Schlüssel ersetzen",
    see_differences: "Abweichungen ansehen",
    see_dispute: "Streitfall öffnen",
    see_domain: "Domain ansehen",
    order_domain: "Domain registrieren",
    order_product: "Jetzt bestellen",
    see_failures: "Fehlgeschlagene Aufgaben ansehen",
    see_invoice: "Rechnung ansehen",
    see_credit: "Guthaben ansehen",
    see_notes: "Notizen ansehen",
    see_order: "Bestellung öffnen",
    see_payment: "Zahlung öffnen",
    see_pay_methods: "Zahlungsmittel ansehen",
    see_project: "Projekt ansehen",
    see_files: "Dateien ansehen",
    see_quote: "Angebot ansehen",
    see_service: "Dienst ansehen",
    see_services: "Dienste ansehen",
    see_mail: "E-Mail ansehen",
    see_campaign: "Kampagne öffnen",
    see_servers: "Server ansehen",
    see_statement: "Kontoauszug ansehen",
    see_ticket: "Anfrage öffnen",
    see_todo: "Aufgabe öffnen",
    see_view: "Ansicht öffnen",
    sign_in: "Anmelden",
    see_sign_ins: "Anmeldungen ansehen",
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
    replies_only:
      "Diese Adresse nimmt nur Antworten auf bestehende Anfragen an. Bitte schreiben Sie uns stattdessen über unsere Website.",
    ticket_closed:
      "Diese Anfrage ist geschlossen. Bitte schreiben Sie eine neue Nachricht, ohne deren Nummer im Betreff.",
  },
  trial: {
    subject: "Eine E-Mail von wsctl",
    body: letter("wsctl hat diese E-Mail über {{way}} gesendet. Es funktioniert."),
  },
  item: (description, amount) => `${description}: ${amount}`,
  changed: (what, before, after) => `${what}: ${before} → ${after}`,
  findings: { taken: "Übernommen:", open: "Warten auf Ihre Entscheidung:", more: "Auf der Seite stehen weitere." },
  fault: "Fehler in wsctl; Einzelheiten im Protokoll des Programms",
  undelivered: (failed, of) => `${failed} von ${of} E-Mails nicht zugestellt`,
  repriced: ({ cycle, next, now }) => (cycle === null ? `${next} statt ${now}` : `${next} statt ${now} (${cycle})`),
  renewal: {
    automatic: (price) => `Sie wird verlängert, sobald die Verlängerung bezahlt ist. Die Verlängerung kostet ${price}.`,
    paid: "Die Verlängerung ist bezahlt und wird ausgeführt. Sie müssen nichts tun.",
    off: "Die automatische Verlängerung ist ausgeschaltet. Wenn Sie die Domain behalten möchten, verlängern Sie sie bitte rechtzeitig.",
  },
  ending: {
    news: "Sie erhalten diese Nachricht, weil Sie Neuigkeiten und Angebote wünschen. Hier können Sie sie abbestellen:",
    following: "Welche dieser Nachrichten an wen gehen, lässt sich hier einstellen:",
    follower:
      "Sie erhalten diese Nachricht, weil Sie unseren Netzwerkstatus abonniert haben. Hier können Sie ihn abbestellen:",
  },
  reports: {
    entries: "Einträge",
    tooLarge: "Keine Datei, da sie für eine E-Mail zu groß wäre",
  },
  signInChange: {
    password: "Ihr Passwort wurde geändert",
    password_removed: "Ihr Passwort wurde entfernt. Sie melden sich ab jetzt ohne es an.",
    mail_codes_on: "Die Anmeldung mit Codes per E-Mail wurde eingeschaltet",
    mail_codes_off:
      "Die Anmeldung mit Codes per E-Mail wurde ausgeschaltet. Auch ein neues Passwort lässt sich nicht mehr per E-Mail festlegen.",
    notices: "Sie erhalten ab jetzt weniger E-Mails zu Ihrer Anmeldung, wie unter „Anmeldung und Sicherheit“ gewählt",
    authenticator_added: "Eine Authenticator-App wurde eingerichtet",
    authenticator_removed: "Die Authenticator-App wurde entfernt",
    passkey_added: "Ein Passkey wurde hinzugefügt",
    passkey_removed: "Ein Passkey wurde entfernt",
    identity_added: "Ein Konto bei einem anderen Dienst wurde verbunden. Sie können sich damit anmelden.",
    identity_removed: "Ein Konto bei einem anderen Dienst wurde getrennt",
    application_allowed:
      "Eine Anwendung von uns erfährt jetzt, wer Sie sind, wenn Sie sich dort mit Ihrer Anmeldung hier anmelden. Sie können das unter „Anmeldung und Sicherheit“ widerrufen.",
    recovery_codes: "Neue Wiederherstellungscodes wurden erzeugt. Die bisherigen gelten nicht mehr.",
    recovery_code_used: "Mit einem Ihrer Wiederherstellungscodes wurde eine Anmeldung vorgenommen",
    second_steps_removed: "Die Anmeldung in zwei Schritten wurde für Sie aufgehoben. Jetzt genügt Ihr Passwort allein.",
    let_in: "Ein Browser wurde von einem Ihrer anderen Geräte ohne den zweiten Schritt zugelassen",
  },
  disputeOutcome: {
    won: "Der Streitfall ist gewonnen. Das Geld bleibt bei Ihnen.",
    takenBack:
      "Der Streitfall ist verloren. Die Zahlung ist aus den Büchern genommen, und die damit bezahlten Rechnungen sind erneut zu bezahlen.",
    refunded:
      "Der Streitfall ist verloren. Der Zahlungsanbieter gibt das Geld zurück, was als Rückzahlung gebucht wird.",
    left: "Der Streitfall ist verloren, aber die Zahlung steht noch in den Büchern: Ein Teil ist schon zurückgegangen, die Kundschaft hat nur einen Teil zurückgeholt, oder das Guthaben daraus ist ausgegeben. Entscheiden Sie bei der Zahlung, was daraus wird.",
  },
  sample: {
    customer: "Kim Schneider",
    message: "Vielen Dank für Ihre Nachricht.\n\nWir haben das geprüft. Jetzt funktioniert alles wieder.",
    name: "Kim Schneider",
    product: "Webhosting M",
    project: "Neue Website",
    status: "In Arbeit",
    reason: "Zahlung überfällig",
    event: "Priorität: Mittel → Hoch",
    rule: "Seit einem Tag ohne Antwort",
    subject: "Frage zu meiner Website",
  },
};
