import type { Messages } from "../../Messages.ts";

export const rule: Messages["rule"] = {
  users_email_taken: "Quelqu’un se connecte déjà avec cette adresse e-mail.",
  contacts_email_taken: "Le compte a déjà un contact avec cette adresse.",
  contacts_user_once: "Cette personne fait déjà partie du compte.",
  customers_credit_covers: "Le compte ne dispose pas d’un crédit suffisant.",
  customers_currency_final:
    "La devise ne peut plus être changée, car des commandes ou des factures existent dans cette devise.",
  customer_groups_name_taken: "Un groupe de clients porte déjà ce nom.",
  passkeys_credential_taken: "Cette clé d’accès est déjà utilisée.",
  mail_domains_pkey: "Ce domaine figure déjà dans la liste.",
  admins_email_taken: "Un compte d’administration utilise déjà cette adresse e-mail.",
  admins_full_access: "Au moins un compte d’administration actif doit conserver tous les droits.",
  roles_name_taken: "Un rôle porte déjà ce nom.",
  stores_name_taken: "Un compartiment porte déjà ce nom.",
  currencies_pkey: "Cette devise est déjà proposée.",
  currencies_one_default: "Il existe déjà une devise par défaut.",
  currencies_default_stays: "Il doit y avoir une devise par défaut. Choisissez-en d’abord une autre.",
  currencies_decimals_final:
    "Le nombre de décimales ne peut plus être changé, car des prix ou des clients utilisent cette devise.",
  product_groups_slug_taken: "Un autre groupe de produits utilise déjà cette adresse de page.",
  products_slug_taken: "Un autre produit utilise déjà cette adresse de page.",
  products_feature:
    "Seule une option supplémentaire sans module propre peut modifier le service auquel elle se rattache.",
  services_depth: "Une option supplémentaire ne peut pas avoir ses propres options supplémentaires.",
  services_account_taken: "Ce compte sur le serveur appartient à un autre client.",
  services_panel:
    "Le produit et le serveur ont des panneaux différents. Ce qui a déjà des services, même terminés, garde son panneau. Ajoutez plutôt un nouveau produit ou un nouveau serveur.",
  product_upgrades_panel:
    "On ne peut passer que d’un produit à un autre mis en place de la même façon, par le même panneau.",
  products_in_stock: "Ce produit est épuisé.",
  quantity_not_offered: "Ce produit n’est pas proposé dans cette quantité.",
  options_quantities: "La quantité maximale ne doit pas être inférieure à la quantité minimale.",
  promotions_code_taken: "Une promotion utilise déjà ce code.",
  promotions_dates: "La promotion ne doit pas se terminer avant d’avoir commencé.",
  tax_rules_area_needs_country: "Une règle de taxe pour une province ou un État doit indiquer un pays.",
  tax_rules_region_taken: "Il existe déjà une règle de taxe pour cette région à ce niveau.",
  servers_username: "Ce panneau a besoin d’un nom d’utilisateur.",
  tlds_pkey: "Cette extension de domaine est déjà proposée.",
  blocks_network_taken: "Ce réseau figure déjà dans la liste.",
  categories_tree: "Une catégorie ne peut pas se trouver à l’intérieur d’elle-même.",
  departments_email_taken: "Un autre service reçoit déjà les e-mails à cette adresse.",
  ticket_statuses_name: "Un statut doit avoir un nom.",
  project_statuses_name: "Un statut doit avoir un nom.",
  project_statuses_meaning:
    "wsctl attribue lui-même ce statut aux projets : sa signification ne peut donc pas changer.",
  time_entries_order: "La fin doit venir après le début.",
  time_entries_one_running: "Un de vos chronomètres tourne déjà. Arrêtez-le d’abord.",
  time_entries_billed: "Ce temps a été facturé et ne peut plus être modifié.",
  ticket_statuses_meaning: "wsctl attribue lui-même ce statut : sa signification ne peut donc pas changer.",
  mail_accounts_read_once: "Un autre compte relève déjà cette boîte aux lettres.",
  mail_filters_taken: "Ce filtre existe déjà.",
  domains_name_taken: "Ce domaine figure déjà dans notre système.",
  hooks_name_taken: "Une notification porte déjà ce nom.",
  cancel_requests_one_open: "La résiliation de ce service a déjà été demandée.",
  affiliates_one_per_customer: "Ce compte participe déjà au programme d’affiliation.",
  invoice_items_funds: "Le crédit vendu doit avoir un prix et n’est pas taxé.",
  invoices_final: "Une facture émise ne peut plus être modifiée. Corrigez-la par un avoir ou une note de débit.",
  invoices_total: "Le total d’une facture ne peut pas être négatif.",
  invoices_transition: "L’état de la facture ne permet pas cette opération.",
  invoices_number_taken:
    "Ce numéro est déjà celui d’une autre facture. Définissez un prochain numéro plus élevé dans les paramètres.",
  corrections_number_taken:
    "Ce numéro est déjà celui d’un autre document. Définissez un prochain numéro plus élevé dans les paramètres.",
  invoice_items_credited: "On ne peut pas reprendre d’une ligne plus que ce qu’il en reste.",
  transactions_refund_limit: "Le remboursement ne peut pas dépasser le montant payé.",
  transactions_reference_taken: "Une transaction portant cette référence est déjà enregistrée.",
  identity_providers_slug_taken: "Un autre service utilise déjà ce nom dans son adresse.",
  identities_taken: "Ce compte du service est déjà associé à une autre personne ici.",
  identities_one_each: "Vous avez déjà associé un compte de ce service. Veuillez d’abord le dissocier.",
  account_closed: "Ce compte est fermé.",
  action_not_offered: "Cela ne peut pas se faire ici pour la machine. Veuillez nous écrire.",
  account_has_credit: "Le compte détient encore du crédit, qui appartient au client. Remboursez-le d’abord.",
  account_disputed:
    "Une contestation d’un paiement de ce compte est encore ouverte. Le compte pourra être effacé une fois qu’elle sera tranchée.",
  invoices_stay: "Une facture émise reste dans la comptabilité. Annulez-la, ou reprenez-la par un avoir.",
  accounts_same: "Choisissez deux comptes différents.",
  accounts_currency_differs: "Les deux comptes doivent avoir la même devise, car les montants ne sont pas convertis.",
  action_in_progress: "Cette opération est en cours. Veuillez réessayer dans quelques minutes.",
  address_area_unknown:
    "Cet État, cette province ou cette région n’appartient pas au pays de l’adresse. Choisissez une entrée de la liste.",
  address_unknown:
    "Ni adresse e-mail ni domaine ne sont connus pour ce compte : il ne peut être rattaché à aucun client.",
  address_unproven:
    "Quelqu’un s’est inscrit avec cette adresse sans confirmer qu’elle est la sienne. Depuis la page de la personne, envoyez un lien pour choisir un mot de passe : il va à cette adresse et la confirme.",
  addon_not_offered: "Cette option supplémentaire n’est pas disponible pour ce service.",
  affiliates_disabled: "Le programme d’affiliation est fermé.",
  affiliate_unknown: "Ce client ne participe pas au programme d’affiliation.",
  affiliate_is_customer: "Personne ne touche de commission sur ses propres commandes.",
  project_customer_linked:
    "Le projet comporte des demandes, des factures ou du temps facturé de son client : il ne peut donc pas passer à un autre client.",
  project_other_customer: "Cet élément appartient à un autre client que le projet.",
  project_without_tasks: "Le projet n’a encore aucune tâche.",
  project_without_customer: "Le projet n’appartient encore à aucun client. Choisissez-en un d’abord.",
  ticket_without_customer: "La demande n’appartient à aucun client. Seul un client peut être facturé.",
  projects_disabled: "Les projets sont désactivés.",
  work_of_others: "Seules les personnes autorisées à modifier les projets peuvent changer ce que d’autres ont saisi.",
  time_in_future: "Le temps ne peut être saisi qu’une fois écoulé.",
  time_running: "Un chronomètre tourne encore sur ce temps. Arrêtez-le d’abord.",
  amount_exceeds_balance: "Le montant dépasse ce qui reste.",
  amount_exceeds_credit: "Le montant dépasse le crédit du compte.",
  amount_not_positive: "Le montant doit être supérieur à zéro.",
  attachment_refused: "Ce fichier n’est pas accepté. Vérifiez son type et sa taille.",
  attachments_too_many: "Il y a trop de fichiers à la fois.",
  backup_key_missing: "Créez d’abord une clé pour wsctl, puis ajoutez-la à l’utilisateur sur le serveur.",
  contact_not_member: "Seul un contact qui a accepté l’invitation peut devenir titulaire.",
  payer_without_address: "Une facture doit comporter une adresse. Indiquez d’abord celle du contact.",
  documents_too_many: "Un fichier peut contenir 500 factures au plus. Choisissez une période plus courte.",
  text_places_wrong:
    "Votre texte doit avoir les mêmes emplacements que celui de wsctl, chacun entre doubles accolades, et aucun autre.",
  picture_too_large:
    "Le fichier est trop volumineux. La limite est d’un mégaoctet, car toute personne qui ouvre une page doit l’attendre.",
  picture_unreadable: "Ce type de fichier ne peut pas être utilisé ici, ou le fichier est endommagé.",
  picture_unsafe:
    "Ce dessin contient autre chose que des formes et du texte, par exemple un script ou un élément venant d’une autre adresse. Enregistrez-le en SVG simple ou en PNG.",
  auth_code_required: "Le transfert de ce domaine nécessite son code de transfert.",
  campaign_not_in_state: "L’état de la campagne ne permet pas cette opération.",
  block_own_address: "Votre propre adresse fait partie de ce réseau : vous vous bloqueriez vous-même.",
  books_not_set_up: "Les comptes de la comptabilité ne sont pas encore définis.",
  books_rate_without_account:
    "Une facture de cette période a un taux de taxe pour lequel aucun compte de produits n’est défini.",
  cancellation_not_offered: "Les services ne peuvent pas être résiliés ici. Veuillez nous écrire.",
  certificate_checked: "Le certificat de ce serveur doit être valide, wsctl n’en accepte donc aucun autre.",
  credentials_wrong: "L’adresse ou le mot de passe est incorrect.",
  credit_above_maximum: "Ce montant dépasse le crédit qui peut être ajouté actuellement.",
  credit_below_minimum: "Ce montant est inférieur au crédit minimal à ajouter en une fois.",
  credit_needs_order: "Il faut une commande active pour ajouter du crédit.",
  correction_exceeds_invoice: "C’est plus que ce qu’il reste de la facture.",
  currency_not_offered: "Cette devise n’est pas disponible.",
  currency_without_rate:
    "Le bureau d’enregistrement facture dans une devise sans taux de change ici. Ajoutez-la d’abord sous « Devises ».",
  cycle_not_offered: "Cette périodicité de facturation n’est pas disponible.",
  datev_not_set_up: "Les numéros de conseiller et de client pour DATEV ne sont pas encore définis.",
  datev_span_in_two_years: "Un fichier DATEV ne couvre que des jours d’un même exercice.",
  department_closed: "Ce service ne prend pas en charge votre demande.",
  domain_extra_missing: "Le domaine ne dispose pas de cette option.",
  domain_extra_not_offered: "Cette option n’est pas proposée pour ce domaine, ou il en dispose déjà.",
  due_too_early: "Choisissez aujourd’hui ou un jour ultérieur qui ne précède pas l’échéance indiquée sur la facture.",
  due_day_out_of_reach: "Choisissez un jour après la prochaine échéance, au plus une période de facturation plus tard.",
  domain_not_available: "Ce domaine ne peut plus être enregistré.",
  domain_not_in_state: "L’état du domaine ne permet pas cette opération.",
  domain_not_renewable:
    "Ce domaine ne peut pas être renouvelé pour l’instant : il est trop tôt ou trop tard, ou il appartient à un autre compte.",
  premium_yearly:
    "Les noms pour lesquels le registre demande davantage se commandent et se renouvellent un an à la fois.",
  domain_ascii_only:
    "Avec cette extension de domaine, nous n’enregistrons que des noms composés des lettres a à z, de chiffres et de traits d’union.",
  domain_language: "Seul un nom écrit avec d’autres lettres que a à z a une langue.",
  domain_misfit: "Nous n’enregistrons pas de noms de cette longueur avec cette extension de domaine.",
  domain_not_offered: "Nous ne proposons pas ce domaine pour cette durée.",
  domain_required: "Ce produit nécessite un nom de domaine.",
  download_empty: "Choisissez un fichier ou indiquez l’adresse où il se trouve.",
  file_missing: "Choisissez un fichier.",
  draft_keeps_no_line: "Au moins une ligne doit rester dans ce brouillon.",
  billable_recurs: "Cet élément est facturé régulièrement, à ses propres dates. Modifiez-le pour en changer.",
  email_not_verified: "Veuillez d’abord confirmer votre adresse e-mail.",
  gateway_disabled: "Ce moyen de paiement n’est pas disponible.",
  gateway_currency: "Ce moyen de paiement n’accepte pas la devise de la facture.",
  gateway_currencies:
    "Le prestataire n’accepte aucune de vos devises. Ajoutez d’abord, sous Devises, une devise qu’il accepte.",
  invitation_not_open: "Ce contact n’a pas d’invitation en attente.",
  in_use: "Cet élément est encore utilisé et ne peut pas être supprimé.",
  in_progress: "La même demande est déjà arrivée et son traitement est en cours. Veuillez redemander dans un instant.",
  reference_missing: "Un élément choisi ici n’existe plus. Veuillez recharger la page et choisir à nouveau.",
  invoice_covers_time:
    "Cette facture porte sur une période d’un service ou d’un domaine. Veuillez choisir si cette période est offerte ou facturée à nouveau.",
  invoice_not_draft: "Cela n’est possible qu’avec un brouillon.",
  invoice_not_final: "Ce n’est pas encore une facture avec un numéro définitif. Modifiez-la plutôt.",
  invoice_not_unpaid: "Cette opération n’est possible que tant que la facture est impayée.",
  invoice_unknown: "La facture payée n’existe pas ici.",
  handover_addon: "Une option supplémentaire est transférée avec son service.",
  handover_other_currency: "Les deux clients doivent payer dans la même devise.",
  handover_to_owner: "Ce client le possède déjà.",
  handover_unpaid: "La commande n’est pas encore payée. Veuillez faire régler la première facture ou l’annuler.",
  dispute_not_answerable: "Ce litige ne peut pas être traité ou abandonné ici.",
  currency_not_published: "La Banque centrale européenne ne publie aucun taux pour votre devise par défaut.",
  invoice_on_hold:
    "La facture est en attente, car un paiement est en cours ou elle est en recouvrement. Mettez-y d’abord fin.",
  invoice_renewal_exists: "Une facture impayée existe déjà pour cela. Elle doit d’abord être payée.",
  invoice_sells_credit: "Rien ne peut être ajouté à une facture d’achat de crédit.",
  joint_payments_disabled: "Les factures ne peuvent être payées qu’une par une.",
  nothing_to_invoice: "Il n’y a rien à facturer pour le moment.",
  link_expired: "Ce lien a expiré ou a déjà été utilisé.",
  entry_links_off: "Les liens de connexion sont désactivés pour ce compte.",
  elsewhere_expired: "Cela a pris trop de temps, ou a commencé dans un autre navigateur. Veuillez réessayer.",
  elsewhere_failed:
    "Le service n’a pas confirmé votre identité. Veuillez réessayer plus tard ou vous connecter autrement.",
  captcha_incomplete:
    "hCaptcha et Turnstile ont besoin de la clé de site et de la clé secrète qu’ils vous fournissent.",
  application_unknown:
    "Cette application n’est pas configurée ici, ou elle veut vous renvoyer vers une adresse qu’elle n’a pas indiquée. Merci de nous le signaler.",
  phone_pin_off: "Il n’y a pas de code téléphonique ici.",
  module_refused:
    "Le panneau, le bureau d’enregistrement, le prestataire de paiement, le serveur de messagerie ou le stockage n’a pas accepté cette opération.",
  module_settings_incomplete: "Veuillez renseigner tous les paramètres, y compris les clés secrètes.",
  module_unavailable:
    "Le panneau, le bureau d’enregistrement, le serveur de messagerie ou le stockage ne permet pas cette opération.",
  module_unreachable:
    "Le panneau, le bureau d’enregistrement, le prestataire de paiement, le serveur de messagerie ou le stockage est injoignable. Veuillez réessayer plus tard.",
  plugin_refused: "Une extension s’y oppose. Rien n’a été modifié.",
  hook_not_encrypted: "L’adresse doit commencer par https://.",
  only_staff: "Nous seuls pouvons faire cela pour vous. Veuillez nous écrire.",
  number_given: "Ce numéro, ou un plus élevé, a déjà été attribué. Les numéros ne font qu’augmenter.",
  option_value_not_offered: "L’une des options choisies n’est pas disponible.",
  option_quantity_out_of_range: "L’une des quantités choisies est hors limites.",
  order_not_pending: "Cette commande a déjà été traitée.",
  order_is_pending: "Cette commande est déjà en attente.",
  order_not_paid: "Aucun paiement de cette commande ne peut être rendu.",
  order_not_refunded:
    "La commande est annulée et son montant est désormais un crédit du compte, mais le prestataire de paiement ne l’a pas remboursé. Veuillez le rembourser depuis la page du paiement.",
  order_not_withdrawn: "Seule une commande annulée ou signalée comme frauduleuse peut être supprimée.",
  order_labels_name_taken: "Un statut de commande porte déjà ce nom.",
  record_needed:
    "Cette fiche ne peut pas être supprimée : elle n’est pas encore terminée, ou une facture valable s’y rapporte.",
  passkey_alone:
    "Cette clé d’accès ne vérifie pas qui tient l’appareil. Connectez-vous avec votre mot de passe, puis utilisez-la comme deuxième étape.",
  passkey_missing:
    "Aucune clé d’accès n’a été utilisée. Veuillez réessayer, ou utiliser un autre appareil ou un autre navigateur.",
  passkey_refused:
    "Cette clé d’accès n’a pas été acceptée. Elle a peut-être été retirée, ou l’opération a pris trop de temps.",
  password_wrong: "Le mot de passe est incorrect.",
  pay_method_removal_closed: "Seule notre équipe peut supprimer un moyen de paiement enregistré. Veuillez nous écrire.",
  gateway_not_chosen: "Cette facture se paie de la manière choisie pour elle. Veuillez nous écrire pour la changer.",
  profile_incomplete:
    "Il manque une information dont nous avons besoin. Veuillez remplir tout ce qui est marqué d’un astérisque.",
  profile_locked: "Seule notre équipe peut modifier certaines de ces informations. Veuillez nous contacter.",
  password_short: "Ce mot de passe est trop court pour cette installation. Veuillez en choisir un plus long.",
  password_leaked:
    "Ce mot de passe figure dans une fuite de données survenue ailleurs : c’est l’un des premiers qu’essaient les attaquants. Veuillez en choisir un autre.",
  password_used: "Vous avez déjà utilisé ce mot de passe. Veuillez en choisir un nouveau.",
  reset_closed:
    "L’équipe ne peut pas demander ce lien ici. La personne qui gère les comptes d’administration peut vous en envoyer un.",
  payment_currency_wrong: "Le paiement n’est pas dans la devise de la facture.",
  payment_declined: "Le paiement a été refusé.",
  payment_by_processor:
    "Ce paiement a été signalé par le prestataire de paiement. Seule votre note peut être modifiée.",
  payment_in_future: "La date d’un paiement ne peut pas être dans le futur.",
  payment_without_reference: "Saisissez le numéro que la banque ou le prestataire a attribué à ce paiement.",
  payment_under_way: "Un paiement est déjà en cours pour cette facture.",
  payment_unknown: "Le paiement concerné ne figure pas dans les comptes.",
  commission_worthless: "Il ne reste rien du paiement auquel correspond cette commission.",
  payout_below_minimum: "Le solde n’a pas atteint le minimum requis pour un versement.",
  payout_exceeds_commission: "Le montant dépasse la commission disponible.",
  note_not_yours: "Vous pouvez lire cette note, mais pas la modifier.",
  permission_not_yours: "Vous ne pouvez accorder que les droits dont vous disposez.",
  not_for_assignee: "Cette personne n’a pas le droit de le voir et ne peut donc pas s’en charger.",
  copies_not_yours:
    "Vous ne pouvez faire envoyer que des copies de messages dont vous pouvez vous-même voir le contenu.",
  price_changed: "Le prix a changé entre-temps. Veuillez le vérifier et commander à nouveau.",
  price_change_outdated: "Quelque chose a changé depuis la vérification. Vérifiez à nouveau ce qui changerait de prix.",
  product_not_available: "Ce produit n’est pas disponible.",
  promotion_not_valid: "Ce code promotionnel n’existe pas ou ne peut plus être utilisé.",
  promotion_not_begun: "Ce code promotionnel n’est pas encore valable.",
  promotion_over: "Ce code promotionnel a expiré.",
  promotion_once: "Vous avez déjà utilisé ce code promotionnel.",
  promotion_new_customers: "Ce code promotionnel est réservé à la première commande.",
  promotion_present_customers: "Ce code promotionnel est réservé aux clients qui ont un service actif.",
  promotion_other_customers: "Ce code promotionnel est réservé à d’autres clients.",
  promotion_other_domains: "Ce code promotionnel concerne d’autres noms de domaine.",
  promotion_other_cycle: "Ce code promotionnel est valable pour un autre cycle de facturation.",
  promotion_other_products: "Ce code promotionnel ne s’applique pas à ce que contient votre commande.",
  renewal_not_offered:
    "Ce service ne peut pas être renouvelé maintenant. Il est trop tôt, ou une facture le concernant est en attente.",
  quote_accepted: "Ce devis a été accepté et ne peut plus être modifié.",
  quote_changed: "Le devis a changé entre-temps. Veuillez le relire avant de l’accepter.",
  quote_expired: "Ce devis a expiré.",
  quote_not_open: "Ce devis n’est plus ouvert.",
  quote_not_sent: "Ce devis n’a pas encore été envoyé.",
  quote_without_account: "Ce devis s’adresse à une personne sans compte. Attribuez-le d’abord à un client.",
  registrant_required: "Veuillez indiquer pour qui les domaines doivent être enregistrés.",
  email_domain_refused:
    "Les adresses de ce fournisseur ne permettent pas de créer un compte. Veuillez utiliser une autre adresse e-mail.",
  registration_closed: "La création de comptes est actuellement fermée.",
  registration_with_order: "Ici, un compte se crée avec une commande. Veuillez d’abord choisir un produit.",
  second_step_demanded: "Une deuxième étape est obligatoire ici. Configurez-en une autre avant de retirer celle-ci.",
  second_step_missing: "La connexion en deux étapes n’est pas configurée.",
  service_not_active: "Le service n’est pas actif.",
  service_not_in_state: "L’état du service ne permet pas cette opération.",
  sign_in_blocked:
    "Trop de tentatives ont échoué depuis votre réseau : personne ne peut s’y connecter pour le moment. Veuillez réessayer plus tard.",
  template_unreadable: "Le modèle est illisible : une balise n’est pas fermée, ou ferme ce qui n’a pas été ouvert.",
  mail_templates_name_taken: "Un modèle porte déjà ce nom.",
  template_variable_unknown: "Le modèle utilise une variable qui n’existe pas dans ce message.",
  field_answer: "Un champ n’est pas rempli comme il le faut.",
  field_kind_kept:
    "Des valeurs sont enregistrées pour ce champ : son type ne peut donc pas changer. Ajoutez plutôt un nouveau champ.",
  field_pattern_unreadable:
    "Le motif est illisible. Il doit s’agir d’une expression régulière dans la syntaxe de RE2, sans références arrière, sans assertions avant ou arrière et sans répétitions par centaines.",
  field_unknown: "Un champ a été rempli alors qu’il n’est pas demandé ici.",
  field_not_settable:
    "Seul un champ du service d’assistance où se trouvera alors la demande peut être défini, et jamais un mot de passe.",
  field_setting_department:
    "Une règle ne définit un champ que si elle porte sur un seul service d’assistance ou y déplace les demandes.",
  field_setting_kept:
    "Une règle ou une action planifiée donne à ce champ une valeur qui ne lui conviendrait plus. Modifiez-la d’abord.",
  placeholder_unknown:
    "Le texte contient une variable que wsctl ne connaît pas, par exemple un champ personnalisé qui n’existe pas, qui contient un mot de passe ou qui est réservé à l’équipe.",
  fields_key_taken: "Un autre champ porte déjà ce nom.",
  fields_origin: "Seul un champ des clients peut demander comment ils vous ont connu.",
  fields_on_invoice: "Un champ des demandes ne peut pas figurer sur les factures.",
  ticket_changed:
    "Quelqu’un a modifié cette demande ou y a répondu entre-temps. Regardez ce qui est nouveau, puis envoyez à nouveau.",
  ticket_closed_by_staff: "Seule notre équipe peut fermer cette demande.",
  ticket_without_message: "Une demande doit contenir au moins un message visible par la personne qui l’a ouverte.",
  template_list_alone:
    "Le modèle utilise une liste comme un simple texte. Placez ce qui doit être dit de chaque élément entre deux balises, par exemple {{#lines}} et {{/lines}}.",
  termination_before_suspension: "Les services ne peuvent être supprimés qu’après leur suspension.",
  server_full: "Aucun serveur n’a de place pour ce service.",
  totp_already_on: "Une application d’authentification est déjà configurée.",
  totp_wrong: "Le code est incorrect ou a déjà été utilisé.",
  upgrade_not_offered: "Le service ne peut pas être modifié de cette façon.",
  upgrade_paid_ahead:
    "Le montant déjà payé pour ce service dépasse le prix de cette formule. Veuillez en changer à la fin de la période en cours.",
  usage_price_missing: "Veuillez saisir le prix de chaque palier dans votre devise par défaut.",
  work_not_fitting: "Cela ne s’y applique pas.",
  upgrade_changes_nothing: "Le service est déjà configuré ainsi.",
  einvoice_currency: "Les factures électroniques ne sont possibles que dans des devises d’au plus deux décimales.",
  einvoice_second_tax:
    "Une facture électronique ne peut pas indiquer de seconde taxe. Utilisez une règle de taxation à une seule taxe, ou choisissez le PDF seul pour ce compte.",
  einvoice_untaxed_category:
    "Les factures électroniques doivent indiquer pourquoi les lignes sans taxe ne sont pas taxées.",
  einvoice_seller_address: "Les factures électroniques exigent l’adresse du vendeur, avec ville et code postal.",
  einvoice_buyer_address: "Les factures électroniques exigent une adresse de facturation avec ville et code postal.",
  einvoice_seller_identity:
    "Les factures électroniques exigent le numéro de TVA du vendeur ou son numéro au registre du commerce.",
  einvoice_seller_tax_id:
    "Les factures électroniques avec taxe exigent le numéro de TVA ou le numéro fiscal du vendeur.",
  einvoice_untaxed_mixed:
    "Sur une facture électronique, les lignes hors du champ de la TVA ne peuvent pas côtoyer d’autres lignes.",
  einvoice_undelivered:
    "Le point d’accès n’a pas pu remettre la facture électronique par Peppol. Vérifiez l’identifiant Peppol du compte, puis réessayez.",
  einvoice_no_access_point:
    "Aucun point d’accès Peppol n’est utilisé. Configurez-en un dans Configuration → Points d’accès Peppol, puis réessayez.",
  einvoice_tax_mismatch:
    "La taxe de ce document ne correspond pas assez exactement à son taux pour une facture électronique.",
  einvoice_seller_contact:
    "XRechnung exige un contact chez le vendeur, avec nom, numéro de téléphone et adresse e-mail.",
  einvoice_buyer_reference:
    "Les factures électroniques de ce compte exigent une référence acheteur ou, pour les acheteurs publics en Allemagne, un Leitweg-ID.",
  einvoice_payment: "XRechnung doit indiquer comment payer, par exemple sur quel compte bancaire.",
  einvoice_seller_peppol: "Le vendeur a besoin d’un identifiant Peppol pour envoyer par Peppol.",
  einvoice_buyer_peppol: "Le compte a besoin d’un identifiant Peppol pour recevoir par Peppol.",
};

