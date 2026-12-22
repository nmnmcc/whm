import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Entreprise",
    look: "Apparence",
    front: "Page d’accueil",
    frame: "Menu et pied de page",
    web: "Recherche, statistiques, scripts",
    documents: "Documents",
    maintenance: "Maintenance",
    invoices: "Factures",
    services: "Commandes et services",
    domains: "Domaines",
    taxes: "Taxes",
    accounts: "Comptes",
    security: "Connexion et sécurité",
    retention: "Conservation des données",
    affiliates: "Affiliation",
    support: "Assistance",
    content: "Aide, actualités et réseau",
    mails: "E-mails",
    automation: "Automatisation",
    projects: "Projets",
    books: "Comptabilité",
    einvoicing: "Factures électroniques",
  },
  setting: {
    companyName: {
      label: "Nom de l’entreprise",
      help: "Figure sur les factures, dans les e-mails et en haut de chaque page.",
    },
    companyEmail: {
      label: "Adresse e-mail de l’entreprise",
      help: "Reçoit les réponses des clients, et les avis destinés à l’équipe que personne d’autre ne recevrait.",
    },
    companyAddress: {
      label: "Adresse de l’entreprise",
      help: "Figure ligne par ligne sur les factures et à la fin de chaque e-mail. Les adresses de son pays sont écrites sans le nom du pays.",
    },
    companyTaxId: {
      label: "Numéro fiscal",
      help: "Figure sur les factures. Laissez ce champ vide si vous n’en avez pas.",
    },
    language: {
      label: "Langue par défaut",
      help: "Pour les visiteurs dont la langue n’est pas disponible, pour les textes sans traduction et pour le journal.",
    },
    footerLinks: {
      label: "Liens au bas de chaque page",
      help: "Par exemple des mentions légales, là où la loi les exige.",
    },
    timeZone: { label: "Fuseau horaire", help: "Détermine quand un jour commence et quand une échéance est atteinte." },
    termsUrl: {
      label: "Conditions générales",
      help: "Adresse de la page que les clients acceptent en passant commande.",
    },
    privacyUrl: {
      label: "Adresse de votre politique de confidentialité",
      help: "Figure au pied de chaque page, et partout où le consentement des visiteurs est demandé.",
    },
    brandColor: {
      label: "Couleur",
      help: "Toutes les autres couleurs des pages et des e-mails en découlent, pour que tout reste lisible de jour comme de nuit.",
    },
    brandPalette: {
      label: "Nuances",
      help: "Comment les autres couleurs en sont tirées.",
    },
    brandCorners: {
      label: "Angles",
      help: "Des boutons, des cartes et des champs.",
    },
    ownStyles: {
      label: "Votre feuille de style",
      help: "CSS pour les pages des clients, qui a le dernier mot. L’équipe ne le reçoit jamais : une erreur n’enferme donc personne dehors.",
    },
    startHeadline: {
      label: "Titre",
      help: "Sans titre, les visiteurs sont accueillis au nom de votre entreprise.",
    },
    startText: {
      label: "Texte",
      help: "Ce que vous souhaitez dire en premier.",
    },
    startParts: {
      label: "Ce que contient la page",
      help: "De haut en bas.",
    },
    startPanels: {
      label: "Vos encadrés",
      help: "Par exemple pourquoi venir chez vous, chacun avec un lien si vous le souhaitez.",
    },
    menu: {
      label: "Menu",
      help: "Ce que tout le monde voit en haut des pages, dans cet ordre.",
    },
    socialAccounts: {
      label: "Vos comptes sur les réseaux",
      help: "Chacun figure sous forme d’icône au pied de chaque page.",
    },
    pageHeader: {
      label: "Texte au-dessus de chaque page",
      help: "Pour les clients et les visiteurs, par exemple l’annonce d’une offre.",
    },
    pageFooter: {
      label: "Texte au-dessous de chaque page",
      help: "Au-dessus des liens du pied de page.",
    },
    indexed: {
      label: "Les moteurs de recherche peuvent référencer les pages",
      help: "Uniquement celles que tout le monde peut lire. wsctl en dresse un plan pour les moteurs de recherche.",
    },
    statistics: {
      label: "Statistiques",
      help: "Un service qui compte les visites. wsctl en écrit le script et lui signale chaque commande payée, sans dire qui a commandé.",
    },
    statisticsAsks: {
      label: "Demander d’abord aux visiteurs",
      help: "Seuls ceux qui acceptent sont comptés. Laissez cette option activée, sauf si le service ne demande aucun consentement là où vivent vos clients.",
    },
    ownScript: {
      label: "Un script d’un autre éditeur",
      help: "Par exemple celui d’un chat. Il s’exécute sur les pages des clients, jamais sur celles de l’équipe.",
    },
    websites: {
      label: "Vos sites web",
      help: "Par exemple https://example.com, une par ligne. Leurs pages peuvent afficher les prix de la boutique.",
    },
    maintenance: {
      label: "Fermer les pages des clients",
      help: "Les membres de l’équipe connectés les voient toujours. L’API, les e-mails, les tâches et les paiements continuent.",
    },
    maintenanceText: {
      label: "Ce que disent alors les pages",
      help: "Sans texte, wsctl invite à revenir plus tard.",
    },
    maintenanceUrl: {
      label: "Envoyer tout le monde ailleurs",
      help: "Une adresse, par exemple celle de votre page d’état. Personne ne voit alors le texte.",
    },
    documentPaper: {
      label: "Papier",
      help: "Pour les factures et les devis en PDF.",
    },
    documentLogoWidth: {
      label: "Largeur du logo",
      help: "En millimètres, de 10 à 120. Un logo qui dépasserait 30 de haut est réduit.",
    },
    documentHeader: {
      label: "Texte en haut",
      help: "À côté du logo, sur la première page.",
    },
    documentFooter: {
      label: "Texte en bas",
      help: "Sur chaque page, huit lignes au plus. Par exemple les mentions légales de votre entreprise.",
    },
    payTo: {
      label: "À régler à",
      help: "Votre compte bancaire, par exemple. Figure sur les factures qui ne sont pas encore payées.",
    },
    documentFileName: {
      label: "Nom du fichier",
      help: "{{number}} doit y figurer. {{title}}, {{date}} et {{company}} sont aussi possibles.",
    },
    mailsCarryDocuments: {
      label: "Les e-mails contiennent le PDF",
      help: "Sinon, ils mènent seulement à la page de la facture ou du devis.",
    },

    invoiceNumbers: {
      label: "Numéros des factures",
      help: "{NUMBER} représente un numéro qui augmente sans trou, {YEAR}, {MONTH} et {DAY} le jour de la facture.",
    },
    proformaNumbers: {
      label: "Factures pro forma",
      help: "Si elles sont activées, les clients reçoivent une facture pro forma avec son propre numéro. Une fois payée, elle devient une facture avec le prochain numéro de facture et la date du paiement.",
    },
    creditNoteNumbers: {
      label: "Numéros des avoirs",
      help: "Un avoir reprend tout ou partie d’une facture. Les factures émises, elles, ne changent jamais.",
    },
    debitNoteNumbers: {
      label: "Numéros des notes de débit",
      help: "Une note de débit ajoute quelque chose à une facture, par exemple des frais de retard.",
    },
    invoiceDaysBefore: { label: "Facturer les renouvellements", help: "Pour laisser le temps de les régler." },
    invoiceDaysFor: {
      label: "Facturation à l’avance, par période",
      help: "Laissez un champ vide pour appliquer le nombre de jours ci-dessus. Les clients qui paient à l’année souhaitent souvent plus de temps.",
    },
    onlyOneUnpaid: {
      label: "Une seule facture impayée à la fois",
      help: "Un service n’est pas facturé de nouveau tant qu’une facture antérieure reste impayée. Les périodes manquées suivent ensuite, une par jour. Sinon, chaque période est facturée à son échéance.",
    },
    remindDaysBefore: { label: "Rappeler avant l’échéance", help: "Un e-mail rappelle une facture encore impayée." },
    billOnRegistrationDay: {
      label: "Facturer au jour de l’inscription",
      help: "Chaque client paie ses services le jour du mois où il s’est inscrit. Ce réglage prime sur le jour de facturation d’un produit et ne concerne ni les domaines ni les options supplémentaires.",
    },
    renewAhead: {
      label: "Renouvellement anticipé",
      help: "Les clients peuvent payer la période suivante d’un service avant de recevoir la facture. Ce n’est pas possible tant qu’une facture de ce service est impayée ou que sa résiliation est demandée.",
    },
    renewAheadDays: {
      label: "Délai du renouvellement anticipé",
      help: "Pour chaque cycle de facturation. 0 signifie que les services de ce cycle ne peuvent pas être renouvelés à l’avance. Un produit peut avoir ses propres limites.",
    },
    overdueNoticeDays: {
      label: "Relances",
      help: "À chacun de ces jours, par exemple 1, 3 et 7, une relance est envoyée. Sans aucun jour, rien n’est envoyé.",
    },
    applyCredit: {
      label: "Payer avec le crédit",
      help: "Les nouvelles factures sont réglées avec le crédit du client, dans la limite disponible.",
    },
    creditMinimum: {
      label: "Achat de crédit minimal",
      help: "Le moins qu’un client puisse ajouter en une fois, dans la devise par défaut. Laissez vide pour ne fixer aucune limite.",
    },
    creditMaximum: {
      label: "Achat de crédit maximal",
      help: "Le plus qu’un client puisse ajouter en une fois, dans la devise par défaut. Laissez vide pour ne fixer aucune limite.",
    },
    creditLimit: {
      label: "Crédit maximal par achat",
      help: "Les clients ne peuvent ajouter du crédit que jusqu’à ce solde. Les remboursements et les trop-perçus comptent, mais ne sont jamais refusés. Laissez vide pour ne fixer aucune limite.",
    },
    creditNeedsOrder: {
      label: "Réserver l’ajout de crédit aux clients ayant une commande active",
      help: "Cela évite que des inconnus s’en servent pour essayer des cartes volées.",
    },
    groupLines: {
      label: "Regrouper les lignes identiques",
      help: "Une facture indique « 5 × Hébergement web » au lieu de cinq lignes. Vous pouvez le désactiver pour un client ou un groupe.",
    },
    jointPayments: {
      label: "Permettre de payer plusieurs factures ensemble",
      help: "Les clients choisissent des factures impayées et paient la somme en une fois. Chaque facture reste et reçoit sa part. Votre équipe peut toujours le proposer.",
    },
    chargeDaysBefore: {
      label: "Débiter les moyens enregistrés",
      help: "Avec 0, ils sont débités le jour de l’échéance.",
    },
    cancelInvoicesAfter: {
      label: "Annuler les factures impayées",
      help: "Si rien n’a été payé. Les factures de services et de domaines qui existent encore sont conservées.",
    },
    chargeAgain: {
      label: "Débiter de nouveau après un refus",
      help: "Compté à partir de la première tentative. Les prestataires de paiement comptent les tentatives refusées ; elles n’ont donc pas lieu chaque jour.",
    },
    gatewayChoice: {
      label: "Permettre aux clients de choisir un autre prestataire de paiement pour une facture",
      help: "La facture d’un service ou d’une commande est payée via le prestataire choisi pour celui-ci. Si cette option est désactivée, les clients paient via ce prestataire, et seule l’équipe peut le changer.",
    },
    payMethodsRemovable: {
      label: "Permettre aux clients de supprimer leurs moyens de paiement enregistrés",
      help: "Sinon, seule l’équipe peut les supprimer, afin que les renouvellements soient débités comme convenu. Les clients peuvent toujours en ajouter d’autres et choisir celui qui est débité.",
    },
    endingNoticeDay: {
      label: "Prévenir les clients dont la carte expire ce mois-ci",
      help: "Par un e-mail pour chaque carte, ce jour du mois.",
    },
    keepExpiredMethods: {
      label: "Conserver les cartes expirées",
      help: "Sinon, une carte est supprimée le mois qui suit son dernier mois de validité, ici et chez le prestataire de paiement.",
    },
    lateFee: { label: "Facturer des frais de retard", help: "Ils s’ajoutent une fois à une facture restée impayée." },

    suspendAfter: {
      label: "Suspendre les services impayés",
      help: "Un service suspendu ne fonctionne plus et garde ses données.",
    },
    unsuspendWhenPaid: {
      label: "Réactiver après paiement",
      help: "Un service suspendu pour retard de paiement est réactivé dès qu’il est payé.",
    },
    terminateAfter: {
      label: "Supprimer les services restés impayés",
      help: "Ils sont supprimés avec toutes leurs données. Cela doit avoir lieu après la suspension.",
    },
    cancelOrdersAfter: {
      label: "Annuler les commandes restées impayées",
      help: "Sinon, elles attendent d’être payées ou annulées.",
    },
    restAfter: {
      label: "Marquer les clients comme inactifs (jours)",
      help: "Nombre de jours après la dernière connexion au bout desquels un client sans service en cours ni facture ouverte est considéré comme inactif. Une commande le rend de nouveau actif. Laissez vide pour que seule l’équipe en décide.",
    },
    creditDowngrades: {
      label: "Crédit en cas de forfait moins cher",
      help: "Les clients qui passent à un forfait moins cher reçoivent sous forme de crédit la différence pour la période déjà payée.",
    },
    customerActions: {
      label: "Ce que les clients peuvent faire de leurs machines",
      help: "Seulement là où le panneau de la machine le permet. Une réinstallation efface tout ce qu’elle contient.",
    },
    handWork: {
      label: "Service pour le travail manuel",
      help: "Pour un produit sans panneau, wsctl y ouvre un ticket quand un service doit être mis en place, suspendu, réactivé, supprimé ou modifié, sauf si l’équipe l’a fait elle-même. Aucun : personne n’est prévenu.",
    },
    accountNames: {
      label: "Formation des noms de compte",
      help: "Les panneaux qui ont leurs propres limites peuvent les raccourcir.",
    },
    panelPasswordLength: {
      label: "Longueur des nouveaux mots de passe",
      help: "Des comptes sur les panneaux. Ils comportent des minuscules, des majuscules et des chiffres.",
    },
    panelPasswordSigns: {
      label: "Signes dans les nouveaux mots de passe",
      help: "Comme ! ou %. Certains panneaux et logiciels des clients les gèrent mal.",
    },
    acceptPaidOrders: {
      label: "Accepter automatiquement les commandes payées",
      help: "Sinon, l’équipe accepte elle-même chaque commande. Les produits mis en service après l’acceptation attendent celle-ci.",
    },
    checkNewCustomers: {
      label: "Vérifier les commandes des nouveaux clients",
      help: "Les commandes des clients sans service en cours attendent que l’équipe les accepte, même payées. Rien n’est mis en place ni enregistré avant.",
    },
    afterOrder: {
      label: "Après la commande, afficher",
      help: "Ce que les clients voient d’abord. Ils ne sont dirigés vers le prestataire de paiement que s’ils en ont choisi un ; sinon, ils voient la facture.",
    },
    mailFirstInvoice: {
      label: "Envoyer la première facture par e-mail",
      help: "Indique si la facture d’une commande est aussi envoyée par e-mail. Sinon, elle se trouve sur sa page et dans la confirmation de commande.",
    },
    firstInvoiceDays: {
      label: "Délai de paiement d’une commande",
      help: "Nombre de jours après la commande au bout desquels sa facture est due.",
    },
    cancellation: {
      label: "Résiliation par les clients",
      help: "Les clients peuvent demander la fin d’un service, immédiatement ou à la fin de la période payée.",
    },
    panelLinks: {
      label: "Liens dans les panneaux des services",
      help: "cPanel les affiche dans chaque compte, dans cet ordre, et ils mènent à ces pages d’ici. Si les liens qui connectent les clients sont autorisés, ils connectent le titulaire du compte.",
    },

    taxes: { label: "Appliquer les taxes", help: "Elles sont calculées d’après les règles de taxation." },
    taxInclusive: {
      label: "Prix taxes comprises",
      help: "Les clients qui ne paient pas de taxes paient le prix sans la taxe de votre pays. Si l’option est désactivée, les taxes s’ajoutent aux prix.",
    },
    taxCompound: {
      label: "Appliquer la seconde taxe à la première",
      help: "La seconde taxe est calculée sur le montant qui comprend déjà la première.",
    },
    taxPerLine: {
      label: "Arrondir les taxes ligne par ligne",
      help: "Chaque taxe est arrondie pour chaque ligne, puis additionnée. Sinon, elle est arrondie une seule fois pour toute la facture.",
    },
    taxDomains: {
      label: "Taxer les domaines",
      help: "Les enregistrements, transferts et renouvellements de domaines sont taxés.",
    },
    taxLateFees: {
      label: "Taxer les frais de retard",
      help: "Cette obligation dépend du droit qui s’applique à votre entreprise.",
    },
    taxWrittenLines: {
      label: "Taxer les lignes saisies à la main",
      help: "Indique si une ligne que vous saisissez dans une facture ou un devis est d’abord soumise à la taxe. Vous pouvez le changer pour chaque ligne.",
    },

    registration: {
      label: "Qui peut créer un compte",
      help: "L’équipe peut toujours créer des comptes pour les clients.",
    },
    verifyEmail: {
      label: "Exiger une adresse e-mail confirmée",
      help: "Les clients ne peuvent commander qu’après avoir ouvert le lien envoyé à leur adresse.",
    },
    requiredFields: {
      label: "Ce que les clients doivent indiquer",
      help: "Le nom et l’adresse e-mail sont toujours nécessaires. La taxe dépend de l’adresse.",
    },
    lockedFields: {
      label: "Ce que les clients ne peuvent pas modifier eux-mêmes",
      help: "Ils peuvent encore remplir ce qui est vide. Ensuite, seule l’équipe peut le modifier.",
    },
    askForConsent: {
      label: "Poser la question des actualités et des offres à l’inscription",
      help: "Avec une case à cocher. Seule une case que la personne coche elle-même vaut consentement.",
    },
    consentText: {
      label: "Texte à côté de la case",
      help: "Dites ce que vous envoyez et à quelle fréquence. Sans texte, wsctl pose la question à sa façon. L’historique du client conserve les mots affichés.",
    },
    chooseMails: {
      label: "Les clients choisissent leurs e-mails",
      help: "Le propriétaire d’un compte décide de ce qui est envoyé sur les factures, les services et le reste. Les e-mails sur les domaines ont toujours un destinataire. Ceux sur les mots de passe et la connexion sont toujours envoyés.",
    },
    staffSecondStep: {
      label: "Exiger la connexion en deux étapes de l’équipe",
      help: "Les personnes qui ne l’ont pas encore configurée, vous y compris, ne peuvent rien faire d’autre avant. Les clés d’API restent valables.",
    },
    customerSecondStep: {
      label: "Exiger la connexion en deux étapes des clients",
      help: "Toute personne qui se connecte du côté des clients doit la configurer avant d’accéder à un compte.",
    },
    passwordLength: {
      label: "Longueur minimale d’un mot de passe",
      help: "De 12 à 64 caractères. Cela vaut pour les mots de passe choisis à partir de maintenant.",
    },
    passwordHistory: {
      label: "Anciens mots de passe refusés",
      help: "L’actuel compte toujours, ainsi que ceux qui le précèdent. wsctl n’en garde que les empreintes.",
    },
    askForLeaks: {
      label: "Interroger Have I Been Pwned sur les mots de passe divulgués",
      help: "Ce service en connaît bien plus que la liste fournie avec wsctl. Il ne reçoit que les cinq premiers caractères d’une empreinte, communs à de nombreux mots de passe, et jamais le mot de passe. S’il ne répond pas, wsctl s’en tient à sa propre liste.",
    },
    entryLinks: {
      label: "Liens qui connectent les clients",
      help: "Un de vos programmes, un portail par exemple, peut demander à l’API un lien qui connecte un client sans mot de passe. Les clients peuvent le refuser.",
    },
    phonePin: {
      label: "Code téléphonique",
      help: "Les clients voient dans leur compte un code qu’ils donnent au téléphone. L’équipe le saisit sur la page de la personne et apprend seulement s’il est exact.",
    },
    staffReset: {
      label: "L’équipe peut se faire envoyer un lien pour choisir un nouveau mot de passe",
      help: "Sans cela, lire une boîte aux lettres ne suffit pas pour entrer. Un collègue ou la ligne de commande peut toujours produire un lien.",
    },
    blockStaffAfter: {
      label: "Connexions échouées de l’équipe",
      help: "Ce nombre d’échecs depuis un même réseau, pendant la durée d’une pause, est de trop. Laissez vide pour ne pas faire de pause.",
    },
    blockStaffFor: {
      label: "Durée de la pause (minutes)",
      help: "Pendant ce temps, personne ne peut se connecter à l’espace de l’équipe depuis ce réseau.",
    },
    trustedNetworks: {
      label: "Réseaux jamais bloqués",
      help: "Un par ligne, par exemple celui de vos bureaux. Ils ont toujours accès, quoi que dise la liste des réseaux bloqués.",
    },

    projects: {
      label: "Projets",
      help: "L’équipe organise le travail pour les clients en projets, avec des tâches, du temps passé, des fichiers et des messages. Désactivés, personne n’en voit rien.",
    },
    projectRate: {
      label: "Taux horaire",
      help: "Le prix d’une heure de travail lorsque le temps est facturé, sauf si l’équipe saisit un autre taux. Il est converti pour les clients qui paient dans une autre devise.",
    },
    projectsShown: {
      label: "Montrer aux clients leurs projets",
      help: "Ils voient où en sont leurs projets et les parties que vous choisissez. Ils ne voient jamais les messages que l’équipe échange en interne.",
    },
    affiliates: {
      label: "Programme d’affiliation",
      help: "Les clients touchent une commission sur les commandes passées grâce à leur lien.",
    },
    commission: {
      label: "Commission",
      help: "Un pourcentage de chaque paiement ou un montant fixe dans la devise par défaut. S’applique aux clients qui adhèrent à partir de maintenant.",
    },
    commissionMaturesAfter: {
      label: "Délai d’attente",
      help: "Une commission ne peut être versée qu’ensuite, car des paiements sont parfois remboursés.",
    },
    minimumPayout: {
      label: "Versement minimal",
      help: "Solde, dans la devise par défaut, à partir duquel les clients peuvent se faire verser leurs commissions.",
    },

    closeTicketsAfter: {
      label: "Fermer les demandes sans réponse",
      help: "Lorsque le client ne répond pas à une demande dont le statut indique qu’elle l’attend. Il en est averti par e-mail.",
    },
    ticketNumbers: {
      label: "Numéros des demandes",
      help: "{{code}} est un code impossible à deviner et {{number}} augmente à chaque demande. Vous pouvez ajouter {{year}}, {{month}}, {{day}}, des majuscules, des chiffres et des traits d’union, par exemple AIDE-{{year}}-{{number}}. Les demandes existantes gardent leur numéro.",
    },
    keepPlaceInQueue: {
      label: "Garder sa place dans la file",
      help: "Les demandes en attente sont triées selon le premier message resté sans réponse. Écrire à nouveau ne fait pas reculer dans la file. Sinon, c’est le dernier message qui compte.",
    },
    latestMessageFirst: {
      label: "Message le plus récent en premier",
      help: "Les messages d’une demande s’affichent du plus récent au plus ancien, pour l’équipe comme pour les clients. Sinon, ils suivent l’ordre dans lequel ils ont été écrits.",
    },
    reopenByMail: {
      label: "Un e-mail rouvre une demande fermée",
      help: "Sinon, l’e-mail est refusé et son expéditeur est invité à en écrire un nouveau.",
    },
    copiesByMail: {
      label: "Copies aux personnes en Cc d’un e-mail",
      help: "Elles reçoivent dès lors toutes les réponses de la demande et peuvent y écrire. N’activez cette option que si votre serveur de messagerie vérifie l’expéditeur des messages.",
    },
    attachmentTypes: {
      label: "Types de fichiers autorisés",
      help: "Extensions des fichiers qui peuvent être joints aux tickets, par exemple .pdf.",
    },
    attachmentMegabytes: {
      label: "Taille maximale des fichiers",
      help: "S’applique à chaque fichier joint à une demande.",
    },

    networkReaders: {
      label: "Qui voit l’état du réseau",
      help: "Dans tous les cas, les clients apprennent dans leur compte ce qui touche un serveur où se trouve l’un de leurs services.",
    },
    shareOn: {
      label: "Partager les actualités sur",
      help: "Sous chaque actualité se trouve un lien vers ces réseaux. Ils n’apprennent rien des lecteurs tant que personne ne le suit.",
    },
    downloadMegabytes: {
      label: "Taille maximale des fichiers à télécharger",
      help: "Pour les fichiers que l’équipe met à la disposition des clients. Le serveur web placé devant wsctl doit laisser passer des requêtes de cette taille.",
    },
    sendMails: {
      label: "Envoyer les e-mails",
      help: "Sinon, wsctl les note seulement dans le journal, par exemple pendant que vous transférez vos clients ici.",
    },
    copyOfAll: {
      label: "Copie de tous les e-mails",
      help: "Chaque e-mail est aussi envoyé à cette adresse, sans que les destinataires le voient. Les mots de passe et les liens qui donnent accès à un compte n’y figurent pas.",
    },
    staffSender: {
      label: "Expéditeur des e-mails à l’équipe",
      help: "Sinon, ils portent le nom de votre entreprise.",
    },
    mailHeader: {
      label: "En haut de chaque e-mail",
      help: "Figure au-dessus du texte de chaque e-mail aux clients. Les adresses de pages deviennent des liens.",
    },
    mailSignature: {
      label: "Signature",
      help: "Remplace {{signature}} dans tous les e-mails. Sans texte, c’est une courte formule de politesse avec le nom de votre entreprise.",
    },
    mailFooter: {
      label: "En bas de chaque e-mail",
      help: "Figure en bas de chaque e-mail aux clients, après le nom et l’adresse de votre entreprise, par exemple les mentions obligatoires des courriers commerciaux.",
    },
    dailyHour: {
      label: "Heure des tâches quotidiennes",
      help: "Les renouvellements, rappels, suspensions et autres tâches sont exécutés une fois par jour à partir de cette heure, dans votre fuseau horaire.",
    },
    ratesDaily: {
      label: "Reprendre chaque jour les taux de change de la Banque centrale européenne",
      help: "Avec les tâches quotidiennes. Elle publie environ 30 devises les jours ouvrés. Les autres gardent le taux que vous saisissez.",
    },
    pricesFollowRates: {
      label: "Faire suivre les taux de change aux prix",
      help: "À chaque reprise des taux, les prix dans les autres devises sont recalculés à partir de ceux de votre devise par défaut : produits, compléments, options et domaines. Un prix qui n’existe que dans une autre devise reste tel quel.",
    },
    domainNoticesBefore: {
      label: "Avis avant l’expiration",
      help: "Combien de jours avant l’expiration d’un domaine le client et le titulaire sont prévenus, par exemple 30 et 7. Pour les domaines génériques, l’ICANN exige un avis environ un mois et un autre environ une semaine avant.",
    },
    domainNoticesAfter: {
      label: "Avis après l’expiration",
      help: "Combien de jours après l’expiration d’un domaine ils sont prévenus, par exemple 3. Pour les domaines génériques, l’ICANN exige un avis dans les 5 jours.",
    },
    domainsDueBefore: {
      label: "Échéance des renouvellements",
      help: "Avec 0, le renouvellement est dû le jour où le domaine expire. Quelques jours d’avance laissent une marge, car un domaine renouvelé trop tard peut coûter plus cher ou être perdu.",
    },
    syncDomainsEvery: {
      label: "Vérifier les domaines toutes les",
      help: "Chaque domaine est comparé avec ce que son bureau d’enregistrement en sait.",
    },
    syncComingEvery: {
      label: "Vérifier les domaines attendus toutes les",
      help: "Même chose pour les enregistrements et les transferts qui prennent du temps. Les clients sont prévenus dès qu’un domaine est arrivé.",
    },
    followRegistrars: {
      label: "Reprendre les données des bureaux d’enregistrement",
      help: "Si un bureau d’enregistrement connaît une autre date d’expiration, un autre état ou d’autres serveurs de noms, la fiche est mise à jour. Sinon, les écarts figurent dans une liste et l’équipe décide de chacun.",
    },
    internationalNames: {
      label: "Vendre des noms dans d’autres écritures",
      help: "Par exemple bücher.example ou 例え.example. Seulement là où le bureau d’enregistrement de l’extension de domaine les enregistre ; les clients indiquent la langue du nom, que certains registres demandent.",
    },
    nameservers: {
      label: "Serveurs de noms par défaut",
      help: "Pour les nouveaux domaines si le client n’en indique pas. Si ce champ est vide, le bureau d’enregistrement utilise les siens.",
    },
    domainContact: {
      label: "Contact pour tous les domaines",
      help: "La personne qui s’occupe, auprès des registres, de l’administration, de la technique et de la facturation de tous les domaines. Si personne n’est indiqué, c’est le titulaire de chaque domaine.",
    },
    lateRenewals: {
      label: "Les domaines expirés peuvent encore être renouvelés",
      help: "Aussi longtemps que leur extension le prévoit, avec les frais qui y sont indiqués. Sinon, un domaine est perdu ici dès le lendemain de son expiration.",
    },
    customersRelease: {
      label: "Les clients remettent eux-mêmes leurs domaines",
      help: "Les domaines du Royaume-Uni sont remis au tag d’un autre bureau d’enregistrement. Sinon, seule l’équipe peut le faire.",
    },
    customersRemove: {
      label: "Les clients suppriment eux-mêmes leurs domaines",
      help: "Le registre supprime le domaine avant son expiration, si le bureau d’enregistrement le permet. Sinon, seule l’équipe peut le demander.",
    },
    premiumDomains: {
      label: "Vendre des noms premium",
      help: "Les registres demandent davantage pour certains noms. Les clients voient alors ce que demande votre bureau d’enregistrement, avec votre marge, et peuvent les commander et les renouveler année par année. Sinon, ils sont invités à vous écrire.",
    },
    spotlight: {
      label: "Extensions mises en avant",
      help: "Une par ligne, huit au plus. Elles apparaissent en tête des résultats pour tout nom recherché, avec leurs prix.",
    },
    suggestions: {
      label: "Nombre de suggestions",
      help: "Combien d’autres noms disponibles sont proposés lors d’une recherche. 0 pour aucun.",
    },
    suggestedExtensions: {
      label: "Extensions des suggestions",
      help: "Une par ligne. Si ce champ est vide, les quatre premières en vente dont wsctl peut vérifier la disponibilité.",
    },
    keepModuleLogs: {
      label: "Conserver le journal des modules",
      help: "Les appels aux panneaux, aux bureaux d’enregistrement et aux prestataires de paiement, les tâches en échec, les erreurs de wsctl, les notifications envoyées et les jours des tâches quotidiennes.",
    },
    deleteActivitiesAfter: {
      label: "Supprimer les entrées du journal d’activité après",
      help: "30 jours au minimum. Ce que les clients et l’équipe ont fait avant ne peut plus être consulté.",
    },
    deleteMailsAfter: {
      label: "Supprimer les e-mails envoyés après",
      help: "30 jours au minimum. Ils disparaissent du journal et de l’espace du client.",
    },
    deleteAttachmentsAfter: {
      label: "Supprimer les pièces jointes après",
      help: "30 jours au minimum, à partir du dernier message d’une demande fermée. Les messages restent.",
    },
    deleteTicketsAfter: {
      label: "Supprimer les demandes fermées après",
      help: "30 jours au minimum, à partir du dernier message. Les messages, les notes et les pièces jointes sont supprimés avec elles.",
    },
    eraseAccountsAfter: {
      label: "Effacer les comptes inactifs et fermés",
      help: "À partir de la dernière facture payée ou du dernier paiement. Un compte qui n’a jamais payé est effacé tout de suite. Les factures, les avoirs et les paiements restent, comme la loi l’exige.",
    },
    eraseLoneUsers: {
      label: "Effacer aussi les personnes qui n’ont pas d’autre compte",
      help: "Les personnes qui ne se connectent qu’à ce compte sont effacées avec lui.",
    },
    keepIncomingMails: {
      label: "Conserver les e-mails reçus",
      help: "Ce que l’on écrit aux services d’assistance. Ce qui est dans une demande y reste.",
    },
    askForReleases: {
      label: "Interroger GitHub sur les nouvelles versions",
      help: "Au démarrage de wsctl, puis une fois par jour. GitHub apprend d’où vient la question, et rien d’autre. Sans cela, l’aperçu n’indique pas qu’une version plus récente est sortie.",
    },
    watchServers: {
      label: "Vérifier les serveurs chaque minute",
      help: "S’ils répondent et ce qu’indique leur adresse d’état, selon ce qui est configuré pour chacun sous « Serveurs ». Sans cela, aucun serveur n’est interrogé.",
    },
    lookAtHostedDomains: {
      label: "Vérifier les domaines hébergés chaque jour",
      help: "Où mènent leurs noms et quel certificat leurs sites web présentent. Sans cela, rien n’est demandé, et ce qui a été vu auparavant reste affiché.",
    },
    bookAccounts: {
      label: "Comptes de la comptabilité",
      help: "Où le journal et DATEV inscrivent chaque sorte d’argent. Tous ont le même nombre de chiffres, comme dans votre plan comptable.",
    },
    datev: {
      label: "DATEV",
      help: "Les numéros sous lesquels votre conseiller fiscal vous connaît, et le mois où commence votre exercice.",
    },
    invoiceFormat: {
      label: "Ce que reçoivent les clients",
      help: "Sauf si un compte choisit lui-même. Chaque format est accompagné du PDF.",
    },
    companyRegistration: {
      label: "Numéro au registre du commerce",
      help: "Les factures électroniques l’exigent si votre entreprise n’a pas de numéro de TVA.",
    },
    invoiceContact: {
      label: "Contact pour les factures",
      help: "Une personne ou un service que les acheteurs peuvent joindre. XRechnung l’exige.",
    },
    invoicePhone: {
      label: "Téléphone pour les factures",
      help: "XRechnung l’exige, avec l’adresse e-mail de votre entreprise. Sans + ni indicatif du pays, le numéro est lu tel qu’on le compose dans le pays de votre entreprise.",
    },
    bankAccount: {
      label: "Compte bancaire",
      help: "L’IBAN ou le numéro de compte sur lequel les clients virent l’argent.",
    },
    bankCode: {
      label: "BIC",
      help: "Le code de votre banque, si les virements l’exigent.",
    },
    untaxedCategory: {
      label: "Lignes sans taxe",
      help: "Comment les factures électroniques désignent les lignes que vos règles de taxation ne taxent pas.",
    },
    untaxedReason: {
      label: "Pourquoi elles ne sont pas taxées",
      help: "Figure sur les factures électroniques à côté de ces lignes, par exemple la loi qui les exonère.",
    },
    peppolId: {
      label: "Identifiant Peppol",
      help: "Où votre entreprise reçoit des documents par Peppol, et d’où ils sont envoyés.",
    },
  },
  lookFile: {
    logo: {
      label: "Logo",
      help: "En haut de chaque page, à la place du nom. SVG, PNG ou JPEG.",
    },
    darkLogo: {
      label: "Logo sur les pages sombres",
      help: "Sans lui, l’autre y figure aussi.",
    },
    paperLogo: {
      label: "Logo dans les e-mails et les documents",
      help: "PNG ou JPEG, car les messageries n’affichent pas les SVG. Sans lui, le logo des pages est utilisé s’il est dans l’un de ces formats.",
    },
    icon: {
      label: "Icône",
      help: "Dans l’onglet du navigateur, et pour les personnes qui installent les pages comme application. Un SVG carré, ou un PNG d’au moins 192 pixels. Sans lui, c’est la première lettre de votre entreprise.",
    },
    typeface: {
      label: "Police de caractères",
      help: "Un fichier WOFF2 pour toutes les pages, de préférence avec toutes les graisses. Les lettres qui y manquent viennent d’une autre police.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Virement bancaire",
  setting: {
    accessToken: "Jeton d’accès",
    account: "Compte",
    apiKey: "Clé API",
    apiLoginId: "Identifiant de connexion API",
    apiUser: "Utilisateur de l’API",
    bridge: "Pont réseau",
    clientId: "Identifiant client",
    clientSecret: "Secret client",
    clientIp: "Adresse IP de ce serveur",
    clone: "Machine virtuelle à cloner",
    cloudInit: "Utiliser cloud-init",
    allocations: "Ports supplémentaires",
    backups: "Sauvegardes",
    cpuPercent: "Processeur (%)",
    databases: "Bases de données",
    diskMegabytes: "Disque (Mo)",
    dockerImage: "Image Docker",
    eggId: "Identifiant de l’egg",
    environment: "Variables",
    io: "Poids d’E/S bloc",
    startup: "Commande de démarrage",
    swapMegabytes: "Swap (Mo)",
    cores: "Cœurs de processeur",
    currency: "Devise",
    customerId: "Numéro de client",
    dedicatedIp: "Adresse IP dédiée",
    diskGigabytes: "Disque (Go)",
    guest: "Type d’invité",
    instructions: "Instructions de paiement",
    ip: "Adresse IP",
    image: "Image",
    ips: "Adresses IPv4",
    keepDns: "Conserver la zone DNS",
    keepMethods: "Enregistrer les moyens de paiement pour les renouvellements",
    location: "Emplacement",
    locationId: "Identifiant de l’emplacement",
    memoryMegabytes: "Mémoire (Mo)",
    node: "Nœud",
    nodeGroup: "Identifiant du groupe de nœuds",
    osId: "Identifiant du système d’exploitation",
    osTemplate: "Modèle de système d’exploitation",
    package: "Forfait",
    plan: "Plan de service",
    planId: "Identifiant du plan",
    planName: "Nom du plan",
    projectId: "Identifiant du projet",
    publishableKey: "Clé publiable",
    serverType: "Type de serveur",
    reseller: "Compte revendeur",
    resellerAccounts: "Comptes du revendeur",
    resellerDiskGigabytes: "Espace disque du revendeur en Go",
    resellerTrafficGigabytes: "Trafic du revendeur en Go",
    oversell: "Survente",
    resellerId: "Numéro de revendeur",
    sandbox: "Environnement de test",
    secret: "Secret",
    secretKey: "Clé secrète",
    serverId: "Identifiant du serveur",
    start: "Démarrer après la création",
    storage: "Stockage",
    template: "Modèle de conteneur",
    virtualization: "Virtualisation",
    transactionKey: "Clé de transaction",
    webhookId: "Identifiant du webhook",
    webhookSecret: "Clé de signature du webhook",
  },
  help: {
    "authorizenet.apiLoginId":
      "Dans la Merchant Interface, sous Account › Settings › API Credentials and Keys, avec une nouvelle clé de transaction.",
    "authorizenet.currency":
      "La seule devise de votre compte chez Authorize.net. Les factures dans une autre devise ne peuvent être payées ainsi que si ce moyen les convertit.",
    "authorizenet.keepMethods":
      "Les cartes et comptes bancaires enregistrés sont conservés dans des profils clients chez Authorize.net, et les renouvellements sont alors prélevés automatiquement.",
    "authorizenet.sandbox": "Utilise apitest.authorize.net, qui demande un compte distinct.",
    "banktransfer.instructions":
      "Banque, titulaire, IBAN ou numéro de compte, et tout ce qui est nécessaire pour effectuer le virement.",
    "cpanel.dedicatedIp": "Chaque compte reçoit une adresse IP libre du serveur.",
    "cpanel.keepDns":
      "À la suppression du compte, son domaine reste dans le DNS du serveur, par exemple pour des e-mails hébergés ailleurs.",
    "cpanel.oversell":
      "Le revendeur peut attribuer à ses clients plus d’espace disque et de trafic qu’il n’en dispose. Uniquement avec des limites pour les deux.",
    "cpanel.package":
      "Nom du forfait dans WHM, avec le préfixe du revendeur s’il y en a un, par exemple reseller_basic.",
    "cpanel.reseller": "Les clients peuvent créer et gérer leurs propres comptes.",
    "einvoicebe.apiKey":
      "Dans e-invoice.be, sous API settings de l’entreprise. Avec la clé d’une entreprise sandbox, chaque document part par e-mail vers l’entreprise au lieu de passer par Peppol.",
    "directadmin.ip": "Laissez ce champ vide pour utiliser l’adresse IP du serveur.",
    "directadmin.reseller":
      "Les clients peuvent créer et gérer leurs propres comptes. Le forfait est alors un forfait revendeur, et l’adresse IP reste vide.",
    "enhance.plan":
      "Nom d’un plan d’hébergement de votre organisation dans Enhance. Il contient toutes les limites de l’abonnement.",
    "gocardless.accessToken": "Un jeton d’accès de GoCardless avec accès en lecture et en écriture.",
    "gocardless.sandbox": "Utilise api-sandbox.gocardless.com, qui demande un compte distinct.",
    "gocardless.webhookSecret":
      "Créez chez GoCardless un endpoint de webhook avec l’adresse ci-dessus. Copiez ensuite son secret.",
    "hestiacp.ip": "Laissez ce champ vide pour que HestiaCP choisisse l’adresse.",
    "hestiacp.package": "Nom d’un forfait dans HestiaCP. Il contient toutes les limites du compte.",
    "hetzner.image": "L’image à partir de laquelle les machines sont créées et réinstallées, par exemple ubuntu-24.04.",
    "hetzner.location": "L’endroit où les machines sont créées, par exemple nbg1.",
    "hetzner.serverType": "Par exemple cpx22. Une machine en reçoit ses cœurs, sa mémoire et son disque.",
    "hmrc.clientId":
      "Dans le Developer Hub de HMRC, dans votre application, avec le secret. Elle a besoin de l’API « Check a UK VAT number », version 2.",
    "hmrc.sandbox": "Utilise test-api.service.hmrc.gov.uk, qui ne connaît que des numéros fictifs.",
    "interworx.ip": "Laissez ce champ vide pour utiliser l’adresse IP du serveur.",
    "interworx.package": "Nom d’un forfait SiteWorx dans NodeWorx. Ses limites sont copiées dans le compte.",
    "mollie.apiKey":
      "Dans le tableau de bord de Mollie, sous Developers › API keys. Une clé de test, qui commence par test_, ne fait que des paiements d’essai.",
    "mollie.keepMethods":
      "Le premier paiement d’un client laisse un mandat chez Mollie, sur lequel les renouvellements sont ensuite prélevés automatiquement. Mollie ne propose alors que les façons de payer qu’il peut débiter à nouveau, et vérifie une carte ajoutée sans paiement par un paiement de zéro.",
    "namecheap.account":
      "Le compte dans lequel les domaines sont enregistrés. Laissez ce champ vide s’il s’agit de celui de l’utilisateur de l’API.",
    "namecheap.apiKey": "Dans votre compte Namecheap, sous Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Adresse IPv4 publique de ce serveur. Ajoutez-la aussi à la liste des adresses autorisées sous API Access.",
    "namecheap.sandbox": "Utilise sandbox.namecheap.com, qui nécessite un compte distinct.",
    "namesilo.apiKey": "Dans votre compte NameSilo, sous API Manager. Limitez la clé à l’adresse IP de ce serveur.",
    "namesilo.sandbox": "Utilise ote.namesilo.com, qui nécessite une clé API distincte.",
    "paypal.keepMethods":
      "Les comptes PayPal que les clients autorisent sont conservés chez PayPal, et leurs renouvellements sont alors débités automatiquement. PayPal doit permettre à l’application d’enregistrer des moyens de paiement.",
    "paypal.clientId": "Dans le PayPal Developer Dashboard, sous Apps & Credentials, avec le secret.",
    "paypal.webhookId":
      "Créez un webhook dans la même application avec l’adresse et les événements ci-dessus. Copiez ensuite son identifiant.",
    "plesk.ip": "Laissez ce champ vide pour utiliser l’adresse IP du serveur.",
    "plesk.reseller":
      "Les clients peuvent créer et gérer leurs propres clients. Le plan de service est alors un plan revendeur, et l’adresse IP reste vide.",
    "proxmox.clone": "Le numéro du modèle à partir duquel les machines sont clonées.",
    "proxmox.cloudInit":
      "Uniquement si le modèle possède un lecteur cloud-init. Il définit l’utilisateur et le mot de passe.",
    "proxmox.template": "Le volume du modèle, par exemple local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "pterodactyl.cpuPercent": "100 par cœur. 0 lève la limite.",
    "pterodactyl.diskMegabytes": "0 lève la limite.",
    "pterodactyl.environment":
      'Les variables de l’egg sous forme d’objet JSON, par exemple {"SERVER_JARFILE": "server.jar"}.',
    "pterodactyl.io": "Entre 10 et 1000.",
    "pterodactyl.locationId": "Pterodactyl y choisit un nœud, et des ports libres sur celui-ci.",
    "pterodactyl.swapMegabytes": "-1 lève la limite, 0 désactive le swap.",
    "resellerclub.apiKey":
      "Dans le panneau de ResellerClub, sous Settings > API. Autorisez-y aussi l’adresse IP de ce serveur.",
    "resellerclub.customerId": "Le client chez ResellerClub au nom duquel tous les domaines sont enregistrés.",
    "resellerclub.resellerId": "Figure dans votre profil, dans le panneau de ResellerClub.",
    "resellerclub.sandbox": "Utilise test.httpapi.com, qui nécessite un compte de démonstration.",
    "solusvm1.node": "Le nom du nœud sur lequel les machines sont créées. Laissez-le vide pour un groupe de nœuds.",
    "solusvm1.nodeGroup": "Si aucun nœud n’est indiqué, SolusVM en choisit un dans ce groupe.",
    "solusvm1.osTemplate":
      "Le nom de fichier du modèle sans son extension, par exemple centos-7-x86_64. Les machines sont créées et réinstallées à partir de celui-ci.",
    "solusvm1.planName": "Le nom du plan dans SolusVM. Une machine en reçoit ses ressources.",
    "solusvm2.osId": "L’image de système d’exploitation à partir de laquelle les machines sont créées et réinstallées.",
    "solusvm2.projectId": "Un projet de l’utilisateur dont wsctl utilise le jeton. Toutes les machines y sont créées.",
    "stripe.keepMethods":
      "Les cartes et les comptes bancaires avec lesquels les clients paient sont enregistrés chez Stripe ; leurs renouvellements sont alors débités automatiquement.",
    "stripe.publishableKey":
      "À côté de la clé secrète, elle commence par pk_. Avec elle, les clients paient dans un formulaire de Stripe sur vos pages, avec tout ce que Stripe propose pour le montant et leur pays. Sans elle, ils paient sur une page de Stripe.",
    "stripe.secretKey": "Dans le tableau de bord Stripe, sous Developers > API keys. Elle commence par sk_ ou rk_.",
    "stripe.webhookSecret":
      "Créez un point de terminaison de webhook dans le tableau de bord Stripe avec l’adresse et les événements ci-dessus. Copiez ensuite sa clé de signature, qui commence par whsec_.",
    "virtualizor.cores": "Laissez ce champ vide pour reprendre la valeur du plan.",
    "virtualizor.memoryMegabytes": "Laissez ce champ vide pour reprendre la valeur du plan.",
    "virtualizor.osId": "Le modèle de système d’exploitation à partir duquel les machines sont créées et réinstallées.",
    "virtualizor.planId": "Le plan dans Virtualizor. Une machine en reçoit tout ce que le produit ne définit pas.",
    "virtualizor.serverId": "Le serveur sur lequel les machines sont créées. Le serveur maître porte le numéro 0.",
    "virtualmin.plan":
      "Nom d’un plan de compte (Account Plan) dans Virtualmin. Un nouveau serveur en reçoit les fonctionnalités et les limites ; une modification, les limites seulement.",
  },
  guest: {
    lxc: "Conteneur (LXC)",
    qemu: "Machine virtuelle (QEMU)",
    openvz: "OpenVZ",
    xen: "Xen",
    "xen hvm": "Xen HVM",
    kvm: "KVM",
  },
  limit: {
    disk: "Espace disque (Go)",
    traffic: "Trafic par mois (Go)",
    domains: "Domaines",
    subdomains: "Sous-domaines",
    parkedDomains: "Domaines parqués",
    mailboxes: "Boîtes aux lettres",
    forwarders: "Redirections d’e-mail",
    mailingLists: "Listes de diffusion",
    autoresponders: "Répondeurs automatiques",
    databases: "Bases de données",
    ftpAccounts: "Comptes FTP",
    anonymousFtp: "FTP anonyme (1 ou 0)",
    cgi: "Scripts CGI (1 ou 0)",
    php: "PHP (1 ou 0)",
    shell: "Accès shell (1 ou 0)",
    cron: "Tâches cron (1 ou 0)",
    ssl: "SSL (1 ou 0)",
    spamFilter: "Filtre antispam (1 ou 0)",
    dnsControl: "Enregistrements DNS (1 ou 0)",
    systemInfo: "Informations système (1 ou 0)",
  },
  addons: "Formule complémentaire",
};
