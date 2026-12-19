import type { Entrance } from "../en/entrance.ts";

export const entrance: Entrance = {
  signIn: {
    title: "Anmelden",
    email: "E-Mail-Adresse",
    password: "Passwort",
    code: "Code aus Ihrer Authenticator-App",
    codeHint: "Sechs Ziffern, die alle 30 Sekunden wechseln.",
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
    save: "Passwort speichern",
    done: "Ihr neues Passwort ist gespeichert. Sie können sich jetzt damit anmelden.",
  },
  security: {
    title: "Anmeldung und Sicherheit",
    password: {
      title: "Passwort",
      current: "Aktuelles Passwort",
      next: "Neues Passwort",
      save: "Passwort ändern",
      done: "Ihr Passwort ist geändert. Alle anderen Geräte wurden abgemeldet.",
    },
    totp: {
      title: "Anmeldung in zwei Schritten",
      isOn: "Bei jeder Anmeldung werden Sie nach einem Code aus Ihrer Authenticator-App gefragt.",
      isOff: "Mit einer Authenticator-App kann sich niemand allein mit Ihrem Passwort anmelden.",
      start: "Authenticator-App einrichten",
      scan: "Scannen Sie diesen Code mit der Authenticator-App auf Ihrem Telefon, oder tippen Sie den Schlüssel darunter ein.",
      picture: "Code für Ihre Authenticator-App",
      key: "Schlüssel",
      confirm: "Geben Sie zur Bestätigung den angezeigten Code und Ihr Passwort ein.",
      turnOn: "Einschalten",
      turnOff: "Ausschalten",
      turnOffHint: "Geben Sie zum Ausschalten Ihr Passwort ein.",
    },
  },
};
