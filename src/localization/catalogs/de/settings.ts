import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Unternehmen",
    invoices: "Rechnungen",
    services: "Bestellungen und Dienste",
    taxes: "Steuern",
    accounts: "Konten",
    security: "Anmeldung und Sicherheit",
    affiliates: "Partnerprogramm",
    support: "Support",
    mails: "E-Mails",
    automation: "Automatisierung",
  },
  setting: {
    companyName: { label: "Name des Unternehmens", help: "Steht auf Rechnungen, in E-Mails und oben auf jeder Seite." },
    companyEmail: {
      label: "E-Mail-Adresse des Unternehmens",
      help: "Hier kommen Antworten der Kundschaft an, und Hinweise für das Team, die sonst niemand bekäme.",
    },
    companyAddress: {
      label: "Adresse des Unternehmens",
      help: "Steht zeilenweise auf Rechnungen und am Ende jeder E-Mail.",
    },
    companyTaxId: {
      label: "Steuernummer",
      help: "Steht auf Rechnungen. Lassen Sie das Feld leer, wenn Sie keine haben.",
    },
    companyCountry: {
      label: "Land oder Region",
      help: "Adressen dort werden ohne den Namen des Landes geschrieben.",
    },
    language: {
      label: "Standardsprache",
      help: "Gilt, wenn es eine Seite nicht in der gewünschten Sprache gibt, für Texte ohne Übersetzung und für das Protokoll.",
    },
    footerLinks: {
      label: "Links am Ende jeder Seite",
      help: "Zum Beispiel ein Impressum, wo es gesetzlich vorgeschrieben ist.",
    },
    timeZone: { label: "Zeitzone", help: "Bestimmt, wann ein Tag beginnt und wann etwas fällig ist." },
    termsUrl: {
      label: "Geschäftsbedingungen",
      help: "Adresse der Seite, deren Inhalt bei einer Bestellung zugestimmt wird.",
    },

    invoicePrefix: { label: "Präfix der Rechnungsnummern", help: "Darauf folgt eine fortlaufende Nummer ohne Lücken." },
    invoiceDaysBefore: {
      label: "Rechnung im Voraus (Tage)",
      help: "Wie viele Tage vor der Fälligkeit eine Verlängerung in Rechnung gestellt wird.",
    },
    remindDaysBefore: {
      label: "Zahlungserinnerung (Tage)",
      help: "Wie viele Tage vor der Fälligkeit an eine offene Rechnung erinnert wird. Lassen Sie das Feld leer, um keine Erinnerung zu senden.",
    },
    overdueNoticeDays: {
      label: "Mahnungen (Tage)",
      help: "Wie viele Tage nach der Fälligkeit gemahnt wird, zum Beispiel 1, 3 und 7. An diesen Tagen werden hinterlegte Zahlungsmittel erneut belastet.",
    },
    applyCredit: {
      label: "Mit Guthaben bezahlen",
      help: "Neue Rechnungen werden aus dem Guthaben des Kundenkontos bezahlt, soweit es reicht.",
    },
    chargeDaysBefore: {
      label: "Abbuchung im Voraus (Tage)",
      help: "Wie viele Tage vor der Fälligkeit ein hinterlegtes Zahlungsmittel belastet wird. Bei 0 geschieht das am Fälligkeitstag.",
    },
    lateFee: {
      label: "Mahngebühr",
      help: "Kommt einmal zu einer überfälligen Rechnung hinzu: ein Anteil des Gesamtbetrags oder ein fester Betrag in der Standardwährung.",
    },

    suspendAfter: {
      label: "Dienste sperren (Tage)",
      help: "Wie viele Tage nach der Fälligkeit ein unbezahlter Dienst gesperrt wird. Lassen Sie das Feld leer, um nichts automatisch zu sperren.",
    },
    unsuspendWhenPaid: {
      label: "Nach Zahlung entsperren",
      help: "Ein wegen Zahlungsverzugs gesperrter Dienst wird entsperrt, sobald er bezahlt ist.",
    },
    terminateAfter: {
      label: "Dienste löschen (Tage)",
      help: "Wie viele Tage nach der Fälligkeit ein gesperrter Dienst mit allen Daten gelöscht wird. Das muss später sein als die Sperre. Lassen Sie das Feld leer, um nichts automatisch zu löschen.",
    },
    cancelOrdersAfter: {
      label: "Unbezahlte Bestellungen stornieren (Tage)",
      help: "Wie viele Tage nach der Fälligkeit der Rechnung eine unbezahlte Bestellung storniert wird. Lassen Sie das Feld leer, um unbezahlte Bestellungen zu behalten.",
    },
    restAfter: {
      label: "Als inaktiv kennzeichnen (Tage)",
      help: "Wie viele Tage nach der letzten Anmeldung Kundinnen und Kunden als inaktiv gelten, für die nichts läuft und bei denen nichts offen ist. Mit einer Bestellung sind sie wieder aktiv. Leer lassen, um das dem Team zu überlassen.",
    },
    creditDowngrades: {
      label: "Guthaben bei kleinerem Tarif",
      help: "Beim Wechsel in einen günstigeren Tarif wird der Unterschied für die schon bezahlte Zeit als Guthaben gutgeschrieben.",
    },
    acceptPaidOrders: {
      label: "Bezahlte Bestellungen automatisch annehmen",
      help: "Andernfalls nimmt das Team jede Bestellung selbst an. Produkte, die nach der Annahme eingerichtet werden, warten darauf.",
    },
    cancellation: {
      label: "Kündigung im Kundenkonto",
      help: "Dienste lassen sich im Kundenkonto kündigen, sofort oder zum Ende des bezahlten Zeitraums.",
    },
    panelLinks: {
      label: "Links in den Panels der Dienste",
      help: "cPanel zeigt sie in jedem Konto in dieser Reihenfolge an, und sie führen zu diesen Seiten hier. Wenn Links erlaubt sind, die Kunden anmelden, melden sie den Inhaber des Kontos an.",
    },

    taxes: { label: "Steuern berechnen", help: "Maßgeblich sind die Steuerregeln." },
    taxInclusive: {
      label: "Preise enthalten Steuern",
      help: "Wer keine Steuern zahlt, zahlt den Preis ohne die Steuer Ihres Landes. Andernfalls kommen Steuern zu den Preisen hinzu.",
    },
    taxCompound: {
      label: "Zweite Steuer auf die erste erheben",
      help: "Die zweite Steuer wird auf den Betrag einschließlich der ersten berechnet.",
    },
    taxPerLine: {
      label: "Steuern je Position runden",
      help: "Jede Steuer wird für jede Position gerundet und dann addiert. Andernfalls wird sie einmal für die ganze Rechnung gerundet.",
    },
    taxDomains: {
      label: "Domains besteuern",
      help: "Registrierungen, Transfers und Verlängerungen von Domains werden besteuert.",
    },
    taxLateFees: {
      label: "Mahngebühren besteuern",
      help: "Ob das nötig ist, hängt von dem Recht ab, das für Sie gilt.",
    },
    taxWrittenLines: {
      label: "Selbst geschriebene Positionen besteuern",
      help: "Ob eine Position, die Sie in eine Rechnung oder ein Angebot schreiben, zunächst als steuerpflichtig gilt. Sie können das bei jeder Position ändern.",
    },

    registration: {
      label: "Wer ein Konto anlegen kann",
      help: "Das Team kann immer Konten für die Kundschaft anlegen.",
    },
    verifyEmail: {
      label: "Bestätigte E-Mail-Adresse verlangen",
      help: "Bestellt werden kann erst, wenn der Link geöffnet wurde, der an die Adresse gesendet wurde.",
    },
    requiredFields: {
      label: "Was Kundinnen und Kunden angeben müssen",
      help: "Name und E-Mail-Adresse werden immer gebraucht. Aus der Adresse ergibt sich die Steuer.",
    },
    lockedFields: {
      label: "Was Kundinnen und Kunden nicht selbst ändern können",
      help: "Was noch leer ist, können sie ausfüllen. Danach ändert es nur noch das Team.",
    },
    consentBox: {
      label: "Frage nach Neuigkeiten und Angeboten bei der Registrierung",
      help: "Unter anderem in der Europäischen Union gilt ein vorab angekreuztes Kästchen nicht als Einwilligung.",
    },
    consentText: {
      label: "Text neben dem Kästchen",
      help: "Schreiben Sie, was Sie schicken und wie oft. Ohne Angabe fragt wsctl mit eigenen Worten. Im Verlauf steht, welchem Text jemand zugestimmt hat.",
    },
    chooseMails: {
      label: "Kundinnen und Kunden wählen ihre E-Mails",
      help: "Wem ein Konto gehört, entscheidet, was zu Rechnungen, Diensten und allem Weiteren geschickt wird. Die E-Mails zu Domains bekommt immer jemand. Was Passwörter und die Anmeldung betrifft, geht immer hinaus.",
    },
    staffSecondStep: {
      label: "Vom Team die Anmeldung in zwei Schritten verlangen",
      help: "Wer sie noch nicht eingerichtet hat, auch Sie selbst, kann vorher nichts anderes tun. API-Schlüssel gelten weiter.",
    },
    customerSecondStep: {
      label: "Von der Kundschaft die Anmeldung in zwei Schritten verlangen",
      help: "Alle, die sich auf der Kundenseite anmelden, müssen sie einrichten, bevor sie in ein Konto kommen.",
    },
    passwordLength: {
      label: "Mindestlänge eines Passworts",
      help: "Von 12 bis 64 Zeichen. Das gilt für Passwörter, die ab jetzt gewählt werden.",
    },
    passwordHistory: {
      label: "Frühere Passwörter, die nicht wiederkehren dürfen",
      help: "Das jetzige zählt immer, dazu so viele davor. wsctl bewahrt nur ihre Hashes auf.",
    },
    askForLeaks: {
      label: "Bei Have I Been Pwned nach geleakten Passwörtern fragen",
      help: "Dort sind weit mehr bekannt als in der Liste, die wsctl mitbringt. Übermittelt werden nur die ersten fünf Zeichen eines Hashes, die sich viele Passwörter teilen, nie das Passwort. Kommt keine Antwort, gilt die eigene Liste.",
    },
    entryLinks: {
      label: "Links, die Kundinnen und Kunden anmelden",
      help: "Ein eigenes Programm, etwa ein Portal, kann über die API einen Link anfordern, mit dem jemand ohne Passwort hineinkommt. Kundinnen und Kunden können das ablehnen.",
    },
    phonePin: {
      label: "Telefon-PIN",
      help: "Kundinnen und Kunden sehen im Konto eine PIN, die sie am Telefon nennen. Das Team gibt sie auf der Seite der Person ein und erfährt nur, ob sie stimmt.",
    },
    staffReset: {
      label: "Das Team kann sich einen Link für ein neues Passwort schicken lassen",
      help: "Ohne das kommt niemand allein dadurch hinein, dass er ein Postfach lesen kann. Aus dem Team heraus oder auf der Kommandozeile lässt sich weiterhin ein Link erzeugen.",
    },
    blockStaffAfter: {
      label: "Fehlversuche des Teams bis zu einer Pause",
      help: "So viele Fehlversuche aus einem Netz innerhalb der Dauer einer Pause sind zu viele. Ohne Angabe gibt es keine Pause.",
    },
    blockStaffFor: {
      label: "Dauer der Pause (Minuten)",
      help: "So lange kann sich aus diesem Netz niemand beim Team anmelden.",
    },
    trustedNetworks: {
      label: "Netze, die nie gesperrt werden",
      help: "Eines pro Zeile, zum Beispiel das Ihres Büros. Sie kommen immer herein, was auch in der Liste der gesperrten Netze steht.",
    },

    affiliates: {
      label: "Partnerprogramm",
      help: "Wer einen eigenen Link weitergibt, erhält eine Provision auf Bestellungen, die darüber eingehen.",
    },
    commission: {
      label: "Provision",
      help: "Ein Anteil jeder Zahlung oder ein fester Betrag in der Standardwährung. Gilt für alle, die ab jetzt beitreten.",
    },
    commissionMaturesAfter: {
      label: "Wartezeit (Tage)",
      help: "Nach wie vielen Tagen eine Provision ausgezahlt werden kann. Bis dahin kommt es noch zu Erstattungen.",
    },
    minimumPayout: {
      label: "Mindestauszahlung",
      help: "Ab welchem Stand in der Standardwährung Provisionen ausgezahlt werden können.",
    },

    closeTicketsAfter: {
      label: "Beantwortete Anfragen schließen (Stunden)",
      help: "Wie viele Stunden nach Ihrer Antwort eine Anfrage geschlossen wird, wenn keine Rückmeldung kommt. Lassen Sie das Feld leer, um Anfragen offen zu lassen.",
    },
    reopenByMail: {
      label: "Eine E-Mail öffnet eine geschlossene Anfrage wieder",
      help: "Sonst wird die E-Mail abgewiesen, mit der Bitte, eine neue zu schreiben.",
    },
    copiesByMail: {
      label: "Kopien an alle, die eine E-Mail im Cc nennt",
      help: "Sie bekommen von da an alle Antworten in der Anfrage und können darin schreiben. Schalten Sie das nur ein, wenn Ihr Mailserver prüft, von wem eine Nachricht stammt.",
    },
    attachmentTypes: {
      label: "Erlaubte Dateitypen",
      help: "Endungen der Dateien, die an Anfragen angehängt werden können, zum Beispiel .pdf.",
    },
    attachmentMegabytes: {
      label: "Maximale Dateigröße (MB)",
      help: "Gilt für jede Datei, die an eine Anfrage angehängt wird.",
    },

    sendMails: {
      label: "E-Mails senden",
      help: "Andernfalls schreibt wsctl sie nur ins Protokoll, zum Beispiel während Sie Ihre Kundschaft hierher umziehen.",
    },
    copyOfAll: {
      label: "Kopie aller E-Mails",
      help: "Jede E-Mail geht auch an diese Adresse, ohne dass es jemand sieht. Passwörter und Links, mit denen man in ein Konto kommt, fehlen darin.",
    },
    staffSender: {
      label: "Absender der E-Mails ans Team",
      help: "Andernfalls steht dort der Name Ihrer Firma.",
    },
    mailHeader: {
      label: "Über jeder E-Mail",
      help: "Steht über dem Text jeder E-Mail an Ihre Kundschaft. Adressen von Seiten werden zu Links.",
    },
    mailSignature: {
      label: "Signatur",
      help: "Steht in allen E-Mails anstelle von {{signature}}. Ohne Text ist es eine kurze Grußformel mit dem Namen Ihrer Firma.",
    },
    mailFooter: {
      label: "Unter jeder E-Mail",
      help: "Steht unter jeder E-Mail an Ihre Kundschaft, nach Name und Anschrift Ihrer Firma, zum Beispiel die Pflichtangaben für Geschäftsbriefe.",
    },
    dailyHour: {
      label: "Stunde der täglichen Aufgaben",
      help: "Verlängerungen, Erinnerungen, Sperren und Ähnliches laufen einmal am Tag ab dieser Stunde in Ihrer Zeitzone.",
    },
    syncDomainsEvery: {
      label: "Domains abgleichen (Stunden)",
      help: "Nach wie vielen Stunden eine Domain erneut mit dem Registrar abgeglichen wird.",
    },
    nameservers: {
      label: "Standard-Nameserver",
      help: "Für neue Domains, wenn bei der Bestellung keine angegeben werden. Ist das Feld leer, verwendet der Registrar seine eigenen.",
    },
    keepModuleLogs: {
      label: "Modulprotokoll aufbewahren (Tage)",
      help: "Wie lange Aufrufe von Panels, Registraren und Zahlungsanbietern im Protokoll bleiben.",
    },
    keepIncomingMails: {
      label: "Empfangene E-Mails aufbewahren (Tage)",
      help: "Wie lange E-Mails an die Abteilungen im Protokoll bleiben. Was in einer Anfrage steht, bleibt dort.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Überweisung",
  setting: {
    account: "Konto",
    apiKey: "API-Schlüssel",
    apiUser: "API-Benutzername",
    bridge: "Netzwerkbrücke",
    clientId: "Client-ID",
    clientSecret: "Client-Secret",
    clientIp: "IP-Adresse dieses Servers",
    clone: "Zu klonende virtuelle Maschine",
    cloudInit: "cloud-init verwenden",
    cores: "CPU-Kerne",
    customerId: "Kundennummer",
    dedicatedIp: "Eigene IP-Adresse",
    diskGigabytes: "Festplatte (GB)",
    guest: "Art des Gasts",
    instructions: "Zahlungshinweise",
    ip: "IP-Adresse",
    memoryMegabytes: "Arbeitsspeicher (MB)",
    node: "Knoten",
    package: "Paket",
    plan: "Serviceplan",
    reseller: "Reseller-Konto",
    resellerId: "Reseller-ID",
    sandbox: "Testumgebung",
    saveCards: "Karten für Verlängerungen speichern",
    secret: "Secret",
    secretKey: "Geheimer Schlüssel",
    start: "Nach dem Erstellen starten",
    storage: "Speicherort",
    template: "Container-Vorlage",
    webhookId: "Webhook-ID",
    webhookSecret: "Signaturschlüssel des Webhooks",
  },
  help: {
    "banktransfer.instructions":
      "Bank, Name des Kontos, IBAN oder Kontonummer und was sonst für die Überweisung nötig ist.",
    "cpanel.dedicatedIp": "Jedes Konto erhält eine freie IP-Adresse des Servers.",
    "cpanel.package":
      "Name des Pakets in WHM, gegebenenfalls mit dem Präfix des Reseller-Kontos, zum Beispiel reseller_basic.",
    "cpanel.reseller": "Das Konto kann eigene Konten anlegen und verwalten.",
    "directadmin.ip": "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden.",
    "hmrc.clientId":
      "Im Developer Hub von HMRC bei Ihrer Anwendung, zusammen mit dem Secret. Sie braucht die API „Check a UK VAT number“, Version 2.",
    "hmrc.sandbox": "Verwendet test-api.service.hmrc.gov.uk, das nur erfundene Nummern kennt.",
    "namecheap.account":
      "Das Konto, in dem Domains registriert werden. Lassen Sie das Feld leer, wenn es das des API-Benutzernamens ist.",
    "namecheap.apiKey": "In Ihrem Namecheap-Konto unter Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Öffentliche IPv4-Adresse dieses Servers. Tragen Sie sie auch unter API Access in die Whitelist ein.",
    "namecheap.sandbox": "Verwendet sandbox.namecheap.com, wofür ein eigenes Konto nötig ist.",
    "namesilo.apiKey":
      "In Ihrem NameSilo-Konto unter API Manager. Beschränken Sie den Schlüssel auf die IP-Adresse dieses Servers.",
    "namesilo.sandbox": "Verwendet ote.namesilo.com, wofür ein eigener API-Schlüssel nötig ist.",
    "paypal.clientId": "Im PayPal Developer Dashboard unter Apps & Credentials, zusammen mit dem Secret.",
    "paypal.webhookId":
      "Legen Sie in derselben App einen Webhook mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seine ID.",
    "plesk.ip": "Lassen Sie das Feld leer, um die IP-Adresse des Servers zu verwenden.",
    "proxmox.clone": "Die ID der Vorlage, aus der neue Maschinen geklont werden.",
    "proxmox.cloudInit":
      "Nur, wenn die Vorlage ein cloud-init-Laufwerk hat. Damit werden Benutzername und Passwort gesetzt.",
    "proxmox.template": "Das Volume der Vorlage, zum Beispiel local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "resellerclub.apiKey":
      "Im Control Panel von ResellerClub unter Settings > API. Geben Sie dort auch die IP-Adresse dieses Servers frei.",
    "resellerclub.customerId": "Das Kundenkonto bei ResellerClub, unter dem alle Domains registriert werden.",
    "resellerclub.resellerId": "Steht in Ihrem Profil im Control Panel von ResellerClub.",
    "resellerclub.sandbox": "Verwendet test.httpapi.com, wofür ein Demokonto nötig ist.",
    "stripe.saveCards":
      "Beim Bezahlen kann die Karte gespeichert werden. Verlängerungen werden dann automatisch abgebucht.",
    "stripe.secretKey": "Im Stripe-Dashboard unter Developers > API keys. Er beginnt mit sk_ oder rk_.",
    "stripe.webhookSecret":
      "Legen Sie im Stripe-Dashboard einen Webhook-Endpunkt mit der Adresse und den Ereignissen von oben an. Kopieren Sie dann seinen Signaturschlüssel, der mit whsec_ beginnt.",
  },
  guest: { lxc: "Container (LXC)", qemu: "Virtuelle Maschine (QEMU)" },
};
