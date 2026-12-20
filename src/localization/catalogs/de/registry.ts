import type { RegistryWords } from "../en/registry.ts";

export const registry: RegistryWords = {
  person: {
    givenName: "Vorname",
    givenNameHint: "Wer nur einen Namen hat, trägt ihn hier ein.",
    familyName: "Nachname",
    organization: "Organisation",
    email: "E-Mail-Adresse",
    phone: "Telefon",
    phoneHint: "Mit + und der Ländervorwahl.",
  },
  part: {
    contacts: "Kontakte ändern",
    hosts: "Eigene Nameserver",
  },
  back: (domain) => `Zurück zu ${domain}`,
  title: {
    contacts: (domain) => `Kontakte von ${domain}`,
    hosts: (domain) => `Nameserver unterhalb von ${domain}`,
  },
  contacts: {
    hint: "Diese Angaben stehen bei der Registrierungsstelle. Ändern sich Name, Organisation oder E-Mail-Adresse des Domaininhabers, müssen eventuell der bisherige und der neue zustimmen, und die Domain kann 60 Tage lang für Transfers gesperrt sein.",
    role: {
      registrant: "Domaininhaber",
      admin: "Administrativer Kontakt",
      tech: "Technischer Kontakt",
      billing: "Kontakt für Rechnungen",
    },
    other: {
      admin: "Um die Verwaltung kümmert sich jemand anderes",
      tech: "Um die Technik kümmert sich jemand anderes",
      billing: "Um die Rechnungen kümmert sich jemand anderes",
    },
    saved: "Die Kontakte sind geändert.",
  },
  verification: {
    waiting: (email) =>
      `Die E-Mail-Adresse ${email} ist noch nicht bestätigt. Der Registrar hat eine E-Mail mit einem Link dorthin geschickt. Wird der Link nicht innerhalb von 15 Tagen geöffnet, funktioniert die Domain nicht mehr.`,
    changing:
      "Ein Inhaberwechsel wartet auf die Zustimmung der bisherigen oder der neuen Seite. Beide haben dazu eine E-Mail erhalten.",
    resend: "E-Mail erneut senden",
    sent: "Die E-Mail ist unterwegs.",
  },
  hosts: {
    hint: (example) =>
      `Nameserver, die wie die Domain selbst heißen, etwa ${example}. Andere finden sie nur, wenn die Registrierungsstelle ihre Adressen kennt.`,
    none: "Bisher gibt es keine.",
    name: "Name",
    addresses: "Adressen",
    add: "Nameserver eintragen",
    label: (domain) => `Name vor .${domain}`,
    labelHint: "Ist er schon eingetragen, erhält er die neuen Adressen.",
    addressLines: "IP-Adressen, eine pro Zeile",
    addressHint: "IPv4 oder IPv6, etwa 203.0.113.10 und 2001:db8::10.",
    saved: "Die Registrierungsstelle kennt den Nameserver jetzt.",
    question: (host) => `${host} löschen?`,
    consequence: "Domains, die über ihn laufen, sind dann nicht mehr erreichbar.",
    removal: "Nameserver löschen",
    noList: "Der Registrar führt keine Liste davon. Bitte geben Sie deshalb den Namen ein, der gelöscht werden soll.",
    removed: "Der Nameserver ist gelöscht.",
  },
  release: {
    title: "Umzug zu einem anderen Anbieter",
    hint: "Britische Domains werden an das Tag des neuen Anbieters übergeben. Diese Domain verlässt uns dann sofort, und wir können nichts mehr an ihr ändern.",
    tag: "Tag des neuen Anbieters",
    tagHint: "Der neue Anbieter nennt es Ihnen. Es heißt auch IPS-Tag.",
    send: (domain) => `${domain} übergeben`,
  },
  removal: {
    title: "Domain löschen",
    hint: "Eine Domain, die nicht mehr gebraucht wird, läuft einfach ab, wenn sie nicht verlängert wird. Löschen müssen Sie sie nur, wenn sie schon vorher verschwinden soll.",
    remove: "Domain löschen",
    question: (domain) => `${domain} endgültig löschen?`,
    consequence:
      "Websites und E-Mails unter diesem Namen funktionieren sofort nicht mehr, und jemand anderes kann ihn registrieren. Bereits Bezahltes wird nicht erstattet.",
  },
};
