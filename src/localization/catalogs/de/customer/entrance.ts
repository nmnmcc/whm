import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    closed: "Keine neuen Konten möglich",
    withOrder: "Neue Konten nur mit einer Bestellung",
    known: "Mit bestehendem Konto anmelden",
    currency: "Währung",
    currencyHint: "Endgültig",
    create: "Konto erstellen",
    elsewhere: (provider: string) => `Anmeldung mit ${provider}`,
    emailHint: "Eine andere Adresse muss bestätigt werden",
  },
  elsewhere: {
    or: "Oder mit",
    with: (name: string) => `Mit ${name}`,
    working: "Anmeldung läuft …",
    cancelled: "Anmeldung abgebrochen",
    again: "Anmelden",
    unknown: "Mit keinem Konto verbunden",
    register: "Konto erstellen",
    connectLater: "Bestehende Konten werden unter „Anmeldung und Sicherheit“ verbunden",
  },
  verify: {
    confirm: "Bestätigen",
    done: "Adresse bestätigt",
  },
  invitation: {
    intro: (account: string, company: string) => `Konto von ${account} bei ${company}`,
    asYou: (name: string, email: string) => `Angemeldet: ${name}, ${email}`,
    accept: "Annehmen",
    emailHint: "Eine andere Adresse muss bestätigt werden",
    join: "Annehmen",
    known: "Anmelden und annehmen",
  },
  servicePassword: {
    once: (time: string) => `Einmal sichtbar, bis ${time}`,
    show: "Passwort anzeigen",
  },
  unsubscribe: {
    intro: "Rechnungen und Nachrichten zu Diensten sind davon nicht betroffen",
    confirm: "Abbestellen",
    done: "Abbestellt",
  },
};
