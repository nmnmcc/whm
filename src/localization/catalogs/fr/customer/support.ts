import type { CustomerTexts } from "../../en/customer/index.ts";

export const support: CustomerTexts["support"] = {
  tickets: {
    subject: "Objet",
    department: "Service",
    state: "État",
    lastReply: "Dernier message",
    empty: "Vous ne nous avez pas encore écrit.",
  },
  question: {
    visitor: "Si vous avez un compte, connectez-vous d’abord. Nous saurons ainsi de quels services vous parlez.",
    email: "Adresse e-mail",
    emailHint: "Notre réponse y sera envoyée.",
    department: "Service",
    service: "Service concerné",
    noService: "Aucun en particulier",
    subject: "Objet",
    message: "Message",
    priority: "Priorité",
    send: "Envoyer",
    nobody: "Personne ne reçoit de messages ici pour le moment.",
  },
  ticket: {
    sent: "Merci. Votre message nous est bien parvenu.",
    number: "Numéro",
    guest:
      "Seule l’adresse de cette page permet d’y revenir. Elle figure aussi dans nos e-mails au sujet de cette demande.",
    you: "Vous",
    reply: "Écrivez-nous",
    live: "Les nouvelles réponses s’affichent ici d’elles-mêmes.",
    closed: "Cette demande est fermée. Si vous écrivez à nouveau, elle sera rouverte.",
    solved: "Tout est réglé ? Vous pouvez alors fermer la demande. Un nouveau message la rouvrira.",
    close: "Fermer la demande",
    rate: "Cette réponse vous a-t-elle aidé ?",
  },
};
