import type { CustomerTexts } from "../../en/customer/index.ts";

export const entrance: CustomerTexts["entrance"] = {
  register: {
    intro: "Mit einem Konto bestellen und verwalten Sie Ihre Dienste.",
    closed: "Derzeit können hier keine neuen Konten erstellt werden.",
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
  unsubscribe: {
    intro:
      "Sie erhalten dann keine Neuigkeiten und Angebote mehr von uns. Rechnungen und Nachrichten zu Ihren Diensten kommen weiterhin.",
    confirm: "Neuigkeiten und Angebote abbestellen",
    done: "Erledigt. Sie erhalten keine Neuigkeiten und Angebote mehr von uns.",
  },
};
