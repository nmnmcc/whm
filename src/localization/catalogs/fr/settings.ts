import type { Messages } from "../../Messages.ts";

export const settings: Messages["settings"] = {
  section: {
    company: "Entreprise",
    invoices: "Factures",
    services: "Commandes et services",
    taxes: "Taxes",
    accounts: "Comptes",
    security: "Connexion et sécurité",
    affiliates: "Affiliation",
    support: "Assistance",
    mails: "E-mails",
    automation: "Automatisation",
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
      help: "Figure ligne par ligne sur les factures et à la fin de chaque e-mail.",
    },
    companyTaxId: {
      label: "Numéro fiscal",
      help: "Figure sur les factures. Laissez ce champ vide si vous n’en avez pas.",
    },
    companyCountry: { label: "Pays ou région", help: "Les adresses qui s’y trouvent sont écrites sans son nom." },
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

    invoicePrefix: {
      label: "Préfixe des numéros de facture",
      help: "Il est suivi d’un numéro qui augmente sans interruption.",
    },
    invoiceDaysBefore: {
      label: "Facturation à l’avance (jours)",
      help: "Nombre de jours avant l’échéance où un renouvellement est facturé.",
    },
    remindDaysBefore: {
      label: "Rappel de paiement (jours)",
      help: "Nombre de jours avant l’échéance où un rappel est envoyé pour une facture impayée. Laissez ce champ vide pour n’en envoyer aucun.",
    },
    overdueNoticeDays: {
      label: "Relances (jours)",
      help: "Nombres de jours après l’échéance où une relance est envoyée, par exemple 1, 3 et 7. Les moyens de paiement enregistrés sont de nouveau débités ces jours-là.",
    },
    applyCredit: {
      label: "Payer avec le crédit",
      help: "Les nouvelles factures sont réglées avec le crédit du client, dans la limite disponible.",
    },
    chargeDaysBefore: {
      label: "Prélèvement à l’avance (jours)",
      help: "Nombre de jours avant l’échéance où le moyen de paiement enregistré est débité. Avec 0, il l’est le jour de l’échéance.",
    },
    lateFee: {
      label: "Frais de retard",
      help: "Ajoutés une seule fois à une facture en retard : un pourcentage du total ou un montant fixe dans la devise par défaut.",
    },

    suspendAfter: {
      label: "Suspension des services (jours)",
      help: "Nombre de jours après l’échéance où un service impayé est suspendu. Laissez ce champ vide pour ne rien suspendre automatiquement.",
    },
    unsuspendWhenPaid: {
      label: "Réactiver après paiement",
      help: "Un service suspendu pour retard de paiement est réactivé dès qu’il est payé.",
    },
    terminateAfter: {
      label: "Suppression des services (jours)",
      help: "Nombre de jours après l’échéance où un service suspendu est supprimé avec toutes ses données. Ce délai doit dépasser celui de la suspension. Laissez ce champ vide pour ne rien supprimer automatiquement.",
    },
    cancelOrdersAfter: {
      label: "Annuler les commandes impayées (jours)",
      help: "Nombre de jours après l’échéance de sa facture où une commande impayée est annulée. Laissez ce champ vide pour conserver les commandes impayées.",
    },
    restAfter: {
      label: "Marquer les clients comme inactifs (jours)",
      help: "Nombre de jours après la dernière connexion au bout desquels un client sans service en cours ni facture ouverte est considéré comme inactif. Une commande le rend de nouveau actif. Laissez vide pour que seule l’équipe en décide.",
    },
    creditDowngrades: {
      label: "Crédit en cas de forfait moins cher",
      help: "Les clients qui passent à un forfait moins cher reçoivent sous forme de crédit la différence pour la période déjà payée.",
    },
    acceptPaidOrders: {
      label: "Accepter automatiquement les commandes payées",
      help: "Sinon, l’équipe accepte elle-même chaque commande. Les produits mis en service après l’acceptation attendent celle-ci.",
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
    consentBox: {
      label: "Question sur les actualités et les offres à l’inscription",
      help: "Dans l’Union européenne notamment, une case cochée d’avance ne vaut pas consentement.",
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
      label: "Anciens mots de passe interdits de réemploi",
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
      label: "Échecs de connexion de l’équipe avant une pause",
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

    affiliates: {
      label: "Programme d’affiliation",
      help: "Les clients touchent une commission sur les commandes passées grâce à leur lien.",
    },
    commission: {
      label: "Commission",
      help: "Un pourcentage de chaque paiement ou un montant fixe dans la devise par défaut. S’applique aux clients qui adhèrent à partir de maintenant.",
    },
    commissionMaturesAfter: {
      label: "Délai d’attente (jours)",
      help: "Nombre de jours avant qu’une commission puisse être versée. Des paiements sont parfois remboursés pendant ce délai.",
    },
    minimumPayout: {
      label: "Versement minimal",
      help: "Solde, dans la devise par défaut, à partir duquel les clients peuvent se faire verser leurs commissions.",
    },

    closeTicketsAfter: {
      label: "Fermer les tickets traités (heures)",
      help: "Nombre d’heures après votre réponse où un ticket est fermé si le client ne réagit pas. Laissez ce champ vide pour garder les tickets ouverts.",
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
      label: "Taille maximale des fichiers (Mo)",
      help: "S’applique à chaque fichier joint à un ticket.",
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
    syncDomainsEvery: {
      label: "Vérifier les domaines (heures)",
      help: "Nombre d’heures avant qu’un domaine soit de nouveau comparé aux données de son bureau d’enregistrement.",
    },
    nameservers: {
      label: "Serveurs de noms par défaut",
      help: "Pour les nouveaux domaines si le client n’en indique pas. Si ce champ est vide, le bureau d’enregistrement utilise les siens.",
    },
    keepModuleLogs: {
      label: "Conserver le journal des modules (jours)",
      help: "Durée de conservation des appels aux panneaux, aux bureaux d’enregistrement et aux prestataires de paiement.",
    },
    keepIncomingMails: {
      label: "Conserver les e-mails reçus (jours)",
      help: "Durée de conservation dans le journal des e-mails adressés aux services d’assistance. Ce qui figure dans une demande y reste.",
    },
  },
};

export const modules: Messages["modules"] = {
  bankTransfer: "Virement bancaire",
  setting: {
    account: "Compte",
    apiKey: "Clé API",
    apiUser: "Utilisateur de l’API",
    bridge: "Pont réseau",
    clientId: "Identifiant client",
    clientSecret: "Secret client",
    clientIp: "Adresse IP de ce serveur",
    clone: "Machine virtuelle à cloner",
    cloudInit: "Utiliser cloud-init",
    cores: "Cœurs de processeur",
    customerId: "Numéro de client",
    dedicatedIp: "Adresse IP dédiée",
    diskGigabytes: "Disque (Go)",
    guest: "Type d’invité",
    instructions: "Instructions de paiement",
    ip: "Adresse IP",
    memoryMegabytes: "Mémoire (Mo)",
    node: "Nœud",
    package: "Forfait",
    plan: "Plan de service",
    reseller: "Compte revendeur",
    resellerId: "Numéro de revendeur",
    sandbox: "Environnement de test",
    saveCards: "Enregistrer les cartes pour les renouvellements",
    secret: "Secret",
    secretKey: "Clé secrète",
    start: "Démarrer après la création",
    storage: "Stockage",
    template: "Modèle de conteneur",
    webhookId: "Identifiant du webhook",
    webhookSecret: "Clé de signature du webhook",
  },
  help: {
    "banktransfer.instructions":
      "Banque, titulaire, IBAN ou numéro de compte, et tout ce qui est nécessaire pour effectuer le virement.",
    "cpanel.dedicatedIp": "Chaque compte reçoit une adresse IP libre du serveur.",
    "cpanel.package":
      "Nom du forfait dans WHM, avec le préfixe du revendeur s’il y en a un, par exemple reseller_basic.",
    "cpanel.reseller": "Les clients peuvent créer et gérer leurs propres comptes.",
    "directadmin.ip": "Laissez ce champ vide pour utiliser l’adresse IP du serveur.",
    "hmrc.clientId":
      "Dans le Developer Hub de HMRC, dans votre application, avec le secret. Elle a besoin de l’API « Check a UK VAT number », version 2.",
    "hmrc.sandbox": "Utilise test-api.service.hmrc.gov.uk, qui ne connaît que des numéros fictifs.",
    "namecheap.account":
      "Le compte dans lequel les domaines sont enregistrés. Laissez ce champ vide s’il s’agit de celui de l’utilisateur de l’API.",
    "namecheap.apiKey": "Dans votre compte Namecheap, sous Profile > Tools > API Access.",
    "namecheap.clientIp":
      "Adresse IPv4 publique de ce serveur. Ajoutez-la aussi à la liste des adresses autorisées sous API Access.",
    "namecheap.sandbox": "Utilise sandbox.namecheap.com, qui nécessite un compte distinct.",
    "namesilo.apiKey": "Dans votre compte NameSilo, sous API Manager. Limitez la clé à l’adresse IP de ce serveur.",
    "namesilo.sandbox": "Utilise ote.namesilo.com, qui nécessite une clé API distincte.",
    "paypal.clientId": "Dans le PayPal Developer Dashboard, sous Apps & Credentials, avec le secret.",
    "paypal.webhookId":
      "Créez un webhook dans la même application avec l’adresse et les événements ci-dessus. Copiez ensuite son identifiant.",
    "plesk.ip": "Laissez ce champ vide pour utiliser l’adresse IP du serveur.",
    "proxmox.clone": "Le numéro du modèle à partir duquel les machines sont clonées.",
    "proxmox.cloudInit":
      "Uniquement si le modèle possède un lecteur cloud-init. Il définit l’utilisateur et le mot de passe.",
    "proxmox.template": "Le volume du modèle, par exemple local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst.",
    "resellerclub.apiKey":
      "Dans le panneau de ResellerClub, sous Settings > API. Autorisez-y aussi l’adresse IP de ce serveur.",
    "resellerclub.customerId": "Le client chez ResellerClub au nom duquel tous les domaines sont enregistrés.",
    "resellerclub.resellerId": "Figure dans votre profil, dans le panneau de ResellerClub.",
    "resellerclub.sandbox": "Utilise test.httpapi.com, qui nécessite un compte de démonstration.",
    "stripe.saveCards":
      "Les clients peuvent enregistrer leur carte lors du paiement ; les renouvellements sont alors débités automatiquement.",
    "stripe.secretKey": "Dans le tableau de bord Stripe, sous Developers > API keys. Elle commence par sk_ ou rk_.",
    "stripe.webhookSecret":
      "Créez un point de terminaison de webhook dans le tableau de bord Stripe avec l’adresse et les événements ci-dessus. Copiez ensuite sa clé de signature, qui commence par whsec_.",
  },
  guest: { lxc: "Conteneur (LXC)", qemu: "Machine virtuelle (QEMU)" },
};
