import type { RecordKind } from "#domain/Activity";

import type { Messages } from "../../Messages.ts";
import { type Count, pluralOf } from "../../Plural.ts";
import { vocabulary } from "./vocabulary.ts";

const plural = pluralOf("fr");
const years = (n: Count) => plural(n, { one: `${n.text} an`, many: `${n.text} d’années`, other: `${n.text} ans` });

export const invoice: Messages["invoice"] = {
  payment: (number, company) => `Facture ${number} – ${company}`,
  named: (name, domain) => `${name} – ${domain}`,
  during: (what, period) => `${what} (${period})`,
  option: (name, choice) => `${name} : ${choice}`,
  setupFee: (name) => `${name} – frais d’installation`,
  promotion: (code, name) => `Promotion ${code} – ${name}`,
  registration: (domain, n) => `Enregistrement de ${domain} pour ${years(n)}`,
  transfer: (domain, n) => `Transfert de ${domain}, prolongé de ${years(n)}`,
  renewal: (domain, n) => `Renouvellement de ${domain} pour ${years(n)}`,
  change: (from, to) => `Passage de ${from} à ${to}`,
  changedOptions: (name) => `Changement des options de ${name}`,
  quote: (number, subject) => `Devis ${number} : ${subject}`,
  times: (count, what) => `${count} × ${what}`,
  lateFee: "Frais de retard de paiement",
  late: {
    grace: (domain) => `Frais pour le renouvellement tardif de ${domain}`,
    redemption: (domain) => `Frais pour la récupération de ${domain}`,
  },
  funds: "Crédit du compte",
};

export const suspension: Messages["suspension"] = {
  Overdue: () => "Paiement en retard",
  Staff: ({ note }) => note,
};

export const credit: Messages["credit"] = () => ({
  Applied: ({ invoice: number }) => `Utilisé pour la facture ${number}`,
  Overpaid: ({ invoice: number }) => `Trop-perçu sur la facture ${number}`,
  FundsAdded: ({ invoice: number }) => `Acheté avec la facture ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Restitué par la facture annulée ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Restitué par la facture réduite ${number}`,
  PaymentCredited: ({ payment }) => `Remboursement du paiement ${payment}`,
  RefundTaken: ({ refund }) => `Reversé avec le remboursement ${refund}`,
  WrittenOff: ({ refund }) => `Passé en perte : le remboursement ${refund} comprenait un crédit déjà dépensé`,
  Downgraded: ({ service }) => `Durée inutilisée de ${service}`,
  Commission: () => "Commission d’affiliation",
  Adjusted: ({ note }) => note,
});

const records: Readonly<Record<RecordKind, string>> = {
  addon: "service complémentaire",
  admin: "compte d’administration",
  affiliate: "compte d’affiliation",
  announcement: "annonce",
  apiKey: "clé d’API",
  article: "article",
  authority: "administration fiscale",
  cannedReply: "réponse type",
  category: "catégorie",
  contact: "contact",
  currency: "devise",
  customer: "client",
  customerGroup: "groupe de clients",
  department: "service d’assistance",
  extensionCategory: "catégorie d’extensions",
  gateway: "moyen de paiement",
  mailAccount: "compte de messagerie",
  mailFilter: "filtre d’e-mails",
  networkIssue: "incident réseau",
  optionGroup: "groupe d’options",
  product: "produit",
  productGroup: "groupe de produits",
  promotion: "promotion",
  quote: "devis",
  registrar: "bureau d’enregistrement",
  role: "rôle",
  server: "serveur",
  settings: "paramètres",
  taxRule: "règle de taxe",
  template: "modèle d’e-mail",
  tld: "extension de domaine",
};