export const denial: Messages["denial"] = {
  missing: "Cet élément n’existe plus.",
  reused:
    "Cette clé Idempotency-Key accompagnait déjà une autre requête. Veuillez donner à chaque requête sa propre clé.",
  unauthorized: {
    unknown: "Vous n’êtes pas connecté, ou ne l’êtes plus. Veuillez vous connecter.",
    malformed: "Cette clé est incomplète ou ne vient pas d’ici. Veuillez la copier de nouveau en entier.",
    expired: "Cette clé a expiré. Veuillez en créer une nouvelle.",
  },
  forbidden: {
    permission: "Vous n’avez pas l’autorisation de faire cela.",
    owner: "Seul le titulaire du compte peut faire cela.",
    in_person: "Chacun ne peut faire cela que pour soi-même : ni un programme, ni quelqu’un d’autre à sa place.",
    second_step:
      "Veuillez d’abord configurer une deuxième étape de connexion. D’ici là, vous ne pouvez rien faire d’autre.",
    network: "Cette clé ne fonctionne pas depuis le réseau d’où vient l’appel.",
    read_only: "Cette clé ne permet que de consulter, or cette demande modifierait quelque chose.",
    blocked:
      "Ce site n’est pas accessible depuis votre réseau. Si vous pensez qu’il s’agit d’une erreur, veuillez nous contacter.",
    other_site: "Cette demande vient d’un autre site web. Rien n’a été fait.",
  },
  tooMany: (time) => `Vous avez essayé trop souvent. Veuillez réessayer à ${time}.`,
  unproven: "Nous n’avons pas pu vérifier qu’une personne a envoyé ceci. Veuillez réessayer.",
  unconfirmed: "Rien n’a été fait, car vous n’avez pas confirmé que c’est bien vous.",
  broken: (code) =>
    `Une erreur s’est produite de notre côté. Veuillez réessayer plus tard. Si vous nous contactez à ce sujet, indiquez le code ${code}.`,
};
