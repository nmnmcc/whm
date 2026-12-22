import type { CustomerTexts } from "../../en/customer/index.ts";

export const account: CustomerTexts["account"] = {
  profile: {
    group: "Ihre Angaben",
    title: "Profil",
    name: "Name",
    nameHint: "Ihr ganzer Name, so wie Sie ihn schreiben.",
    company: "Firma",
    phone: "Telefon",
    hasAddress: "Eine Adresse angeben",
    locked: "Bitte wenden Sie sich an uns, wenn sich hiervon etwas geändert hat:",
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
    languageHint: "Für die E-Mails, Rechnungen und Angebote dieses Kontos.",
    timeZone: "Zeitzone",
    timeZoneNone: "Die Ihres Browsers",
    reading: "Sprache und Zeitzone",
    news: "Neuigkeiten und Angebote",
    getsNews: "Sie erhalten sie",
    getsNoNews: "Sie erhalten sie nicht",
    marketing: "Neuigkeiten und Angebote erhalten",
    credit: "Guthaben",
    since: "Kundenkonto seit",
  },
  email: {
    title: "E-Mail-Adresse",
    isConfirmed: "Bestätigt",
    isUnconfirmed: "Noch nicht bestätigt",
    next: "Neue E-Mail-Adresse",
    hint: "Damit melden Sie sich künftig an. Wir schicken einen Link dorthin, mit dem Sie sie bestätigen.",
    save: "Adresse ändern",
    done: "Ihre Adresse ist geändert. Bitte bestätigen Sie sie über den Link, den wir dorthin geschickt haben.",
  },
  address: {
    title: "Adresse für unsere E-Mails",
    hint: "Alles zu diesem Konto geht dorthin. Sie melden sich weiterhin mit Ihrer eigenen Adresse an.",
    save: "Adresse ändern",
    done: "Die Adresse ist geändert. Wir haben das auch an die bisherige Adresse geschrieben.",
  },
  /** Above the two that follow. */
  connected: "Mit Ihrer Anmeldung verbunden",
  identities: {
    title: "Andere Dienste",
    intro:
      "Melden Sie sich hier mit einem Konto an, das Sie bei einem dieser Dienste haben. Wenn Sie einen zweiten Schritt eingerichtet haben, fragen wir weiterhin danach.",
    none: "Sie haben noch keinen verbunden.",
    service: "Dienst",
    used: (used: string | null) => (used === null ? "Noch nie verwendet" : `Zuletzt verwendet am ${used}`),
    disconnect: "Trennen",
    question: (name: string) => `Verbindung mit ${name} trennen?`,
    consequence:
      "Sie können sich dann nicht mehr damit anmelden. Ihr Passwort und Ihre Passkeys bleiben, wie sie sind.",
    connectHint: "Der Dienst bittet Sie dann, sich dort anzumelden und zuzustimmen.",
    connect: "Verbinden",
  },
  applications: {
    title: "Anwendungen",
    intro:
      "Bei diesen Anwendungen von uns melden Sie sich mit Ihrer Anmeldung hier an. Sie erfahren von Ihnen, was Sie erlaubt haben.",
    used: (allowed: string, used: string | null) =>
      used === null
        ? `erlaubt am ${allowed}, noch nie verwendet`
        : `erlaubt am ${allowed}, zuletzt verwendet am ${used}`,
    open: "Öffnen",
    withdraw: "Widerrufen",
    question: (name: string) => `Erlaubnis für ${name} widerrufen?`,
    consequence: "Wenn Sie sich dort das nächste Mal anmelden, werden Sie erneut gefragt.",
  },
  consent: {
    asks: (name: string) => `${name} möchte von Ihnen erfahren:`,
    hint: "Sie melden sich dort mit Ihrer Anmeldung hier an. Sie können das jederzeit unter „Anmeldung und Sicherheit“ widerrufen.",
    allow: "Erlauben",
    deny: "Abbrechen",
    going: "Einen Moment bitte …",
  },
  phonePin: {
    title: "Telefon-PIN",
    isMade: "Vorhanden",
    isMissing: "Noch keine",
    intro:
      "Unser Team fragt danach, wenn Sie uns anrufen, um sicher zu sein, dass Sie es sind. Wenn wir Sie anrufen oder Ihnen schreiben, fragen wir nie danach.",
    show: "PIN anzeigen",
    make: "PIN erstellen",
    renew: "Neue PIN erstellen",
  },
  mailKinds: {
    title: "Was wir dorthin schicken",
    none: "Nur, was dorthin gehen muss",
    intro:
      "Kontakte bekommen, was Sie bei ihnen auswählen. E-Mails zu Domains kommen trotzdem hierher, wenn kein Kontakt sie bekommt. Was Passwörter und die Anmeldung betrifft, geht immer an die Person, die sich anmeldet.",
    kinds: "E-Mails zu",
  },
  entryLinks: {
    title: "Links, die Sie anmelden",
    isAllowed: "Erlaubt",
    isForbidden: "Nicht erlaubt",
    intro: (company: string) =>
      `Andere Seiten von ${company}, etwa ein Portal, können dieses Konto öffnen, ohne noch einmal nach einem Passwort zu fragen.`,
    allow: "Solche Links erlauben",
  },
  owner: {
    group: "Das Konto",
    title: "Konto übergeben",
    isYours: "Das Konto gehört Ihnen",
    intro:
      "Danach entscheidet die Person über alles, der Sie das Konto übergeben. Sie selbst bleiben als Kontakt im Konto, der alles nutzen darf.",
    nobody:
      "Nehmen Sie zuerst die Person, die das Konto übernehmen soll, in die Kontakte auf. Sobald sie der Einladung gefolgt ist, können Sie ihr das Konto übergeben.",
    next: "Geht an",
    save: "Übergeben",
  },
  person: {
    title: "Sie",
    nameAndLanguage: "Name und Sprache",
    name: "Ihr Name",
    nameHint: "So sehen Sie die anderen in Ihren Konten und unser Team.",
    languageHint: "Für diese Seiten und für die E-Mails zu Ihrer Anmeldung.",
    removeTitle: "Anmeldung löschen",
    isRemovable: "Möglich, da Sie in keinem Konto sind",
    removeHint:
      "Wir vergessen dann Ihren Namen, Ihre Adresse und Ihr Passwort. Das geht nur, wenn Ihnen kein Konto gehört und Sie in keinem anderen Konto sind.",
    removeQuestion: "Anmeldung löschen?",
    removeConsequence: "Das lässt sich nicht rückgängig machen.",
    remove: "Meine Anmeldung löschen",
  },
  accounts: {
    intro: "In alle diese Konten kommen Sie mit derselben Adresse und demselben Passwort.",
    none: "Sie sind noch in keinem Konto. Eröffnen Sie ein eigenes, oder lassen Sie sich in ein Konto einladen.",
    name: "Konto",
    role: "Ihre Rolle",
    owner: "Eigenes Konto",
    contact: "Kontakt",
    choose: "Hier weiterarbeiten",
    isCurrent: "Sie sind hier",
    add: "Weiteres Konto eröffnen",
    leave: "Verlassen",
    question: (name: string) => `Das Konto ${name} verlassen?`,
    consequence: "Sie kommen dann nur mit einer neuen Einladung wieder hinein.",
    newIntro:
      "Das neue Konto hat eigene Dienste, Rechnungen und Kontakte. Sie melden sich mit demselben Passwort an wie bisher.",
    open: "Konto eröffnen",
  },
  contacts: {
    intro:
      "Kontakte können sich mit einem eigenen Passwort anmelden und tun, was Sie ihnen erlauben. Auf Wunsch erhalten sie auch Kopien unserer E-Mails.",
    add: "Kontakt hinzufügen",
    edit: "Kontakt bearbeiten",
    invite: "Jemanden einladen",
    inviteHint:
      "Wir schicken der Person einen Link. Sie meldet sich mit einem eigenen Passwort an und gibt ihren Namen selbst an. Was sie darf, können Sie jederzeit ändern.",
    sendInvitation: "Einladung senden",
    canSignIn: "Darf sich anmelden",
    canSignInHint: "Wir schicken dem Kontakt eine Einladung. Wer ihr folgt, meldet sich mit einem eigenen Passwort an.",
    permissions: "Darf nutzen",
    inDetail: "Im Einzelnen",
    copies: "Erhält Kopien der E-Mails zu",
    state: "Anmeldung",
    twoStep: "Anmeldung in zwei Schritten",
    inviteAgain: "Erneut einladen",
    invited: "Die Einladung ist unterwegs.",
    isPayer: "Name auf Rechnungen",
    makePayer: "Rechnungen auf diesen Namen",
    endPayer: "Rechnungen wieder auf das Konto",
    lastLogin: "Letzte Anmeldung",
    never: "Noch nie",
    none: "Außer Ihnen ist noch niemand in diesem Konto.",
    question: (name: string) => `${name} entfernen?`,
    consequence: "Der Kontakt kann sich nicht mehr anmelden und erhält keine E-Mails mehr.",
  },
  mails: {
    intro: "Die E-Mails, die wir Ihnen und Ihren Kontakten geschickt haben.",
    subject: "Betreff",
    to: "An",
    kind: "Thema",
    search: "Betreff oder Adresse suchen",
    date: "Datum",
  },
  files: {
    intro: "Dateien, die wir für Sie bereithalten, etwa Verträge.",
    file: "Datei",
    added: "Hinzugefügt",
    empty: "Für Sie liegen noch keine Dateien bereit.",
  },
};