export const activity: Messages["activity"] = (format) => ({
  DraftCreated: ({ total }) => `Création d’un brouillon de facture de ${format.money(total)}`,
  DraftEdited: () => "Modification d’un brouillon de facture",
  DraftCancelled: () => "Annulation d’un brouillon de facture",
  InvoiceCreated: ({ invoice: number, total }) => `Création de la facture ${number} de ${format.money(total)}`,
  InvoiceIssued: ({ invoice: number }) => `Émission de la facture ${number}`,
  InvoiceEdited: ({ invoice: number }) => `Modification de la facture ${number}`,
  InvoiceReduced: ({ invoice: number }) => `Retrait de lignes de la facture ${number}`,
  InvoiceCancelled: ({ invoice: number }) => `Annulation de la facture ${number}`,
  InvoiceWaived: ({ invoice: number }) => `Annulation de la facture ${number}, période offerte`,
  InvoicePaid: ({ invoice: number }) => `Facture ${number} payée`,
  LateFeeAdded: ({ invoice: number, fee }) => `Ajout de frais de retard de ${format.money(fee)} à la facture ${number}`,
  PaymentReceived: ({ invoice: number, amount, gateway, reference }) =>
    `Réception de ${format.money(amount)} pour la facture ${number} via ${gateway} (${reference})`,
  PaymentRefunded: ({ invoice: number, amount, reference }) =>
    `Remboursement de ${format.money(amount)} du paiement ${reference} de la facture ${number}`,
  PaymentCredited: ({ invoice: number, amount, reference }) =>
    `Conversion en crédit de ${format.money(amount)} du paiement ${reference} de la facture ${number}`,
  ChargeFailed: ({ invoice: number, gateway, reason }) =>
    `Échec du prélèvement de la facture ${number} via ${gateway} : ${reason}`,
  CreditAdjusted: ({ amount, note }) => `Ajustement du crédit de ${format.money(amount)} : ${note}`,
  PayMethodKept: ({ label }) => `Enregistrement du moyen de paiement ${label}`,
  PayMethodPreferred: ({ label }) => `Choix du moyen de paiement ${label} pour les paiements automatiques`,
  PayMethodRemoved: ({ label }) => `Suppression du moyen de paiement ${label}`,
  OrderPlaced: ({ order }) => `Commande ${order} passée`,
  OrderAccepted: ({ order }) => `Commande ${order} acceptée`,
  OrderCancelled: ({ order }) => `Commande ${order} annulée`,
  OrderMarkedFraud: ({ order }) => `Commande ${order} signalée comme frauduleuse`,
  ServiceEdited: ({ service }) => `Modification du service ${service}`,
  ServicePasswordShown: ({ service }) => `Consultation du mot de passe du service ${service}`,
  ServiceActed: ({ service, action }) =>
    ({
      create: `Mise en place du service ${service}`,
      suspend: `Suspension du service ${service}`,
      unsuspend: `Levée de la suspension du service ${service}`,
      terminate: `Suppression du service ${service}`,
      change: `Changement de formule du service ${service} sur son panneau`,
      password: `Changement du mot de passe du service ${service}`,
      login: `Connexion au panneau du service ${service}`,
    })[action],
  CancellationRequested: ({ service, kind }) =>
    ({
      immediate: `Demande de résiliation immédiate du service ${service}`,
      end_of_period: `Demande de résiliation du service ${service} à l’échéance`,
    })[kind],
  CancellationDismissed: ({ service }) => `Abandon de la résiliation du service ${service}`,
  UpgradeApplied: ({ service }) => `Changement de formule du service ${service}`,
  AddonOrdered: ({ service, addon }) => `Commande du service complémentaire ${addon} pour ${service}`,
  DomainEdited: ({ domain }) => `Modification du domaine ${format.host(domain)}`,
  DomainActed: ({ domain, action }) =>
    ({
      register: `Enregistrement du domaine ${format.host(domain)}`,
      transfer: `Début du transfert du domaine ${format.host(domain)}`,
      renew: `Renouvellement du domaine ${format.host(domain)}`,
      sync: `Synchronisation du domaine ${format.host(domain)} avec le bureau d’enregistrement`,
      nameservers: `Changement des serveurs de noms du domaine ${format.host(domain)}`,
      lock: `Verrouillage du domaine ${format.host(domain)} contre les transferts`,
      unlock: `Déverrouillage du domaine ${format.host(domain)} pour un transfert`,
      authCode: `Obtention du code de transfert du domaine ${format.host(domain)}`,
      contacts: `Modification des contacts du domaine ${format.host(domain)}`,
      verification: `Demande au titulaire du domaine ${format.host(domain)} de confirmer son adresse e-mail`,
      records: `Modification des enregistrements DNS du domaine ${format.host(domain)}`,
      forwards: `Modification de la redirection d’e-mails du domaine ${format.host(domain)}`,
      idProtection: `Réglage de la protection des données du titulaire du domaine ${format.host(domain)}`,
      hosts: `Modification des serveurs de noms sous le domaine ${format.host(domain)}`,
      release: `Remise du domaine ${format.host(domain)} à un autre bureau d’enregistrement`,
      removal: `Suppression du domaine ${format.host(domain)} demandée`,
    })[action],
  AutoRenewChanged: ({ domain, on }) =>
    `${on ? "Activation" : "Désactivation"} du renouvellement automatique du domaine ${format.host(domain)}`,
  DomainExtraOrdered: ({ domain, extra }) =>
    `Commande de l’option « ${vocabulary.domainExtra[extra]} » pour le domaine ${format.host(domain)}`,
  DomainExtraEnded: ({ domain, endsOn, extra }) =>
    `Fin de l’option « ${vocabulary.domainExtra[extra]} » du domaine ${format.host(domain)} le ${format.day(endsOn)}`,
  AffiliateJoined: () => "Adhésion au programme d’affiliation",
  CommissionPaid: ({ amount }) => `Versement de ${format.money(amount)} de commission en crédit`,
  CommissionApproved: ({ amount }) => `Validation de ${format.money(amount)} de commission`,
  CommissionReversed: ({ amount }) => `Reprise de ${format.money(amount)} de commission`,
  CommissionSettled: ({ amount, reference }) =>
    `Versement de ${format.money(amount)} de commission consigné (${reference})`,
  QuoteDelivered: ({ quote }) => `Envoi du devis ${quote}`,
  QuoteAccepted: ({ quote, invoice: number }) => `Acceptation du devis ${quote}, facture ${number}`,
  QuoteDeclined: ({ quote }) => `Refus du devis ${quote}`,
  MessageSent: ({ subject, customers }) =>
    `Envoi du message « ${subject} » à ${plural(format.count(customers), {
      one: `${format.number(customers)} client`,
      many: `${format.number(customers)} de clients`,
      other: `${format.number(customers)} clients`,
    })}`,
  TicketOpened: ({ ticket }) => `Ouverture de la demande ${ticket}`,
  TicketReplied: ({ ticket }) => `Réponse à la demande ${ticket}`,
  TicketNoted: ({ ticket }) => `Ajout d’une note interne à la demande ${ticket}`,
  TicketMailAdmitted: ({ sender, ticket }) => `E-mail de ${sender} admis dans la demande ${ticket}`,
  TicketMailDismissed: ({ sender, ticket }) => `E-mail de ${sender} écarté de la demande ${ticket}`,
  TicketEdited: ({ ticket }) => `Modification de la demande ${ticket}`,
  TicketClosed: ({ ticket }) => `Fermeture de la demande ${ticket}`,
  AccountCreated: () => "Création du compte",
  AccountClosed: () => "Fermeture du compte",
  ProfileChanged: () => "Modification des informations du compte",
  EmailChanged: ({ email }) => `Remplacement de l’adresse e-mail par ${email}`,
  EmailVerified: () => "Confirmation de l’adresse e-mail",
  TaxIdConfirmed: ({ taxId }) => `Confirmation du numéro ${taxId} par l’administration fiscale`,
  TaxIdUnknown: ({ taxId }) => `Numéro ${taxId} inconnu de l’administration fiscale`,
  PasswordChanged: () => "Changement du mot de passe",
  PasswordResetRequested: () => "Demande de réinitialisation du mot de passe",
  TotpEnabled: () => "Activation de la connexion en deux étapes",
  TotpDisabled: () => "Désactivation de la connexion en deux étapes",
  SignedIn: () => "Connexion",
  SignInFailed: () => "Échec de la connexion",
  ActingBegun: () => "Début d’une intervention au nom du client",
  RecordSaved: ({ record, name }) => `Enregistrement : ${records[record]} « ${name} »`,
  RecordDeleted: ({ record, name }) => `Suppression : ${records[record]} « ${name} »`,
  RecordsArranged: ({ record }) => `Modification de l’ordre : ${records[record]}`,
  PricesAdopted: ({ registrar, extensions }) =>
    `Reprise des prix de ${registrar} pour ${plural(format.count(extensions), { one: `${format.number(extensions)} extension`, many: `${format.number(extensions)} d’extensions`, other: `${format.number(extensions)} extensions` })}`,
  ExtensionsChanged: ({ extensions }) =>
    `Modification groupée de ${plural(format.count(extensions), { one: `${format.number(extensions)} extension`, many: `${format.number(extensions)} d’extensions`, other: `${format.number(extensions)} extensions` })} de domaine`,
  UnionRulesAdded: ({ rules }) =>
    `Ajout de ${format.number(rules)} ${plural(format.count(rules), { one: "règle de taxe", many: "de règles de taxe", other: "règles de taxe" })} pour l’Union européenne`,
  TaxRateChanged: ({ before, country, rate }) =>
    `Taux de taxe passé de ${format.rate(before)} à ${format.rate(rate)} (${format.country(country)})`,
  JobRetried: ({ task, subject }) => `Nouvelle tentative : ${vocabulary.task[task]} (${subject})`,
  JobDismissed: ({ task, subject }) => `Abandon d’une tâche en échec : ${vocabulary.task[task]} (${subject})`,
  DailyWorkOrdered: () => "Lancement manuel des travaux quotidiens",
  DailyWorkDone: ({ failures }) =>
    failures === 0
      ? "Fin des tâches quotidiennes"
      : `Fin des tâches quotidiennes avec ${plural(format.count(failures), {
          one: `${format.number(failures)} échec`,
          many: `${format.number(failures)} d’échecs`,
          other: `${format.number(failures)} échecs`,
        })}`,
  HostedLooksOrdered: ({ services }) =>
    `Nouvel examen ${plural(format.count(services), { one: `du domaine de ${format.number(services)} service d’hébergement`, many: `des domaines de ${format.number(services)} de services d’hébergement`, other: `des domaines de ${format.number(services)} services d’hébergement` })} demandé`,
});

export const installation: Messages["installation"] = {
  full: "Accès complet",
  support: "Assistance",
  billing: "Facturation",
};
