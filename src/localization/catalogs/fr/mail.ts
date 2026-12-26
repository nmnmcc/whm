import type { Messages } from "../../Messages.ts";
import { details, given, letter, paragraphs } from "../../Template.ts";
import { templates } from "./templates.ts";

const service = "{{product}}{{#domain}} pour {{domain}}{{/domain}}";
const paidMeanwhile = "Si vous avez payé entre-temps, veuillez ne pas tenir compte de ce message.";

export const mail: Messages["mail"] = {
  ...templates,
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
    SignInCode: {
      subject: "Votre code pour {{company}}",
      body: letter(
        "Voici votre code pour vous connecter chez {{company}} ou y choisir un nouveau mot de passe :\n{{code}}",
        "Il est valable 10 minutes, et uniquement dans le navigateur où il a été demandé. Ne le communiquez à personne. Chez {{company}}, personne ne vous le demandera.",
        "Appareil : {{device}}\nAdresse réseau : {{origin}}",
        "Si vous n’avez pas demandé de code, vous pouvez ignorer ce message. Personne ne peut entrer sans lui.",
      ),
    },
    AccountCode: {
      subject: "Votre code pour {{company}}",
      body: letter(
        "avec ce code, vous confirmez votre adresse e-mail pour un nouveau compte chez {{company}} :\n{{code}}",
        "Il est valable 10 minutes, et uniquement dans le navigateur où il a été demandé. Ne le communiquez à personne. Chez {{company}}, personne ne vous le demandera.",
        "Appareil : {{device}}\nAdresse réseau : {{origin}}",
        "Si vous ne souhaitez pas de compte, vous pouvez ignorer ce message. Aucun compte n’est créé sans ce code.",
      ),
    },
    PhoneCode: {
      subject: "Votre code pour l’appel avec {{company}}",
      body: letter(
        "une personne est au téléphone avec {{company}} et dit être vous. Si c’est bien vous, donnez ce code maintenant :\n{{code}}",
        "Il est valable une seule fois, pendant 10 minutes. Si vous ne nous avez pas appelés, ne le communiquez à personne, qui que ce soit qui le demande, et prévenez-nous.",
      ),
    },
    MailCodesOff: {
      subject: "Pas de code par e-mail chez {{company}}",
      body: letter(
        "Un code par e-mail a été demandé pour votre adresse chez {{company}}. Il n’y en a pas, car vous avez désactivé la connexion avec ce type de code.",
        "Veuillez vous connecter avec votre mot de passe, une clé d’accès ou un service associé. Si vous ne disposez plus d’aucun de ces moyens, contactez-nous et nous vous aiderons.",
        "Appareil : {{device}}\nAdresse réseau : {{origin}}",
        "S’il ne s’agit pas de vous, vous n’avez rien à faire. Personne ne s’est connecté.",
      ),
    },
    SignInServiceOff: {
      subject: "Fin de la connexion avec {{signInService}} chez {{company}}",
      body: letter(
        "Vous ne pouvez plus vous connecter chez {{company}} avec votre compte {{signInService}}. Votre compte chez {{company}} reste inchangé.",
        "Pour vous connecter, veuillez saisir l’adresse {{email}} : nous vous enverrons un code par e-mail.\n{{link}}",
        "Vous pourrez ensuite y choisir un mot de passe ou une clé d’accès, sous « Sécurité ».",
      ),
    },
    PasswordLocked: {
      subject: "Trop de mots de passe incorrects chez {{company}}",
      body: letter(
        "Trop de mots de passe incorrects ont été saisis pour votre adresse chez {{company}}. Aucun n’est donc plus accepté depuis cet endroit jusqu’au {{until}}. Les autres moyens de connexion restent disponibles.",
        "Appareil : {{device}}\nAdresse réseau : {{origin}}",
        "S’il ne s’agit pas de vous, vous n’avez rien à faire. Personne ne s’est connecté.",
      ),
    },
    SecondStepLocked: {
      subject: "Trop de codes incorrects chez {{company}}",
      body: letter(
        "Quelqu’un a franchi la première étape de votre connexion chez {{company}}, puis a saisi trop de codes incorrects pour la deuxième. Aucun n’est donc plus accepté depuis cet endroit jusqu’au {{until}}. Personne ne s’est connecté.",
        "Appareil : {{device}}\nAdresse réseau : {{origin}}",
        "S’il s’agit de vous, vous n’avez rien à faire. Sinon, quelqu’un d’autre connaît peut-être votre mot de passe. Choisissez-en un nouveau :\n{{link}}",
      ),
    },
    SecondStepsEnding: {
      subject: "La connexion en deux étapes chez {{company}} prend fin le {{until}}",
      body: letter(
        "Il a été demandé à notre équipe de retirer la deuxième étape de votre connexion chez {{company}}, au motif qu’elle serait perdue. Elle prend fin le {{until}}. Ensuite, votre mot de passe seul suffira.",
        "Si ce n’était pas vous, quelqu’un d’autre connaît peut-être votre mot de passe. Conservez la deuxième étape ici, puis choisissez un autre mot de passe :\n{{link}}",
        "Elle est également conservée si vous vous connectez avec la deuxième étape d’ici là.",
      ),
    },
    Invitation: {
      subject: "Votre compte chez {{company}}",
      body: letter(
        "Un compte a été créé pour vous chez {{company}}. Vous vous connectez avec l’adresse {{email}}.",
        "Veuillez choisir un mot de passe ici dans les 7 jours :\n{{link}}",
      ),
    },
    AccountInvitation: {
      subject: "Invitation au compte de {{customer}}",
      body: letter(
        "{{customer}} vous invite à rejoindre son compte chez {{company}}.",
        "Veuillez ouvrir ce lien dans les 7 jours pour accepter. Si vous vous connectez déjà chez {{company}}, vous continuerez à le faire comme avant :\n{{link}}",
        "Si vous n’attendiez pas cette invitation, vous pouvez ignorer ce message.",
      ),
    },
    InvitationDeclined: {
      subject: "{{invited}} a refusé l’invitation",
      body: letter(
        "{{invited}} ne souhaite pas rejoindre le compte de {{customer}} chez {{company}}.",
        "L’invitation n’est plus valable. Vous pouvez en envoyer une autre depuis la liste des membres.",
      ),
    },
    InvitationWanted: {
      subject: "{{invited}} demande une nouvelle invitation",
      body: letter(
        "{{invited}} souhaitait accepter l’invitation au compte de {{customer}}, mais elle avait expiré.",
        "Vous pouvez la renvoyer depuis la liste des membres :\n{{link}}",
        "Si vous ne souhaitez plus accorder cet accès, vous n’avez rien à faire.",
      ),
    },
    PermissionsRequested: {
      subject: "{{member}} demande des droits supplémentaires",
      body: letter(
        "{{member}} souhaite pouvoir en faire plus dans le compte de {{customer}}.",
        "Droits : {{permissions}}\nDurée : {{time}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "Vous pouvez accepter ou refuser pendant 7 jours :\n{{link}}",
        "Si vous ne faites rien, tout reste comme avant.",
      ),
    },
    PermissionsGranted: {
      subject: "Nouveaux droits dans le compte de {{customer}}",
      body: letter(
        "Vous avez désormais ces droits dans le compte de {{customer}} chez {{company}} : {{permissions}}.{{#until}} Ils prennent fin le {{until}}.{{/until}}",
        "Vous pouvez continuer ici :\n{{link}}",
      ),
    },
    PermissionsDeclined: {
      subject: "Droits refusés dans le compte de {{customer}}",
      body: letter(
        "Ces droits dans le compte de {{customer}} chez {{company}} ne vous ont pas été accordés : {{permissions}}.",
        "Vos droits actuels ne changent pas.",
      ),
    },
    OwnerChanged: {
      subject: "Le compte de {{customer}} a changé de titulaire",
      body: letter(
        "Le compte de {{customer}} chez {{company}} appartient désormais à {{owner}}.",
        "Les moyens de paiement de l’ancien titulaire sont supprimés. Tant qu’aucun nouveau n’est ajouté, rien n’est prélevé automatiquement et les nouvelles factures sont à régler manuellement.",
        "Si vous ne vous y attendiez pas, veuillez nous contacter immédiatement.",
      ),
    },
    AccountsMerged: {
      subject: "Vos deux comptes chez {{company}} n’en font plus qu’un",
      body: letter(
        "Le compte de {{other}} ({{email}}) chez {{company}} fait désormais partie du compte de {{customer}}. Ses services, domaines, factures et demandes s’y trouvent, et toute personne qui avait accès à l’un des deux a maintenant accès à l’ensemble.",
        "Si vous ne vous y attendiez pas, veuillez nous contacter immédiatement.",
      ),
    },
    AccountsSplit: {
      subject: "Votre compte chez {{company}} est de nouveau indépendant",
      body: letter(
        "Le compte de {{customer}} chez {{company}} n’est plus fusionné avec celui de {{other}} ({{email}}). Chacun a retrouvé ses propres services, domaines, factures et demandes, et toute personne qui n’avait accès qu’à l’un des deux n’a de nouveau accès qu’à celui-là.",
        "Si vous ne vous y attendiez pas, veuillez nous contacter immédiatement.",
      ),
    },
    AccountOffered: {
      subject: "{{owner}} souhaite vous transférer le compte de {{customer}}",
      body: letter(
        "{{owner}} souhaite vous transférer le compte de {{customer}} chez {{company}}.",
        "Il vous appartiendra dès que vous aurez accepté. Vous pouvez accepter ou refuser ici jusqu’au {{until}} :\n{{link}}",
      ),
    },
    OfferDeclined: {
      subject: "{{invited}} ne reprend pas le compte",
      body: letter(
        "{{invited}} ne souhaite pas reprendre le compte de {{customer}} chez {{company}}.",
        "Le compte vous appartient toujours. Vous pouvez le proposer à un autre membre.",
      ),
    },
    AccountClosed: {
      subject: "Le compte de {{customer}} est fermé",
      body: letter(
        "Le compte de {{customer}} chez {{company}} est fermé. Plus personne ne peut s’y connecter et rien n’est plus facturé.",
        "Si vous ne vous y attendiez pas, veuillez nous contacter immédiatement. Nous pouvons rouvrir le compte.",
      ),
    },
    SignatureWanted: {
      subject: "À signer : {{file}}",
      body: letter(
        "Veuillez signer « {{file}} » et nous le renvoyer.",
        given("dueOn", "Nous en avons besoin pour le {{dueOn}}."),
        "Vous pouvez télécharger le fichier et le déposer signé ici :\n{{link}}",
      ),
    },
    EmailChanged: {
      subject: "Votre adresse de connexion a été modifiée",
      body: letter(
        "Vous vous connectez désormais chez {{company}} avec {{email}}, et non plus avec cette adresse.",
        "Si vous n’êtes pas à l’origine de ce changement, veuillez nous contacter immédiatement : quelqu’un d’autre peut peut-être se connecter en votre nom.",
      ),
    },
    EmailReplaced: {
      subject: "Votre adresse de connexion a été modifiée",
      body: letter(
        "Vous vous connectez désormais chez {{company}} avec {{email}}, et non plus avec cette adresse.",
        "Si vous n’êtes pas à l’origine de ce changement, annulez-le ici jusqu’au {{until}}. Tous les appareils seront alors déconnectés, et vous choisirez un nouveau mot de passe :\n{{link}}",
      ),
    },
    SignInChanged: {
      subject: "Votre connexion chez {{company}} a été modifiée",
      body: letter(
        "{{change}}",
        "Si vous n’êtes pas à l’origine de ce changement, choisissez immédiatement un nouveau mot de passe et contactez-nous : quelqu’un d’autre peut peut-être se connecter en votre nom.",
      ),
    },
    NewSignIn: {
      subject: "Nouvelle connexion chez {{company}}",
      body: letter(
        "Quelqu’un s’est connecté en votre nom chez {{company}} avec un navigateur que vous n’y aviez pas encore utilisé, ou plus depuis la fermeture de toutes vos sessions.",
        "Date : {{at}}\nAppareil : {{device}}\nAdresse réseau : {{origin}}",
        "S’il s’agit de vous, vous n’avez rien à faire. Sinon, choisissez immédiatement un nouveau mot de passe et déconnectez-vous partout ailleurs :\n{{link}}",
      ),
    },
    AddressChanged: {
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
    OrderCancelled: {
      subject: "Votre commande {{order}} a été annulée",
      body: letter(
        "Votre commande {{order}} a été annulée.",
        given("message", "{{message}}"),
        "Vous pouvez consulter la commande ici :\n{{link}}",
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
        "La facture {{invoice}} était à payer pour le {{dueOn}} et n’est pas encore réglée. Ceci est la relance n° {{notice}}.",
        "Reste à payer : {{balance}}\nRetard : {{daysLate}}",
        given("suspendOn", "Sans paiement d’ici là, votre service sera suspendu le {{suspendOn}}."),
        "Veuillez la régler rapidement pour éviter l’interruption de vos services :\n{{link}}",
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
    PaymentPending: {
      subject: "Paiement en cours pour {{invoice}}",
      body: letter(
        "Votre paiement pour {{invoice}} est en cours. Il peut s’écouler plusieurs jours avant que l’argent arrive.",
        "Montant : {{balance}}",
        "Vous n’avez rien à faire et ne devez pas payer une seconde fois. Nous vous écrirons dès que l’argent sera arrivé, ou si le paiement échoue. Nous l’attendons jusqu’au {{awaitedUntil}} et ne vous enverrons aucun rappel d’ici là.",
        "Vous pouvez en suivre l’état ici :\n{{link}}",
      ),
    },
    PaymentFailed: {
      subject: "Échec du paiement : {{invoice}}",
      body: letter(
        "Votre paiement pour {{invoice}} n’a pas abouti.",
        "Reste à payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Veuillez vérifier le moyen de paiement ou payer ici :\n{{link}}",
      ),
    },
    ChargeAhead: {
      subject: "Nous prélèverons {{balance}} pour {{invoice}} le {{day}}",
      body: letter(
        "Nous prélèverons {{invoice}} automatiquement le {{day}}.",
        "Montant : {{balance}}\nMoyen de paiement : {{description}}",
        "Si vous préférez payer autrement, vous pouvez le faire d’ici là :\n{{link}}",
      ),
    },
    ChargeImpossible: {
      subject: "Aucun moyen de paiement pour {{invoice}}",
      body: letter(
        "Nous voulions prélever {{invoice}} automatiquement, mais aucun moyen de paiement n’est enregistré pour cela.",
        "Reste à payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Veuillez payer ici. Vous pourrez aussi y enregistrer un moyen de paiement pour la prochaine fois :\n{{link}}",
      ),
    },
    PayMethodEnding: {
      subject: "Votre carte {{description}} expire ce mois-ci",
      body: letter(
        "Votre carte {{description}} est valable jusqu’en {{validUntil}}. Ensuite, nous ne pourrons plus y prélever vos renouvellements.",
        "Si votre banque vous a envoyé une nouvelle carte, veuillez l’ajouter ou saisir sa nouvelle date d’expiration ici :\n{{link}}",
      ),
    },
    PaymentReminder: {
      subject: "Rappel de paiement : {{invoice}}",
      body: letter(
        "Il reste un montant à régler pour ces factures : {{invoice}}.",
        details(["Reste à payer : ", "balance"], ["Échéance : ", "dueOn"], ["Retard : ", "daysLate"]),
        given(
          "awaitedUntil",
          "Comme convenu, nous attendons votre paiement jusqu’au {{awaitedUntil}}. D’ici là, rien ne sera suspendu et vous ne recevrez pas d’autre rappel.",
        ),
        given("link", "Vous pouvez payer ici :\n{{link}}"),
        paidMeanwhile,
      ),
    },
    PaymentRequested: {
      subject: "Payer ensemble : {{invoice}}",
      body: letter(
        "Vous pouvez régler ces factures en un seul paiement : {{invoice}}.",
        "Total à payer : {{balance}}\nPremière échéance : {{dueOn}}",
        "Vous pouvez payer ici :\n{{link}}",
      ),
    },
    PaymentShared: {
      subject: "Facture pour {{customer}} : {{invoice}}",
      body: letter(
        "{{customer}} vous demande de régler à sa place : {{invoice}}.",
        given("message", "{{message}}"),
        "À payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Vous pouvez payer ici jusqu’au {{validUntil}}, sans compte :\n{{link}}",
      ),
    },
    SharedPaid: {
      subject: "Paiement reçu pour {{invoice}}",
      body: letter("Merci pour votre paiement. {{invoice}} de {{customer}}, d’un montant de {{total}}, est réglée."),
    },
    PaymentRefunded: {
      subject: "Remboursement de la facture {{invoice}}",
      body: letter(
        "Nous vous avons remboursé {{amount}} de votre paiement de la facture {{invoice}}. Quelques jours peuvent s’écouler avant que vous ne receviez l’argent.",
        "Vous pouvez consulter la facture ici :\n{{link}}",
      ),
    },
    PaymentCredited: {
      subject: "Crédit issu de la facture {{invoice}}",
      body: letter(
        "Nous avons porté {{amount}} de votre paiement de la facture {{invoice}} au crédit de votre compte. Vous pouvez l’utiliser pour d’autres factures.",
        "Vous pouvez consulter la facture ici :\n{{link}}",
      ),
    },
    PaymentRecorded: {
      subject: "Paiement reçu : {{amount}}{{#invoice}} pour {{invoice}}{{/invoice}}",
      body: letter(
        "Merci pour votre paiement. Nous avons reçu {{amount}}.",
        "Date : {{day}}\nRéférence : {{reference}}{{#invoice}}\nFactures : {{invoice}}{{/invoice}}{{#credit}}\nCrédit actuel : {{credit}}{{/credit}}",
        "Vous pouvez consulter tous les paiements du mois ici :\n{{link}}",
      ),
    },
    PayoutRecorded: {
      subject: "Versement en votre faveur : {{amount}}",
      body: letter(
        "Nous vous avons versé {{amount}}.",
        "Date : {{day}}\nRéférence : {{reference}}{{#credit}}\nCrédit actuel : {{credit}}{{/credit}}",
        "Vous pouvez consulter tous les paiements du mois ici :\n{{link}}",
      ),
    },
    CreditChanged: {
      subject: "Votre crédit a changé : {{amount}}",
      body: letter(
        "Nous avons modifié le crédit de votre compte.",
        "Modification : {{amount}}\nMotif : {{reason}}\nCrédit actuel : {{credit}}",
        "Vous pouvez consulter toutes les modifications ici :\n{{link}}",
      ),
    },
    CreditNoteIssued: {
      subject: "Avoir {{note}} sur la facture {{invoice}}",
      body: letter(
        "Voici l’avoir {{note}} d’un montant de {{total}}. Il rectifie la facture {{invoice}}.",
        "Motif : {{reason}}",
        "Vous pouvez consulter la facture ici :\n{{link}}",
      ),
    },
    DebitNoteIssued: {
      subject: "Note de débit {{note}} sur la facture {{invoice}}",
      body: letter(
        "Voici la note de débit {{note}} d’un montant de {{total}}. Elle s’ajoute à la facture {{invoice}}.",
        "Motif : {{reason}}",
        "Reste à payer : {{balance}}\nÉchéance : {{dueOn}}",
        "Vous pouvez la consulter et la payer ici :\n{{link}}",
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
    ServicePassword: {
      subject: `Nouveau mot de passe : ${service}`,
      body: letter(
        `Votre service ${service} a un nouveau mot de passe.`,
        "Ce lien l’affiche une seule fois, jusqu’au {{until}} :\n{{link}}",
      ),
    },
    MailboxSettings: {
      subject: "Boîte aux lettres : {{mailbox}}",
      body: letter(
        "La boîte aux lettres {{mailbox}} est prête. Les logiciels de messagerie ont besoin de ces paramètres.",
        details(["Nom d’utilisateur : ", "mailbox"], ["Serveur : ", "server"]),
        "Courrier entrant : IMAP, port 993, SSL/TLS\nCourrier sortant : SMTP, port 465, SSL/TLS",
        "La personne qui a créé la boîte aux lettres connaît le mot de passe.",
      ),
    },
    ServiceSuspended: {
      subject: `Service suspendu : ${service}`,
      body: letter(
        `Votre service ${service} a été suspendu.`,
        "Motif : {{reason}}",
        given("resumesOn", "Il sera de nouveau disponible le {{resumesOn}}."),
        "Vous trouverez les détails ici :\n{{link}}",
      ),
    },
    ServiceUnsuspended: {
      subject: `Service rétabli : ${service}`,
      body: letter(`Votre service ${service} est de nouveau actif.`, "Vous pouvez le gérer ici :\n{{link}}"),
    },
    ServiceChanged: {
      subject: `Service modifié : ${service}`,
      body: letter(
        `Votre service a été modifié. Vous disposez maintenant de ${service}.{{#price}} Il coûte {{price}} ({{cycle}}).{{/price}}`,
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    PricesChanged: {
      subject: "Nouveaux prix à partir du {{day}}",
      body: letter(
        "À partir du {{day}}, ces prix changent :",
        "{{items}}",
        "{{#reason}}{{reason}}{{/reason}}",
        "Le nouveau prix s’applique au premier renouvellement à cette date ou après. Ce qui est déjà payé ne change pas.",
        "Vous trouverez vos services et domaines ici :\n{{link}}",
      ),
    },
    UsageWarning: {
      subject: `{{share}} de la quantité incluse consommés : ${service}`,
      body: letter(
        `Votre service ${service} a consommé {{share}} de ce qu’un mois comprend.`,
        "{{metric}} : {{used}}\nInclus : {{included}}",
        "Ce qui dépasse est facturé aux prix de l’offre, sur la facture qui suit la fin du mois.",
        "Vous pouvez voir la consommation et fixer une limite ici :\n{{link}}",
      ),
    },
    UsageLimitReached: {
      subject: `Limite de consommation atteinte : ${service}`,
      body: letter(
        `La consommation de votre service ${service} a atteint ce mois-ci la limite que vous avez fixée.`,
        "Jusqu’ici : {{amount}}\nLimite : {{limit}}",
        "Le service continue, et sa consommation est facturée. Vous pouvez ici modifier la limite ou faire suspendre le service lorsqu’elle est atteinte :\n{{link}}",
      ),
    },
    CancellationReceived: {
      subject: `Votre résiliation : ${service}`,
      body: letter(
        `Nous avons bien reçu la résiliation de ${service}. {{#endsOn}}Le service fonctionne jusqu’au {{endsOn}}, puis il est supprimé avec toutes ses données.{{/endsOn}}{{^endsOn}}Le service est en cours de suppression avec toutes ses données.{{/endsOn}}`,
        "Si ce n’était pas voulu, écrivez-nous sans attendre :\n{{link}}",
      ),
    },
    ServiceEnding: {
      subject: `Fin prochaine du service : ${service}`,
      body: letter(
        `Votre service ${service} fonctionne jusqu’au {{endsOn}}, puis il est supprimé avec toutes ses données.`,
        given("reason", "Motif : {{reason}}"),
        "Pensez à sauvegarder d’ici là ce dont vous avez besoin. Si vous avez une question, écrivez-nous :\n{{link}}",
      ),
    },
    LastDayAhead: {
      subject: `Se termine le {{endsOn}} : ${service}`,
      body: letter(
        `Votre service ${service} fonctionne jusqu’au {{endsOn}}, puis il est supprimé avec toutes ses données.`,
        given("change", "Pour le conserver, changez de formule d’ici là :\n{{change}}"),
        "Pensez à sauvegarder d’ici là ce dont vous avez besoin. Votre service se trouve ici :\n{{link}}",
      ),
    },
    ServiceEnded: {
      subject: `Fin du service : ${service}`,
      body: letter(
        `Votre service ${service} a pris fin. Il ne sera plus facturé.`,
        "Si vous en avez de nouveau besoin ou si vous avez une question, écrivez-nous.",
      ),
    },
    HoldingsGiven: {
      subject: "Transféré à un autre client : {{holdings}}",
      body: letter(
        "Nous avons transféré de votre compte à celui d’un autre client : {{holdings}}.",
        "Rien ne vous est plus facturé à ce titre. Vos factures restent dans votre compte.",
        "Si vous n’étiez pas au courant, écrivez-nous.",
      ),
    },
    HoldingsTaken: {
      subject: "Transféré sur votre compte : {{holdings}}",
      body: letter(
        "Nous avons transféré sur votre compte : {{holdings}}.",
        "C’est désormais à vous que nous le facturons. Vous trouverez tout ici :\n{{link}}",
      ),
    },
    DomainRegistered: {
      subject: "Le domaine {{domain}} est enregistré",
      body: letter(
        "Le domaine {{domain}} est maintenant enregistré à votre nom{{#expiresOn}} jusqu’au {{expiresOn}}{{/expiresOn}}.",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    TransferCodeMissing: {
      subject: "Il manque le code de transfert de {{domain}}",
      body: letter(
        "Le transfert du domaine {{domain}} chez nous pourra commencer dès que nous aurons son code de transfert. Vous l’obtenez auprès du bureau d’enregistrement actuel, qui l’appelle peut-être code d’autorisation ou code EPP. Le domaine ne doit pas y être verrouillé.",
        "Vous pouvez saisir le code ici :\n{{link}}",
      ),
    },
    DomainTransferBegun: {
      subject: "Le transfert de {{domain}} a commencé",
      body: letter(
        "Nous avons demandé le transfert du domaine {{domain}} chez nous. Cela peut prendre plusieurs jours. Le bureau d’enregistrement actuel vous demandera peut-être votre accord par e-mail.",
        "Nous vous écrirons dès que le transfert sera terminé. Vous pouvez le suivre ici :\n{{link}}",
      ),
    },
    DomainTransferred: {
      subject: "Le transfert de {{domain}} est terminé",
      body: letter(
        "Le domaine {{domain}} a été transféré chez nous.{{#expiresOn}} Il est enregistré jusqu’au {{expiresOn}}.{{/expiresOn}}",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    DomainTransferFailed: {
      subject: "Le transfert de {{domain}} a échoué",
      body: letter(
        "Le domaine {{domain}} n’a pas pu être transféré chez nous.{{#reason}} Le bureau d’enregistrement donne ce motif :\n{{reason}}{{/reason}}",
        "Souvent, le domaine est encore verrouillé chez le bureau d’enregistrement actuel ou le code de transfert n’est plus valable. Une fois ce point réglé, vous pouvez relancer le transfert avec un nouveau code.",
        "Vous pouvez le faire ici :\n{{link}}",
      ),
    },
    DomainRenewed: {
      subject: "Le domaine {{domain}} est renouvelé",
      body: letter(
        "Le domaine {{domain}} a été renouvelé{{#expiresOn}} jusqu’au {{expiresOn}}{{/expiresOn}}.",
        "Vous pouvez le gérer ici :\n{{link}}",
      ),
    },
    DomainFree: {
      subject: "{{domain}} est disponible",
      body: letter(
        "Le domaine {{domain}}, qui était pris lors de votre demande, est maintenant disponible. Il reviendra à la première personne qui le commandera.",
        "Vous pouvez l’enregistrer ici :\n{{link}}",
        "C’est le seul message à ce sujet. Si quelqu’un d’autre est plus rapide, vous pouvez à nouveau faire surveiller le domaine.",
      ),
    },
    DomainExpiring: {
      subject: "Le domaine {{domain}} expire le {{expiresOn}}",
      body: letter(
        "L’enregistrement du domaine {{domain}} prend fin le {{expiresOn}}.",
        "{{renewal}}",
        given("link", "Vous pouvez le gérer ici :\n{{link}}"),
      ),
    },
    DomainExpired: {
      subject: "Le domaine {{domain}} a expiré",
      body: letter(
        "L’enregistrement du domaine {{domain}} a pris fin le {{expiresOn}}. Les sites web et les adresses e-mail qui l’utilisent risquent de ne plus fonctionner.",
        "Vous pouvez encore le renouveler jusqu’au {{renewableUntil}}. Ensuite, il risque d’être perdu et d’autres pourront l’enregistrer.",
        "{{renewal}}",
        given("link", "Vous pouvez le gérer ici :\n{{link}}"),
      ),
    },
    DomainEnded: {
      subject: "Le domaine {{domain}} ne peut plus être renouvelé",
      body: letter(
        "L’enregistrement du domaine {{domain}} a pris fin le {{expiresOn}} et n’a pas été renouvelé à temps. Nous ne pouvons plus le renouveler pour vous.",
        "Dès que le registre libérera le domaine, n’importe qui pourra l’enregistrer.",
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
    TicketFee: {
      subject: "{{subject}}",
      body: letter(
        "Pour votre demande {{ticket}}, nous pouvons faire ceci dès que vous l’aurez accepté :",
        "{{description}}\nAu plus : {{total}}\nValable jusqu’au : {{validUntil}}",
        given("link", "Vous pouvez l’accepter ou la refuser ici :\n{{link}}"),
      ),
    },
    TicketLink: {
      subject: "{{subject}}",
      body: letter(
        "Voici un nouveau lien vers votre demande {{ticket}}. Il est valable jusqu’au {{validUntil}}. Les précédents ne fonctionnent plus.",
        given("link", "{{link}}"),
      ),
    },
    TicketClosed: {
      subject: "{{subject}}",
      body: letter(
        "Sans nouvelles de votre part depuis quelque temps, nous avons fermé votre demande {{ticket}}. S’il reste un point à régler, répondez simplement à cet e-mail : la demande sera rouverte.",
        given("link", "Vous retrouverez tous les messages ici :\n{{link}}"),
        given("opinion", "Notre aide vous a-t-elle été utile ? Dites-le-nous ici :\n{{opinion}}"),
      ),
    },
    TicketOpinion: {
      subject: "Votre avis sur notre aide : {{subject}}",
      body: letter(
        "Nous avons fermé votre demande {{ticket}}. Notre aide vous a-t-elle été utile ?",
        given("link", "Une minute suffit pour nous le dire :\n{{link}}"),
      ),
    },
    MailRefused: {
      subject: "Votre message n’a pas été accepté",
      body: letter(
        "Votre message{{#subject}} « {{subject}} »{{/subject}} n’a pas été accepté, et personne ne l’a lu.",
        "{{reason}}",
      ),
    },
    IssueTold: {
      subject: "{{status}} : {{subject}}",
      body: letter(
        "Voici du nouveau au sujet de « {{subject}} » : {{status}}",
        "{{message}}",
        given("until", "Fin prévue : {{until}}"),
        given("link", "Retrouvez ici tout ce que nous avons indiqué à ce sujet :\n{{link}}"),
      ),
    },
    WorkAhead: {
      subject: "Travaux planifiés : {{subject}}",
      body: letter(
        "Nous allons intervenir sur notre réseau.",
        "Début : {{at}}{{#until}}\nFin prévue : {{until}}{{/until}}",
        "{{message}}",
        given("link", "Pour en savoir plus :\n{{link}}"),
      ),
    },
    IssueSummary: {
      subject: "Ce qui s’est passé : {{subject}}",
      body: letter(
        "L’incident est terminé. Voici ce qui s’est passé et ce que nous faisons pour y remédier :",
        "{{message}}",
        given("link", "Les mesures et tout le suivi se trouvent ici :\n{{link}}"),
      ),
    },
    StockWaitInvited: {
      subject: "Confirmation : liste d’attente pour {{product}}",
      body: letter(
        "Quelqu’un nous a demandé d’avertir cette adresse dès que {{product}} sera de nouveau disponible. Si c’était vous, ouvrez ce lien avant le {{validUntil}} :\n{{link}}",
        "Sinon, ignorez ce message. Vous n’en recevrez pas d’autre.",
      ),
    },
    StockArrived: {
      subject: "{{product}} est disponible",
      body: letter(
        "{{product}} est de nouveau disponible et vous est réservé jusqu’au {{until}}.",
        "Vous pouvez commander ici :\n{{link}}",
        "Ensuite, la réservation passera à la personne suivante sur la liste d’attente.",
      ),
    },
    FollowerInvited: {
      subject: "Confirmation : état du réseau de {{company}}",
      body: letter(
        "Quelqu’un nous a demandé d’envoyer à cette adresse des informations sur notre réseau. Si c’était vous, ouvrez ce lien avant le {{validUntil}} :\n{{link}}",
        "Sinon, ignorez ce message. Vous n’en recevrez pas d’autre.",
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
    QuoteShared: {
      subject: "Devis {{quote}} pour {{customer}} : {{subject}}",
      body: letter(
        "Une commande pour {{customer}} attend une décision : {{subject}}",
        given("message", "{{message}}"),
        "{{items}}",
        "Total : {{total}}\nValable jusqu’au : {{validUntil}}",
        given("link", "Vous pouvez le consulter et l’accepter ici :\n{{link}}"),
      ),
    },
    QuoteEnding: {
      subject: "Devis {{quote}} valable jusqu’au {{validUntil}} : {{subject}}",
      body: letter(
        "Notre devis expire bientôt : {{subject}}",
        "{{items}}",
        "Total : {{total}}\nValable jusqu’au : {{validUntil}}",
        given("link", "Vous pouvez le consulter et l’accepter ici :\n{{link}}"),
      ),
    },
    QuoteAccepted: {
      subject: "Devis {{quote}} accepté : {{subject}}",
      body: letter(
        "Merci d’avoir accepté le devis {{quote}}. Voici ce dont nous avons convenu : {{subject}}",
        "{{items}}",
        `Total : {{total}}\n${details(["Acompte : ", "deposit"], ["Solde : ", "rest"])}`,
        "{{#deposit}}La suite : l’acompte est à payer pour le {{dueOn}} et le solde pour le {{restOn}}. Vous recevez une facture pour chacun, dans un message séparé.{{/deposit}}{{^deposit}}La suite : vous recevez la facture dans un message séparé. Elle est à payer pour le {{dueOn}}.{{/deposit}}",
        "Vous pouvez consulter et payer la facture ici :\n{{link}}",
      ),
    },
    QuoteMessage: {
      subject: "Devis {{quote}} : réponse de {{actor}}",
      body: letter(
        "{{actor}} vous a écrit au sujet du devis « {{subject}} » :",
        "{{message}}",
        "Vous pouvez consulter le devis et répondre ici :\n{{link}}",
      ),
    },
    ProjectMessage: {
      subject: "{{project}} : message de {{actor}}",
      body: letter(
        "{{actor}} vous a écrit au sujet du projet « {{project}} » :",
        "{{message}}",
        "Vous pouvez consulter le projet et répondre ici :\n{{link}}",
      ),
    },
    TaskWaiting: {
      subject: "{{project}} – à confirmer : {{task}}",
      body: letter(
        "Dans le projet « {{project}} », cette tâche attend votre confirmation : {{task}}",
        given("dueOn", "Elle est à rendre pour le {{dueOn}}."),
        "Vous pouvez la confirmer ou la renvoyer ici :\n{{link}}",
      ),
    },
    TaskAnswered: {
      subject: "{{project}} – {{event}} : {{task}}",
      body: letter(
        "Voici la réponse donnée à la tâche « {{task}} » du projet « {{project}} ».",
        "Réponse : {{event}}",
        given("details", "{{details}}"),
        given("message", "Remarque : {{message}}"),
        "Vous pouvez consulter le projet ici :\n{{link}}",
      ),
    },
    CommissionPaid: {
      subject: "Votre commission : {{amount}}",
      body: letter(
        "Nous avons ajouté {{amount}} de commission d’affiliation au crédit de votre compte. Merci pour vos recommandations.",
      ),
    },
    PayoutRequested: {
      subject: "Versement de {{amount}} demandé",
      body: letter(
        "Nous avons reçu votre demande de versement de {{amount}}. Nous enverrons cette somme sur le compte bancaire de {{holder}} se terminant par {{ending}} et vous écrirons dès que le virement sera parti.",
        "Si cette demande ne vient pas de vous, contactez-nous immédiatement.",
      ),
    },
    PayoutSent: {
      subject: "Versement de {{amount}} effectué",
      body: letter(
        "Nous avons viré {{amount}} sur le compte bancaire de {{holder}} se terminant par {{ending}}.",
        "Référence : {{reference}}",
      ),
    },
    PayoutDeclined: {
      subject: "Versement de {{amount}} refusé",
      body: letter(
        "Nous ne pouvons pas effectuer le versement de {{amount}} que vous avez demandé.",
        "Motif : {{reason}}",
        "Cette somme est de nouveau disponible sur votre compte.",
      ),
    },
    AffiliateMonthly: {
      subject: "Votre programme d’affiliation : {{period}}",
      body: letter(
        "Voici vos résultats d’affiliation pour la période {{period}}.",
        "Services commandés : {{referred}}\nCommission gagnée : {{earned}}\nCommission versée : {{paidOut}}",
        "Voici où en est votre commission aujourd’hui.",
        "Disponible : {{payable}}\nPas encore confirmée : {{maturing}}",
        "Vous trouverez le détail ici :\n{{link}}",
      ),
    },
    Statement: {
      subject: "Relevé de votre compte : {{period}}",
      body: letter(
        "Vous trouverez ci-joint le relevé de votre compte pour la période {{period}}.",
        "Solde à la fin : {{closing}}",
        given("link", "Vous pouvez aussi le consulter ici :\n{{link}}"),
      ),
    },
    TaxIdUnknown: {
      subject: "Votre numéro de TVA n’a pas pu être confirmé",
      body: letter(
        "L’administration fiscale ne connaît pas le numéro de TVA {{taxId}} qui figure dans votre compte.",
        "Tant que votre numéro n’est pas confirmé, nous appliquons les taxes comme pour tous ceux qui n’en ont pas.",
        "Veuillez vérifier le numéro ici :\n{{link}}",
      ),
    },
    StaffNewOrder: {
      subject: "Nouvelle commande {{order}}",
      body: paragraphs("Commande {{order}} de {{customer}} :", "{{items}}", "Total : {{total}}", "{{link}}"),
    },
    StaffTicket: {
      subject: "{{subject}}",
      body: paragraphs("{{customer}} a écrit dans la demande {{ticket}} :", "{{message}}", "{{link}}"),
    },
    StaffHeldMail: {
      subject: "{{subject}}",
      body: paragraphs(
        "{{customer}} a écrit un e-mail au sujet de la demande {{ticket}} sans y participer. Seule l’équipe voit le message tant que personne ne l’a admis :",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAssignment: {
      subject: "{{subject}}",
      body: paragraphs(
        "La demande {{ticket}} vous est attribuée. Le dernier message, de {{customer}} :",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffProfileChanged: {
      subject: "{{customer}} a modifié ses informations",
      body: paragraphs(
        "{{customer}} a modifié les informations du compte :",
        "{{changes}}",
        "La fiche du client se trouve ici :\n{{link}}",
      ),
    },
    StaffFileReceived: {
      subject: "Fichier de {{customer}} : {{file}}",
      body: paragraphs(
        "{{customer}} a déposé le fichier « {{file}} ».",
        "Les fichiers du client se trouvent ici :\n{{link}}",
      ),
    },
    StaffDomains: {
      subject: "Écarts avec les bureaux d’enregistrement",
      body: paragraphs(
        "Pour ces domaines, les bureaux d’enregistrement ont d’autres données que celles qui figuraient ici :",
        "{{items}}",
        "{{link}}",
      ),
    },
    StaffKeyEnding: {
      subject: "La clé d’API « {{description}} » expire le {{until}}",
      body: paragraphs(
        "Votre clé d’API « {{description}} », qui se termine par {{ending}}, est valable jusqu’au {{until}}. Les programmes qui l’utilisent seront ensuite refusés.",
        given("at", "Dernière utilisation : {{at}}"),
        "La clé qui la remplace a les mêmes droits. L’ancienne reste valable quelques jours, le temps d’installer la nouvelle :\n{{link}}",
      ),
    },
    StaffTicketRule: {
      subject: "Demande en attente : {{subject}} ({{rule}})",
      body: paragraphs(
        "La demande {{ticket}} attend depuis trop longtemps, selon la règle « {{rule}} ». Le dernier message, de {{customer}} :",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffReplyDue: {
      subject: "Réponse attendue pour le {{dueBy}} : {{subject}}",
      body: paragraphs(
        "La demande {{ticket}} attend une réponse au plus tard le {{dueBy}}. Le message auquel répondre, de {{customer}} :",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffAnswerUnsent: {
      subject: "Non envoyée : réponse à {{subject}}",
      body: paragraphs(
        "Votre réponse à la demande {{ticket}} de {{customer}} n’a pas été envoyée. Elle y est conservée comme brouillon.",
        "Motif : {{reason}}",
        "Le dernier message de la demande :",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffTicketNews: {
      subject: "Du nouveau : {{subject}}",
      body: paragraphs(
        "{{actor}} est intervenu dans la demande {{ticket}}, que vous suivez :",
        "{{event}}",
        "{{message}}",
        "{{link}}",
      ),
    },
    StaffMention: {
      subject: "{{actor}} vous cite : {{subject}}",
      body: paragraphs("{{actor}} vous cite dans une note de la demande {{ticket}} :", "{{message}}", "{{link}}"),
    },
    StaffProjectNews: {
      subject: "Du nouveau : {{project}}",
      body: paragraphs(
        "{{actor}} est intervenu dans le projet « {{project}} », que vous suivez :",
        "{{event}}",
        "{{link}}",
      ),
    },
    StaffProjectMention: {
      subject: "{{actor}} vous cite : {{project}}",
      body: paragraphs("{{actor}} vous cite dans un message du projet « {{project}} » :", "{{message}}", "{{link}}"),
    },
    StaffCancellation: {
      subject: "Résiliation : {{product}}{{#domain}} – {{domain}}{{/domain}}",
      body: paragraphs(
        "{{customer}} souhaite mettre fin à ce service : {{product}}{{#domain}} – {{domain}}{{/domain}}",
        "Échéance : {{endsOn}}",
        given("reason", "Motif : {{reason}}"),
        "{{link}}",
      ),
    },
    StaffQuoteAnswered: {
      subject: "Devis {{quote}} – {{event}}",
      body: paragraphs(
        "{{customer}} a répondu à ce devis : {{subject}}",
        "Devis : {{quote}}\nRéponse : {{event}}\nTotal : {{total}}",
        "{{link}}",
      ),
    },
    StaffQuoteMessage: {
      subject: "Devis {{quote}} – {{#event}}{{event}}{{/event}}{{^event}}message de {{customer}}{{/event}}",
      body: paragraphs(
        "{{customer}} a écrit au sujet de ce devis : {{subject}}",
        given("event", "{{event}}"),
        given("details", "{{details}}"),
        given("message", "{{message}}"),
        "{{link}}",
      ),
    },
    StaffTodo: {
      subject: "À faire : {{todo}}",
      body: paragraphs(
        "Voici ce qui est à faire : {{todo}}",
        given("dueOn", "Pour le : {{dueOn}}"),
        given("details", "{{details}}"),
        "{{link}}",
      ),
    },
    StaffView: {
      subject: "{{view}} : du nouveau ({{count}})",
      body: paragraphs("Du nouveau dans la vue « {{view}} » : {{count}}", given("details", "{{details}}"), "{{link}}"),
    },
    StaffReports: {
      subject: "Rapports : {{period}}",
      body: "Période : {{period}}\n\n{{#reports}}{{report}}\n{{details}}{{#reason}}\n{{reason}}{{/reason}}{{#link}}\n{{link}}{{/link}}\n\n{{/reports}}",
    },
    StaffSummary: {
      subject: "Tâches quotidiennes du {{day}}{{#failures}} : {{failures}} en échec{{/failures}}",
      body: paragraphs(
        "Voici ce qui a été fait le {{day}} :",
        "{{details}}",
        given("failures", "En échec : {{failures}}"),
        given("heldBack", "En attente de validation :\n{{heldBack}}"),
        "Tous les détails :\n{{link}}",
      ),
    },
    StaffNoteMention: {
      subject: "{{actor}} vous cite : {{customer}}",
      body: paragraphs("{{actor}} vous cite dans une note sur le client {{customer}} :", "{{message}}", "{{link}}"),
    },
    StaffDigest: {
      subject: "Résumé du {{day}}",
      body: "Reçu depuis le dernier résumé :\n\n{{#entries}}{{at}} – {{subject}}\n{{link}}\n\n{{/entries}}",
    },
    StaffFailure: {
      subject: "Échec : {{task}}{{#subject}} – {{subject}}{{/subject}}",
      body: paragraphs(
        "Cette tâche a échoué : {{task}}{{#subject}} – {{subject}}{{/subject}}",
        "Motif : {{reason}}",
        "Vous pouvez la relancer ou l’abandonner ici :\n{{link}}",
      ),
    },
    StaffDispute: {
      subject: "Contestation : {{amount}} de {{customer}}",
      body: paragraphs(
        "{{customer}} conteste {{amount}} du paiement {{payment}} via {{provider}}. Motif : {{reason}}",
        "{{#dueBy}}Vous pouvez répondre jusqu’au {{dueBy}}.{{/dueBy}}{{^dueBy}}Aucune réponse n’est nécessaire pour le moment.{{/dueBy}}",
        "Le litige se trouve ici :\n{{link}}",
      ),
    },
    StaffDisputeDecided: {
      subject: "Litige tranché : {{amount}} de {{customer}}",
      body: paragraphs(
        "Le litige de {{customer}} sur {{amount}} du paiement {{payment}} via {{provider}} est tranché.",
        "{{event}}",
        "Le litige se trouve ici :\n{{link}}",
      ),
    },
    StaffRefundFailed: {
      subject: "Remboursement en échec : {{customer}}",
      body: paragraphs(
        "{{customer}} n’a pas reçu un remboursement : {{event}}",
        "Ce qui a été comptabilisé reste en l’état jusqu’à ce que vous le régliez. Le paiement se trouve ici :\n{{link}}",
      ),
    },
    StaffDelivery: {
      subject: "Facture électronique pour {{customer}} : {{event}}",
      body: paragraphs(
        "{{event}}",
        "Client : {{customer}}",
        given("reason", "Réponse du point d’accès : {{reason}}"),
        "La facture se trouve ici :\n{{link}}",
      ),
    },
    StaffServer: {
      subject: "{{event}}",
      body: paragraphs(
        "{{event}}",
        "Chaque minute, wsctl essaie de joindre le serveur depuis la machine où il fonctionne. Le dernier résultat se trouve ici :\n{{link}}",
      ),
    },
    StaffMailReturned: {
      subject: "E-mail à {{email}} retourné",
      body: paragraphs(
        "Un e-mail n’a pas pu être remis à {{email}}.",
        given("customer", "Client : {{customer}}"),
        "Réponse du serveur de messagerie : {{reason}}",
        "Personne ne lit sans doute ce qui est envoyé à cette adresse. Les autres e-mails qui en reviennent ne vous sont pas signalés pendant un mois. L’e-mail se trouve ici :\n{{link}}",
      ),
    },
    StaffCampaignHalted: {
      subject: "Campagne arrêtée : {{event}}",
      body: paragraphs(
        "La campagne « {{event}} » ne se poursuit pas.",
        "Motif : {{reason}}",
        "Une fois le problème réglé, vous pouvez la lancer ou la reprendre ici :\n{{link}}",
      ),
    },
    StaffVisitorBlocked: {
      subject: "Trop de connexions échouées avec {{email}}",
      body: paragraphs(
        "Depuis le réseau {{network}}, quelqu’un a tenté trop de fois de se connecter à l’espace de l’équipe sans y parvenir, la dernière fois avec {{email}}.",
        "Personne ne peut s’y connecter avec un mot de passe jusqu’au {{until}}.",
        "Si ce n’était ni vous ni un membre de l’équipe, regardez ce qui est venu d’autre de ce réseau et bloquez-le plus longtemps si nécessaire :\n{{link}}",
      ),
    },
    StaffEvent: {
      subject: "Événement : {{event}}",
      body: paragraphs("{{event}}", "{{details}}", given("link", "Vous trouverez les détails ici :\n{{link}}")),
    },
  },
  action: {
    accept_invitation: "Accepter l’invitation",
    see_members: "Ouvrir les membres",
    see_accounts: "Ouvrir les comptes",
    answer: "Répondre",
    check_details: "Vérifier les informations",
    choose_password: "Choisir un mot de passe",
    keep_second_step: "Conserver la deuxième étape",
    take_back: "Reprendre l’adresse",
    see_password: "Afficher le mot de passe",
    confirm_address: "Confirmer l’adresse",
    open: "Ouvrir",
    pay: "Payer maintenant",
    rate: "Évaluer notre aide",
    see_account: "Ouvrir votre compte",
    see_issue: "Voir les détails",
    see_blocks: "Voir les réseaux bloqués",
    see_commissions: "Voir les commissions",
    see_customer: "Ouvrir le client",
    see_day: "Voir les tâches quotidiennes",
    replace_key: "Remplacer la clé",
    see_differences: "Voir les écarts",
    see_dispute: "Ouvrir le litige",
    see_domain: "Voir le nom de domaine",
    order_domain: "Enregistrer le domaine",
    order_product: "Commander",
    see_failures: "Voir les tâches en échec",
    see_invoice: "Voir la facture",
    see_credit: "Voir le crédit",
    see_notes: "Voir les notes",
    see_order: "Ouvrir la commande",
    see_payment: "Ouvrir le paiement",
    see_pay_methods: "Voir les moyens de paiement",
    see_project: "Voir le projet",
    see_files: "Voir les fichiers",
    see_quote: "Voir le devis",
    see_service: "Voir le service",
    see_services: "Voir les services",
    see_mail: "Voir l’e-mail",
    see_campaign: "Ouvrir la campagne",
    see_servers: "Voir les serveurs",
    see_statement: "Voir le relevé",
    see_ticket: "Ouvrir la demande",
    see_todo: "Ouvrir la tâche",
    see_view: "Ouvrir la vue",
    sign_in: "Se connecter",
    see_sign_ins: "Voir les connexions",
  },
  greeting: (name) => (name === null ? "Bonjour," : `Bonjour ${name},`),
  signature: (company) => `Cordialement,\n${company}`,
  border: "Veuillez écrire votre réponse au-dessus de cette ligne",
  refusal: {
    unreadable: "Ce message est illisible.",
    too_large: "Ce message est trop volumineux.",
    no_sender: "Ce message n’indique pas qui l’a envoyé.",
    empty: "Ce message est vide.",
    no_department: "Cette adresse n’existe pas ici.",
    customers_only: "Cette adresse n’accepte que les messages de nos clients.",
    replies_only:
      "Cette adresse n’accepte que les réponses à des demandes existantes. Veuillez plutôt nous écrire depuis notre site.",
    ticket_closed: "Cette demande est close. Veuillez écrire un nouveau message, sans son numéro dans l’objet.",
  },
  trial: {
    subject: "Un e-mail de wsctl",
    body: letter("wsctl a envoyé cet e-mail par {{way}}. Tout fonctionne."),
  },
  item: (description, amount) => `${description} : ${amount}`,
  changed: (what, before, after) => `${what} : ${before} → ${after}`,
  findings: { taken: "Repris :", open: "En attente de votre décision :", more: "La page en montre d’autres." },
  fault: "Erreur dans wsctl ; détails dans le journal du programme",
  undelivered: (failed, of) => `${failed} e-mails sur ${of} non remis`,
  repriced: ({ cycle, next, now }) =>
    cycle === null ? `${next} au lieu de ${now}` : `${next} au lieu de ${now} (${cycle})`,
  renewal: {
    automatic: (price) => `Il sera renouvelé dès que le renouvellement sera payé. Le renouvellement coûte ${price}.`,
    paid: "Le renouvellement est payé et sera effectué. Vous n’avez rien à faire.",
    off: "Le renouvellement automatique est désactivé. Si vous souhaitez conserver le domaine, veuillez le renouveler à temps.",
  },
  ending: {
    news: "Vous recevez ce message parce que vous avez demandé nos actualités et nos offres. Vous pouvez vous désabonner ici :",
    following: "Vous pouvez choisir ici lesquels de ces messages sont envoyés, et à qui :",
    follower: "Vous recevez ce message parce que vous suivez l’état de notre réseau. Vous pouvez vous désabonner ici :",
  },
  reports: {
    entries: "Entrées",
    tooLarge: "Pas de fichier, car il serait trop volumineux pour un e-mail",
  },
  signInChange: {
    password: "Votre mot de passe a été modifié",
    password_removed: "Votre mot de passe a été retiré. Vous vous connectez désormais sans lui.",
    mail_codes_on: "La connexion par code reçu par e-mail a été activée",
    mail_codes_off:
      "La connexion par code reçu par e-mail a été désactivée. Il n’est plus possible non plus de choisir un nouveau mot de passe par e-mail.",
    notices: "Vous recevrez désormais moins d’e-mails sur votre connexion, comme choisi dans « Connexion et sécurité »",
    authenticator_added: "Une application d’authentification a été configurée",
    authenticator_removed: "L’application d’authentification a été retirée",
    passkey_added: "Une clé d’accès a été ajoutée",
    passkey_removed: "Une clé d’accès a été retirée",
    identity_added: "Un compte d’un autre service a été associé. Vous pouvez vous connecter avec.",
    identity_removed: "Un compte d’un autre service a été dissocié",
    application_allowed:
      "Une de nos applications sait désormais qui vous êtes quand vous vous y connectez avec vos identifiants d’ici. Vous pouvez retirer cette autorisation dans « Connexion et sécurité ».",
    recovery_codes: "De nouveaux codes de récupération ont été créés. Les anciens ne sont plus valables.",
    recovery_code_used: "Une connexion a eu lieu avec l’un de vos codes de récupération",
    second_steps_removed:
      "La connexion en deux étapes a été retirée pour vous : votre mot de passe seul suffit désormais.",
    let_in: "Un navigateur a été autorisé depuis un autre de vos appareils, sans la deuxième étape",
  },
  disputeOutcome: {
    won: "Le litige est gagné. L’argent vous reste acquis.",
    takenBack:
      "Le litige est perdu. Le paiement est sorti des comptes, et les factures qu’il a réglées sont de nouveau à payer.",
    refunded:
      "Le litige est perdu. Le prestataire de paiement rend l’argent, ce qui est comptabilisé comme un remboursement.",
    left: "Le litige est perdu, mais le paiement figure encore dans les comptes : une partie a déjà été rendue, le client n’en a repris qu’une partie, ou le crédit qui en est issu est dépensé. Décidez sur le paiement de ce qu’il en advient.",
  },
  sample: {
    customer: "Camille Martin",
    message: "Merci pour votre message.\n\nNous avons vérifié, et tout fonctionne de nouveau.",
    name: "Camille Martin",
    product: "Hébergement web M",
    project: "Refonte du site",
    status: "En cours",
    reason: "Paiement en retard",
    event: "Priorité : moyenne → haute",
    rule: "Sans réponse depuis un jour",
    subject: "Question sur mon site",
  },
};
