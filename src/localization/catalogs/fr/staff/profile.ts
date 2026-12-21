import type { StaffTexts } from "../../en/staff/index.ts";

export const profile: StaffTexts["profile"] = {
  own: {
    name: "Nom",
    nameHint: "Les clients le voient à côté de vos réponses à leurs demandes.",
    language: "Langue",
    languageHint: "Celle de ces pages et des e-mails que vous recevez.",
    timeZone: "Fuseau horaire",
    timeZoneNone: "Celui de votre navigateur",
    signature: "Signature dans les demandes",
    signatureHint: "Elle est ajoutée au bas de chacune de vos réponses.",
    afterAnswer: "Après avoir répondu à une demande",
    afterAnswers: { stay: "Y rester", list: "Revenir à la liste", next: "Passer à la suivante en attente" },
    notices: "E-mails à recevoir",
    noticesHint:
      "Seulement sur ce que le rôle permet de voir. Une demande est signalée à tout le service d’assistance puis, dès qu’elle est attribuée, à cette seule personne.",
    notice: {
      tickets: "Nouveaux messages dans les demandes",
      orders: "Nouvelles commandes",
      failures: "Tâches en échec",
      disputes: "Paiements contestés",
      domains: "Écarts avec les bureaux d’enregistrement",
    },
  },
  keys: {
    intro: "Avec une clé, un de vos programmes peut faire par l’API tout ce que vous pouvez faire ici.",
    manual: "Ce que l’API peut faire (OpenAPI)",
    add: "Nouvelle clé",
    description: "À quoi sert-elle ?",
    descriptionHint: "Pour distinguer vos clés plus tard.",
    networks: "D’où elle peut être utilisée",
    networksHint:
      "Une adresse ou un réseau par ligne, par exemple 203.0.113.7 ou 2001:db8::/32. Sans indication, la clé fonctionne de partout.",
    create: "Créer la clé",
    fresh: "Votre nouvelle clé",
    freshHint: "Copiez-la maintenant et gardez-la en lieu sûr. Elle ne sera plus jamais affichée.",
    header: "Les programmes l’envoient à chaque requête dans cet en-tête :",
    kept: "Je l’ai copiée",
    anywhere: "Partout",
    createdAt: "Créée le",
    lastUsedAt: "Dernière utilisation",
    never: "Jamais",
    question: (name: string) => `Supprimer la clé « ${name} » ?`,
    consequence: "Les programmes qui l’utilisent ne pourront plus rien faire dès cet instant.",
  },
};
