import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "Mit einem Konto bestellen und verwalten Sie Ihre Dienste.",
    closed: "Derzeit können hier keine neuen Konten erstellt werden.",
    withOrder:
      "Ihr Konto legen Sie mit Ihrer ersten Bestellung an. Wählen Sie im Shop etwas aus. Beim Bestellen kommen Sie wieder hierher.",
    known: "Haben Sie schon ein Konto? Anmelden",
    currency: "Währung",
    currencyHint: "Ihre Preise und Rechnungen lauten auf diese Währung. Sie lässt sich später nicht ändern.",
    create: "Konto erstellen",
  },
  verify: {
    intro: "Damit bestätigen Sie, dass die Adresse Ihnen gehört.",
    confirm: "Adresse bestätigen",
    done: "Vielen Dank. Ihre Adresse ist bestätigt.",
  },
  invitation: {
    intro: (account: string, company: string) => `Sie sind in das Konto von ${account} bei ${company} eingeladen.`,
    asYou: (name: string, email: string) => `Sie sind als ${name} (${email}) angemeldet.`,
    accept: "Einladung annehmen",
    isNew: "Legen Sie ein Passwort fest. Danach können Sie sich hier anmelden.",
    emailHint:
      "Wenn Sie eine andere Adresse angeben als die, an die wir geschrieben haben, müssen Sie diese bestätigen.",
    join: "Passwort festlegen und weiter",
    known: "Haben Sie sich hier schon einmal angemeldet? Anmelden und annehmen",
  },
  unsubscribe: {
    intro:
      "Sie erhalten dann keine Neuigkeiten und Angebote mehr von uns. Rechnungen und Nachrichten zu Ihren Diensten kommen weiterhin.",
    confirm: "Neuigkeiten und Angebote abbestellen",
    done: "Erledigt. Sie erhalten keine Neuigkeiten und Angebote mehr von uns.",
  },
};
