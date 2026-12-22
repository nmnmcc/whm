import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Anmelden",
    email: "E-Mail-Adresse",
    password: "Passwort",
    code: "Code",
    codeHint: "Die sechs Ziffern aus Ihrer Authenticator-App oder einer Ihrer Wiederherstellungscodes.",
    recoveryHint: "Falls Sie Ihren Passkey nicht zur Hand haben: einer Ihrer Wiederherstellungscodes.",
    secondTitle: "Noch ein Schritt",
    orPasskey: "Passkey verwenden",
    withPasskey: "Mit einem Passkey anmelden",
    forgotten: "Passwort vergessen?",
    register: "Konto erstellen",
  },
  forgotten: {
    title: "Passwort vergessen?",
    intro:
      "Geben Sie Ihre E-Mail-Adresse ein. Wir schicken Ihnen einen Link, mit dem Sie ein neues Passwort festlegen.",
    send: "Link senden",
    sent: "Falls es zu dieser Adresse ein Konto gibt, ist der Link unterwegs. Er gilt eine Stunde.",
  },
  choose: {
    title: "Passwort festlegen",
    password: "Neues Passwort",
    hint: (least: string) =>
      `Mindestens ${least} Zeichen. Einige Wörter, die nur Sie so zusammenstellen würden, sind leicht zu merken und schwer zu erraten.`,
    strength: {
      weak: "Stärke: schwach",
      fair: "Stärke: mittel",
      good: "Stärke: gut",
      strong: "Stärke: stark",
    },
    save: "Passwort speichern",
    done: "Ihr neues Passwort ist gespeichert. Sie können sich jetzt damit anmelden.",
  },
  confirm: {
    title: "Bestätigen Sie, dass Sie es sind",
    intro: "Was Sie vorhaben, muss sicher von Ihnen kommen. Danach fragen wir zehn Minuten lang nicht noch einmal.",
    confirm: "Bestätigen",
    nothing:
      "Sie haben sich auf andere Weise angemeldet und hier weder ein Passwort noch einen Passkey. Bitte melden Sie sich neu an und wiederholen Sie dann, was Sie tun wollten.",
    again: "Neu anmelden",
  },
  security: {
    title: "Anmeldung und Sicherheit",
    how: "So melden Sie sich an",
    demanded: "Bitte richten Sie zuerst einen zweiten Schritt ein. Vorher können Sie hier nichts anderes nutzen.",
    ready: "Ihr zweiter Schritt ist eingerichtet.",
    goOn: "Weiter",
    password: {
      title: "Passwort",
      isSet: "Festgelegt",
      isMissing: "Noch keines festgelegt",
      next: "Neues Passwort",
      save: "Passwort ändern",
      done: "Ihr Passwort ist geändert. Alle anderen Geräte wurden abgemeldet.",
    },
    second: {
      isOn: "Die Anmeldung in zwei Schritten ist aktiv: Außer dem Passwort wird Ihre Authenticator-App, ein Passkey oder ein Wiederherstellungscode verlangt.",
      isOff:
        "Die Anmeldung in zwei Schritten ist nicht aktiv. Mit einer Authenticator-App oder einem Passkey kann sich niemand allein mit Ihrem Passwort anmelden.",
    },
    totp: {
      title: "Authenticator-App",
      isOn: (day: string) => `Aktiv seit ${day}`,
      isOff: "Nicht eingerichtet",
      intro: "Eine App auf Ihrem Telefon, die alle 30 Sekunden einen neuen Code zeigt.",
      start: "Authenticator-App einrichten",
      scan: "Scannen Sie diesen Code mit der Authenticator-App auf Ihrem Telefon, oder tippen Sie den Schlüssel darunter ein.",
      picture: "Code für Ihre Authenticator-App",
      key: "Schlüssel",
      confirm: "Geben Sie zur Bestätigung den angezeigten Code ein.",
      turnOn: "Einschalten",
      turnOff: "Authenticator-App entfernen",
      question: "Authenticator-App entfernen?",
      consequence: "Ihre Codes gelten hier dann nicht mehr.",
    },
    passkeys: {
      title: "Passkeys",
      none: "Keine",
      about: (added: string, used: string | null) =>
        used === null
          ? `Hinzugefügt am ${added}, noch nie verwendet`
          : `Hinzugefügt am ${added}, zuletzt verwendet am ${used}`,
      intro:
        "Ihr Telefon, Ihr Computer oder ein Sicherheitsschlüssel kann einen Passkey aufbewahren. Damit können Sie sich auch ohne Passwort anmelden.",
      name: "Name",
      nameHint: "Damit Sie ihn von anderen unterscheiden können, etwa „Laptop im Büro“.",
      add: "Passkey hinzufügen",
      added: "Der Passkey ist hinzugefügt.",
      remove: "Entfernen",
      question: (name) => `Passkey ${name} entfernen?`,
      consequence: "Damit kann sich dann niemand mehr anmelden.",
    },
    codes: {
      title: "Wiederherstellungscodes",
      fresh: "Ihre Wiederherstellungscodes",
      freshHint:
        "Bewahren Sie sie sicher und getrennt von Ihrem Passwort auf. Mit jedem können Sie sich einmal anmelden, falls Sie alles andere verloren haben. Wir zeigen sie nicht noch einmal.",
      kept: "Ich habe sie aufbewahrt",
      renew: "Neue Codes erzeugen",
      question: "Neue Codes erzeugen?",
      consequence: "Ihre bisherigen Codes gelten dann nicht mehr.",
      left: (codes: string) => `Noch ${codes}`,
      intro: "Für den Fall, dass Sie alles andere verloren haben. Jeder gilt einmal.",
    },
  },
};
