import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";

const service = "{{product}}{{#domain}} pour {{domain}}{{/domain}}";
const paidMeanwhile = "Si vous avez payé entre-temps, veuillez ne pas tenir compte de ce message.";

export const mail: Messages["mail"] = {
  title: {
    Welcome: "Bienvenue",
    VerifyEmail: "Confirmation de l’adresse e-mail",
    ResetPassword: "Réinitialisation du mot de passe",
    Invitation: "Invitation à un compte",
    EmailChanged: "Adresse e-mail modifiée",
    OrderConfirmation: "Confirmation de commande",
    InvoiceCreated: "Nouvelle facture",
    InvoiceReminder: "Rappel de paiement",
    InvoiceOverdue: "Facture en retard",
    InvoicePaid: "Paiement reçu",
    PaymentFailed: "Échec du paiement automatique",
    ServiceWelcome: "Service prêt",
    ServiceSuspended: "Service suspendu",
    ServiceUnsuspended: "Service rétabli",
    DomainRegistered: "Domaine enregistré",
    DomainTransferred: "Domaine transféré",
    DomainRenewed: "Domaine renouvelé",
    TicketOpened: "Demande reçue",
    TicketReplied: "Réponse à un ticket",
    QuoteDelivered: "Devis",
    CommissionPaid: "Commission versée",
    Custom: "Message de l’équipe",
    StaffNewOrder: "À l’équipe : nouvelle commande",
    StaffTicket: "À l’équipe : message dans un ticket",
    StaffFailure: "À l’équipe : tâche en échec",
  },
  draft: {
    Welcome: {
      subject: "Bienvenue chez {{company}}",
      body: letter(
        "Merci d’avoir créé un compte chez nous.",
        "Connectez-vous ici avec l’adresse {{email}} :\n{{link}}",
      ),
    },
    VerifyEmail: {
      subject: "Veuillez confirmer votre adresse e-mail",
      body: letter(
        "Veuillez ouvrir ce lien dans les 24 heures pour confirmer votre adresse e-mail :\n{{link}}",
        "Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer ce message.",
      ),
    },
    ResetPassword: {
      subject: "Réinitialisation de votre mot de passe",
      body: letter(
        "Un nouveau mot de passe a été demandé pour votre compte chez {{company}}. Si la demande vient de vous, choisissez-le ici dans l’heure :\n{{link}}",
        "Sinon, ignorez ce message. Votre mot de passe restera inchangé.",
      ),
    },
    Invitation: {
      subject: "Votre compte chez {{company}}",
      body: letter(
        "Un compte a été créé pour vous chez {{company}}. Vous vous connectez avec l’adresse {{email}}.",
        "Veuillez choisir un mot de passe ici dans les 7 jours :\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Votre adresse e-mail a été modifiée",
      body: letter(
        "Le compte chez {{company}} qui utilisait cette adresse utilise désormais {{email}}. Nous n’écrirons plus à l’ancienne adresse.",
        "Si vous n’êtes pas à l’origine de ce changement, veuillez nous contacter immédiatement : quelqu’un d’autre a peut-être accès au compte.",
      ),
    },
    OrderConfirmation: {
      subject: "Votre commande {{order}}",
      body: letter(
        "Merci pour votre commande {{order}} :",
        "{{items}}",
        "Total : {{total}}",
        given("link", "Vous trouverez la facture ici :\n{{link}}"),
      ),
    },
    InvoiceCreated: {
      subject: "Facture {{invoice}}",
      body: letter(
        "Voici votre facture {{invoice}} :",
        "{{items}}",
        "Total : {{total}}\nReste à payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Vous pouvez la consulter et la payer ici :\n{{link}}",
      ),
    },
    InvoiceReminder: {
      subject: "Rappel : la facture {{invoice}} arrive à échéance le {{dueOn}}",
      body: letter(
        "La facture {{invoice}} arrive à échéance le {{dueOn}}. Reste à payer : {{balance}}.",
        "Vous pouvez la payer ici :\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoiceOverdue: {
      subject: "Facture {{invoice}} en retard de paiement",
      body: letter(
        "La facture {{invoice}} était à payer pour le {{dueOn}}. Reste à payer : {{balance}}.",
        "Veuillez la régler rapidement pour éviter l’interruption de vos services :\n{{link}}",
        paidMeanwhile,
      ),
    },
    InvoicePaid: {
      subject: "Paiement reçu pour la facture {{invoice}}",
      body: letter(
        "Merci pour votre paiement. La facture {{invoice}} d’un montant de {{total}} est réglée.",
        "Vous pouvez la consulter ici :\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Échec du paiement de la facture {{invoice}}",
      body: letter(
        "Nous n’avons pas pu débiter votre moyen de paiement enregistré pour la facture {{invoice}}.",
        "Reste à payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Veuillez vérifier le moyen de paiement ou payer la facture ici :\n{{link}}",
      ),
    },
    ServiceWelcome: {
      subject: `Votre service est prêt : ${service}`,
      body: letter(
        `Votre service ${service} est prêt.`,
        details(
          ["Serveur : ", "server"],
          ["Adresse IP : ", "ip"],
          ["Serveurs de noms : ", "nameservers"],
          ["Nom d’utilisateur : ", "username"],
          ["Mot de passe : ", "password"],
        ),
        "Vous pouvez gérer le service ici :\n{{link}}",
      ),
    },
    ServiceSuspended: {
      subject: `Service suspendu : ${service}`,
      body: letter(
        `Votre service ${service} a été suspendu.`,
        "Motif : {{reason}}",
        "Vous trouverez les détails ici :\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Service rétabli : ${service}`,
      body: letter(`Votre service ${service} est de nouveau actif.`, "Vous pouvez le gérer ici :\n{{link}}"),
    },
    DomainRegistered: {
      subject: "Le domaine {{domain}} est enregistré",
      body: letter(
        "Le domaine {{domain}} est maintenant enregistré à votre nom{{#expiresOn}} jusqu’au {{expiresOn}}{{/expiresOn}}.",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "Le transfert de {{domain}} est terminé",
      body: letter(
        "Le domaine {{domain}} a été transféré chez nous.{{#expiresOn}} Il est enregistré jusqu’au {{expiresOn}}.{{/expiresOn}}",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "Le domaine {{domain}} est renouvelé",
      body: letter(
        "Le domaine {{domain}} a été renouvelé{{#expiresOn}} jusqu’au {{expiresOn}}{{/expiresOn}}.",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    TicketOpened: {
      subject: "{{subject}}",
      body: letter(
        "Nous avons bien reçu votre demande {{ticket}} et vous répondrons dès que possible.",
        given("link", "Vous pouvez la suivre ici :\n{{link}}"),
      ),
    },
    TicketReplied: {
      subject: "{{subject}}",
      body: letter(
        "Votre demande {{ticket}} a reçu une réponse :",
        "{{message}}",
        given("link", "Vous pouvez y répondre ici :\n{{link}}"),
      ),
    },
    QuoteDelivered: {
      subject: "Devis {{quote}} : {{subject}}",
      body: letter(
        "Nous avons préparé un devis pour vous : {{subject}}",
        "{{items}}",
        "Total : {{total}}\nValable jusqu’au : {{validUntil}}",
        given("link", "Vous pouvez le consulter et l’accepter ici :\n{{link}}"),
      ),
    },
    CommissionPaid: {
      subject: "Votre commission : {{amount}}",
      body: letter(
        "Nous avons ajouté {{amount}} de commission d’affiliation au crédit de votre compte. Merci pour vos recommandations.",
      ),
    },
    StaffNewOrder: {
      subject: "Nouvelle commande {{order}}",
      body: paragraphs("Commande {{order}} de {{customer}} :", "{{items}}", "Total : {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} a écrit dans le ticket {{ticket}} :", "{{message}}", "{{link}}"),
    },
    StaffFailure: {
      subject: "Échec : {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Cette tâche a échoué : {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Motif : {{reason}}",
        "Vous pouvez la relancer ou l’abandonner ici :\n{{link}}",
      ),
    },
  },
  variable: {
    amount: "Le montant versé",
    balance: "Ce qui reste à payer de la facture",
    company: "Le nom de votre entreprise",
    customer: "Le nom du client ou de l’invité",
    domain: "Le nom de domaine",
    dueOn: "La date d’échéance de la facture",
    email: "L’adresse e-mail avec laquelle la personne se connecte",
    expiresOn: "La date jusqu’à laquelle le domaine est enregistré",
    greeting: "La formule d’appel, avec le nom s’il est connu",
    invoice: "Le numéro de la facture",
    ip: "L’adresse IP du service",
    items: "Ce qui a été commandé ou facturé, avec les montants, une ligne chacun",
    link: "L’adresse de la page dont parle le message",
    message: "Ce qui a été écrit dans le ticket",
    name: "Le nom de la personne qui lit le message, s’il est connu",
    nameservers: "Les serveurs de noms pour le domaine",
    order: "Le numéro de la commande",
    password: "Le mot de passe du service",
    product: "Le nom du produit",
    quote: "Le numéro du devis",
    reason: "Le motif",
    server: "Le nom du serveur",
    signature: "La formule de politesse, avec le nom de votre entreprise",
    subject: "L’objet du ticket, du devis ou de la tâche",
    task: "Ce qui était à faire",
    ticket: "Le numéro du ticket",
    total: "Le montant total",
    username: "Le nom d’utilisateur du service",
    validUntil: "Le dernier jour où le devis peut être accepté",
  },
  greeting: (name) => (name === null ? "Bonjour," : `Bonjour ${name},`),
  signature: (company) => `Cordialement,\n${company}`,
  item: (description, amount) => `${description} : ${amount}`,
  unsubscribe:
    "Vous recevez ce message parce que vous avez demandé nos actualités et nos offres. Vous pouvez vous désabonner ici :",
  sample: {
    customer: "Camille Martin",
    message: "Merci pour votre message.\n\nNous avons vérifié, et tout fonctionne de nouveau.",
    name: "Camille Martin",
    product: "Hébergement web M",
    reason: "Paiement en retard",
    subject: "Question sur mon site",
  },
};
