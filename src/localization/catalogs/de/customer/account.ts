import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    name: "Name",
    nameHint: "Ihr ganzer Name, so wie Sie ihn schreiben.",
    company: "Firma",
    phone: "Telefon",
    phoneHint: "Mit + und der Ländervorwahl.",
    taxId: "Steuernummer oder USt-IdNr.",
    taxIdHint:
      "Die Nummer, unter der Ihr Unternehmen Umsatzsteuer abführt, falls es eine hat. Eine USt-IdNr. beginnt mit ihrem Land, etwa DE oder GB.",
    taxIdState: {
      awaited:
        "Wir fragen die Steuerbehörde nach dieser Nummer. Bis sie bestätigt ist, berechnen wir Steuern wie bei allen, die keine haben.",
      confirmed: "Die Steuerbehörde hat diese Nummer bestätigt.",
      unknown:
        "Die Steuerbehörde kennt diese Nummer nicht. Bitte prüfen Sie sie. Solange sie nicht bestätigt ist, berechnen wir Steuern wie bei allen, die keine haben.",
    },
    language: "Sprache",
    languageHint: "Für diese Seiten und für die E-Mails, die wir Ihnen schicken.",
    timeZone: "Zeitzone",
    timeZoneNone: "Die Ihres Browsers",
    marketing: "Neuigkeiten und Angebote erhalten",
    credit: "Guthaben",
    since: "Kundenkonto seit",
  },
  email: {
    title: "E-Mail-Adresse",
    next: "Neue E-Mail-Adresse",
    hint: "Damit melden Sie sich künftig an. Wir schicken einen Link dorthin, mit dem Sie sie bestätigen.",
    password: "Ihr Passwort",
    save: "Adresse ändern",
    done: "Ihre Adresse ist geändert. Bitte bestätigen Sie sie über den Link, den wir dorthin geschickt haben.",
  },
  contacts: {
    intro:
      "Kontakte können sich mit einem eigenen Passwort anmelden und tun, was Sie ihnen erlauben. Auf Wunsch erhalten sie auch Kopien unserer E-Mails.",
    add: "Kontakt hinzufügen",
    edit: "Kontakt bearbeiten",
    canSignIn: "Darf sich anmelden",
    canSignInHint: "Wir schicken dem Kontakt einen Link, um ein Passwort festzulegen.",
    permissions: "Darf nutzen",
    copies: "Erhält Kopien der E-Mails zu",
    lastLogin: "Letzte Anmeldung",
    never: "Noch nie",
    question: (name: string) => `${name} entfernen?`,
    consequence: "Der Kontakt kann sich nicht mehr anmelden und erhält keine E-Mails mehr.",
  },
  mails: {
    intro: "Die E-Mails, die wir Ihnen und Ihren Kontakten geschickt haben.",
    subject: "Betreff",
    to: "An",
    date: "Datum",
  },
};
