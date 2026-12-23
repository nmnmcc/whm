import type { Messages } from "../../Messages.ts";

export const rule: Messages["rule"] = {
  users_email_taken: "Mit dieser E-Mail-Adresse meldet sich bereits jemand an.",
  contacts_email_taken: "Das Konto hat bereits einen Kontakt mit dieser Adresse.",
  contacts_user_once: "Diese Person gehört bereits zu dem Konto.",
  customers_credit_covers: "So viel Guthaben hat das Konto nicht.",
  customers_currency_final:
    "Die Währung kann nicht mehr geändert werden, weil es Bestellungen oder Rechnungen in ihr gibt.",
  customer_groups_name_taken: "Es gibt bereits eine Kundengruppe mit diesem Namen.",
  passkeys_credential_taken: "Dieser Passkey wird bereits verwendet.",
  mail_domains_pkey: "Diese Domain steht bereits in der Liste.",
  admins_email_taken: "Es gibt bereits ein Administrationskonto mit dieser E-Mail-Adresse.",
  admins_full_access: "Mindestens ein aktives Administrationskonto muss alle Rechte behalten.",
  roles_name_taken: "Es gibt bereits eine Rolle mit diesem Namen.",
  stores_name_taken: "Es gibt bereits einen Bucket mit diesem Namen.",
  currencies_pkey: "Diese Währung wird bereits angeboten.",
  currencies_one_default: "Es gibt bereits eine Standardwährung.",
  currencies_default_stays: "Eine Währung muss die Standardwährung sein. Wählen Sie zuerst eine andere.",
  currencies_decimals_final:
    "Die Zahl der Nachkommastellen kann nicht mehr geändert werden, weil es Preise oder Konten in dieser Währung gibt.",
  product_groups_slug_taken: "Eine andere Produktgruppe hat bereits diese Seitenadresse.",
  products_slug_taken: "Ein anderes Produkt hat bereits diese Seitenadresse.",
  products_feature: "Nur eine Zusatzleistung ohne eigenes Modul kann den Dienst ändern, für den sie ist.",
  services_depth: "Eine Zusatzleistung kann keine eigenen Zusatzleistungen haben.",
  services_account_taken: "Dieses Konto auf dem Server gehört zu einem anderen Kundenkonto.",
  services_panel:
    "Produkt und Server haben verschiedene Panels. Was bereits Dienste hat, auch beendete, behält sein Panel. Legen Sie stattdessen ein neues Produkt oder einen neuen Server an.",
  product_upgrades_panel:
    "Ein Wechsel ist nur zwischen Produkten möglich, die auf dieselbe Weise und vom selben Panel eingerichtet werden.",
  products_in_stock: "Dieses Produkt ist ausverkauft.",
  quantity_not_offered: "Dieses Produkt ist in dieser Menge nicht erhältlich.",
  options_quantities: "Die Höchstmenge darf nicht kleiner sein als die Mindestmenge.",
  promotions_code_taken: "Es gibt bereits eine Aktion mit diesem Code.",
  promotions_dates: "Die Aktion darf nicht enden, bevor sie beginnt.",
  tax_rules_area_needs_country: "Eine Steuerregel für ein Bundesland oder eine Provinz braucht ein Land.",
  tax_rules_region_taken: "Für dieses Gebiet gibt es auf dieser Ebene bereits eine Steuerregel.",
  servers_username: "Dieses Panel braucht einen Benutzernamen.",
  tlds_pkey: "Diese Domainendung wird bereits angeboten.",
  blocks_network_taken: "Dieses Netz steht bereits in der Liste.",
  categories_tree: "Eine Kategorie kann nicht in sich selbst liegen.",
  departments_email_taken: "Eine andere Abteilung empfängt bereits E-Mails an dieser Adresse.",
  ticket_statuses_name: "Ein Status braucht einen Namen.",
  project_statuses_name: "Ein Status braucht einen Namen.",
  project_statuses_meaning: "Diesen Status vergibt wsctl von selbst an Projekte, deshalb muss seine Bedeutung bleiben.",
  time_entries_order: "Das Ende muss nach dem Anfang liegen.",
  time_entries_one_running: "Bei Ihnen läuft bereits eine Zeitmessung. Beenden Sie diese zuerst.",
  time_entries_billed: "Diese Zeit wurde bereits abgerechnet und kann nicht mehr geändert werden.",
  ticket_statuses_meaning: "Diesen Status vergibt wsctl von selbst, deshalb muss seine Bedeutung bleiben.",
  mail_accounts_read_once: "Dieses Postfach liest bereits ein anderes Konto.",
  mail_filters_taken: "Einen solchen Filter gibt es bereits.",
  domains_name_taken: "Diese Domain ist bereits in unserem System.",
  hooks_name_taken: "Es gibt bereits eine Benachrichtigung mit diesem Namen.",
  cancel_requests_one_open: "Die Kündigung dieses Dienstes wurde bereits beantragt.",
  affiliates_one_per_customer: "Dieses Konto nimmt bereits am Partnerprogramm teil.",
  invoice_items_funds: "Verkauftes Guthaben muss etwas kosten und wird nicht besteuert.",
  invoices_final:
    "Eine ausgestellte Rechnung kann nicht mehr geändert werden. Korrigieren Sie sie mit einer Rechnungskorrektur oder einer Nachbelastung.",
  invoices_total: "Der Gesamtbetrag einer Rechnung darf nicht negativ sein.",
  invoices_transition: "Der Status der Rechnung lässt das nicht zu.",
  invoices_number_taken:
    "Diese Nummer trägt bereits eine andere Rechnung. Setzen Sie in den Einstellungen eine höhere nächste Nummer.",
  corrections_number_taken:
    "Diese Nummer trägt bereits ein anderes Dokument. Setzen Sie in den Einstellungen eine höhere nächste Nummer.",
  invoice_items_credited: "Von einem Posten kann nicht mehr zurückgenommen werden, als davon übrig ist.",
  transactions_refund_limit: "Es kann nicht mehr erstattet werden, als gezahlt wurde.",
  transactions_reference_taken: "Eine Buchung mit dieser Referenz ist bereits erfasst.",
  identity_providers_slug_taken: "Ein anderer Dienst hat diesen Namen bereits in seiner Adresse.",
  identities_taken: "Dieses Konto bei dem Dienst ist hier bereits mit jemand anderem verbunden.",
  identities_one_each: "Sie haben bereits ein Konto bei diesem Dienst verbunden. Bitte trennen Sie es zuerst.",
  account_closed: "Dieses Konto ist geschlossen.",
  action_not_offered: "Das ist mit der Maschine hier nicht möglich. Bitte schreiben Sie uns.",
  account_has_credit: "Das Konto hat noch Guthaben, also Geld der Kundschaft. Bitte zahlen Sie es zuerst aus.",
  account_disputed:
    "Eine Rückbuchung einer Zahlung dieses Kontos ist noch offen. Das Konto kann gelöscht werden, wenn sie entschieden ist.",
  invoices_stay:
    "Eine ausgestellte Rechnung bleibt in der Buchhaltung. Stornieren Sie sie oder nehmen Sie sie mit einer Rechnungskorrektur zurück.",
  accounts_same: "Bitte wählen Sie zwei verschiedene Konten.",
  accounts_currency_differs: "Beide Konten müssen dieselbe Währung haben, denn Beträge werden nicht umgerechnet.",
  action_in_progress: "Das wird gerade bearbeitet. Bitte versuchen Sie es in einigen Minuten erneut.",
  address_area_unknown:
    "Dieses Bundesland, diese Provinz oder Region gehört nicht zum Land der Adresse. Wählen Sie einen Eintrag aus der Liste.",
  address_unknown:
    "Von diesem Konto ist weder eine E-Mail-Adresse noch eine Domain bekannt, daher lässt sich ihm kein Kunde zuordnen.",
  address_unproven:
    "Mit dieser Adresse hat sich schon jemand registriert, sie aber noch nicht bestätigt. Senden Sie von der Seite der Person einen Link zum Wählen eines Passworts; er geht an die Adresse und bestätigt sie.",
  addon_not_offered: "Diese Zusatzleistung ist für den Dienst nicht verfügbar.",
  affiliates_disabled: "Das Partnerprogramm ist geschlossen.",
  affiliate_unknown: "Dieses Konto nimmt nicht am Partnerprogramm teil.",
  affiliate_is_customer: "Für eigene Bestellungen gibt es keine Provision.",
  project_customer_linked:
    "Das Projekt hat Anfragen, Rechnungen oder abgerechnete Zeit seines Kundenkontos und kann deshalb keinem anderen Kundenkonto gehören.",
  project_other_customer: "Dies gehört zu einem anderen Kundenkonto als das Projekt.",
  project_without_tasks: "Das Projekt hat noch keine Aufgaben.",
  project_without_customer: "Das Projekt gehört noch zu keinem Kundenkonto. Wählen Sie zuerst eines.",
  ticket_without_customer: "Die Anfrage gehört zu keinem Kundenkonto. Abrechnen lässt sich nur mit einem Kunden.",
  projects_disabled: "Projekte sind ausgeschaltet.",
  work_of_others: "Was andere eingetragen haben, kann nur ändern, wer Projekte bearbeiten darf.",
  time_in_future: "Zeit lässt sich erst erfassen, wenn sie vergangen ist.",
  time_running: "Für diese Zeit läuft noch eine Zeitmessung. Beenden Sie sie zuerst.",
  amount_exceeds_balance: "Der Betrag ist höher als der Rest.",
  amount_exceeds_credit: "Der Betrag ist höher als das Guthaben des Kontos.",
  amount_not_positive: "Der Betrag muss größer als null sein.",
  attachment_refused: "Diese Datei wird nicht angenommen. Prüfen Sie Dateityp und Größe.",
  attachments_too_many: "Das sind zu viele Dateien auf einmal.",
  backup_key_missing:
    "Erstellen Sie zuerst einen Schlüssel für wsctl und hinterlegen Sie ihn beim Benutzer auf dem Server.",
  contact_not_member: "Das Konto kann nur ein Kontakt übernehmen, der die Einladung angenommen hat.",
  payer_without_address: "Rechnungen brauchen eine Adresse. Bitte geben Sie zuerst die des Kontakts ein.",
  documents_too_many: "Eine Datei kann höchstens 500 Rechnungen enthalten. Wählen Sie einen kürzeren Zeitraum.",
  text_places_wrong:
    "Ihr Text braucht dieselben Platzhalter wie der von wsctl, jeden in doppelten geschweiften Klammern, und keine anderen.",
  picture_too_large:
    "Die Datei ist zu groß. Mehr als ein Megabyte ist nicht möglich, da alle darauf warten, die eine Seite öffnen.",
  picture_unreadable: "Eine Datei dieses Typs kann hier nicht verwendet werden, oder sie ist beschädigt.",
  picture_unsafe:
    "Diese Zeichnung enthält mehr als Formen und Text, etwa ein Skript oder etwas von einer anderen Adresse. Speichern Sie sie als einfaches SVG oder als PNG.",
  auth_code_required: "Für den Transfer dieser Domain wird ihr Transfercode benötigt.",
  campaign_not_in_state: "Der Status der Kampagne lässt das nicht zu.",
  block_own_address: "Ihre eigene Adresse liegt in diesem Netz. Sie würden sich selbst aussperren.",
  books_not_set_up: "Die Konten der Buchhaltung sind noch nicht festgelegt.",
  books_rate_without_account:
    "Eine Rechnung dieses Zeitraums hat einen Steuersatz, für den kein Erlöskonto festgelegt ist.",
  cancellation_not_offered: "Dienste können hier nicht gekündigt werden. Bitte schreiben Sie uns.",
  certificate_checked: "Das Zertifikat dieses Servers muss gültig sein, daher vertraut wsctl keinem anderen.",
  credentials_wrong: "Die Adresse oder das Passwort ist falsch.",
  credit_above_maximum: "So viel Guthaben kann derzeit nicht aufgeladen werden.",
  credit_below_minimum: "So wenig Guthaben kann nicht aufgeladen werden.",
  credit_needs_order: "Guthaben kann nur mit einer aktiven Bestellung aufgeladen werden.",
  correction_exceeds_invoice: "Das ist mehr, als von der Rechnung übrig ist.",
  currency_not_offered: "Diese Währung ist nicht verfügbar.",
  currency_without_rate:
    "Der Registrar berechnet in einer Währung, für die hier kein Wechselkurs hinterlegt ist. Legen Sie sie zuerst unter „Währungen“ an.",
  cycle_not_offered: "Dieser Abrechnungszeitraum ist nicht verfügbar.",
  datev_not_set_up: "Berater- und Mandantennummer für DATEV sind noch nicht festgelegt.",
  datev_span_in_two_years: "Eine DATEV-Datei umfasst nur Tage eines Wirtschaftsjahres.",
  department_closed: "Diese Abteilung nimmt Ihre Anfrage nicht entgegen.",
  domain_extra_missing: "Die Domain hat diese Zusatzleistung nicht.",
  domain_extra_not_offered: "Diese Zusatzleistung gibt es für die Domain nicht, oder sie hat sie bereits.",
  due_too_early: "Wählen Sie heute oder einen späteren Tag, der nicht vor dem Fälligkeitsdatum auf der Rechnung liegt.",
  due_day_out_of_reach:
    "Wählen Sie einen Tag nach der nächsten Fälligkeit, höchstens einen Abrechnungszeitraum später.",
  domain_not_available: "Diese Domain kann nicht mehr registriert werden.",
  domain_not_in_state: "Der Status der Domain lässt das nicht zu.",
  domain_not_renewable:
    "Diese Domain lässt sich zurzeit nicht verlängern: Es ist noch zu früh oder schon zu spät dafür, oder sie gehört zu einem anderen Konto.",
  premium_yearly:
    "Namen, für die die Registrierungsstelle mehr verlangt, lassen sich nur für jeweils ein Jahr bestellen und verlängern.",
  domain_ascii_only:
    "Mit dieser Domainendung registrieren wir nur Namen aus den Buchstaben a bis z, Ziffern und Bindestrichen.",
  domain_language: "Nur ein Name mit anderen Buchstaben als a bis z hat eine Sprache.",
  domain_misfit: "Namen dieser Länge registrieren wir mit dieser Domainendung nicht.",
  domain_not_offered: "Wir bieten diese Domain für diese Laufzeit nicht an.",
  domain_required: "Dieses Produkt braucht einen Domainnamen.",
  download_empty: "Wählen Sie eine Datei aus, oder geben Sie die Adresse an, unter der sie liegt.",
  file_missing: "Wählen Sie eine Datei aus.",
  draft_keeps_no_line: "Mindestens eine Position muss in diesem Entwurf bleiben.",
  billable_recurs: "Das wird regelmäßig an eigenen Tagen berechnet. Bearbeiten Sie es, um das zu ändern.",
  email_not_verified: "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse.",
  gateway_disabled: "Diese Zahlungsart ist nicht verfügbar.",
  gateway_currency: "Diese Zahlungsart nimmt die Währung der Rechnung nicht an.",
  gateway_currencies:
    "Der Anbieter nimmt keine Ihrer Währungen an. Fügen Sie zuerst unter Währungen eine hinzu, die er annimmt.",
  invitation_not_open: "Für diesen Kontakt steht keine Einladung aus.",
  in_use: "Dieser Eintrag wird noch verwendet und kann nicht gelöscht werden.",
  in_progress: "Dieselbe Anfrage ist schon eingegangen und wird noch bearbeitet. Bitte fragen Sie gleich noch einmal.",
  reference_missing:
    "Etwas, das hier ausgewählt ist, gibt es nicht mehr. Bitte laden Sie die Seite neu und wählen Sie erneut.",
  invoice_covers_time:
    "Diese Rechnung gilt für einen Zeitraum eines Dienstes oder einer Domain. Bitte wählen Sie, ob dieser Zeitraum kostenfrei ist oder erneut berechnet wird.",
  invoice_not_draft: "Das geht nur mit einem Entwurf.",
  invoice_not_final: "Das ist noch keine Rechnung mit endgültiger Nummer. Bearbeiten Sie sie stattdessen.",
  invoice_not_unpaid: "Das ist nur möglich, solange die Rechnung unbezahlt ist.",
  invoice_unknown: "Die bezahlte Rechnung gibt es hier nicht.",
  handover_addon: "Eine Zusatzleistung wird mit ihrem Dienst übertragen.",
  handover_other_currency: "Beide Kundenkonten müssen dieselbe Währung haben.",
  handover_to_owner: "Dieses Kundenkonto hat das schon.",
  handover_unpaid:
    "Die Bestellung ist noch nicht bezahlt. Bitte lassen Sie die erste Rechnung bezahlen, oder stornieren Sie sie.",
  dispute_not_answerable: "Dieser Streitfall kann hier nicht beantwortet oder aufgegeben werden.",
  currency_not_published: "Die Europäische Zentralbank veröffentlicht keinen Kurs Ihrer Standardwährung.",
  invoice_on_hold:
    "Die Rechnung ist zurückgestellt, weil eine Zahlung unterwegs ist oder sie im Inkasso ist. Beenden Sie das zuerst.",
  invoice_renewal_exists: "Dafür gibt es eine unbezahlte Rechnung. Sie muss zuerst bezahlt werden.",
  invoice_sells_credit: "Einer Rechnung über Guthaben kann nichts hinzugefügt werden.",
  joint_payments_disabled: "Rechnungen können nur einzeln bezahlt werden.",
  nothing_to_invoice: "Derzeit gibt es nichts in Rechnung zu stellen.",
  link_expired: "Dieser Link ist abgelaufen oder wurde bereits verwendet.",
  entry_links_off: "Links, die jemanden anmelden, sind für dieses Konto abgeschaltet.",
  elsewhere_expired:
    "Das hat zu lange gedauert oder wurde in einem anderen Browser begonnen. Bitte versuchen Sie es noch einmal.",
  elsewhere_failed:
    "Der Dienst hat nicht bestätigt, wer Sie sind. Bitte versuchen Sie es später noch einmal oder melden Sie sich anders an.",
  captcha_incomplete:
    "hCaptcha und Turnstile brauchen den Websiteschlüssel und den geheimen Schlüssel, die Sie dort erhalten.",
  application_unknown:
    "Diese Anwendung ist hier nicht eingerichtet, oder sie möchte Sie zu einer Adresse zurückschicken, die sie nicht angegeben hat. Bitte teilen Sie uns das mit.",
  phone_pin_off: "Hier gibt es keine Telefon-PIN.",
  module_refused:
    "Das Panel, der Registrar, der Zahlungsanbieter, der Mailserver oder der Speicher hat das nicht angenommen.",
  module_settings_incomplete: "Bitte füllen Sie alle Einstellungen aus, auch die geheimen.",
  module_unavailable: "Das Panel, der Registrar, der Mailserver oder der Speicher unterstützt das nicht.",
  module_unreachable:
    "Das Panel, der Registrar, der Zahlungsanbieter, der Mailserver oder der Speicher ist nicht erreichbar. Bitte versuchen Sie es später noch einmal.",
  plugin_refused: "Eine Erweiterung lässt das nicht zu. Es wurde nichts geändert.",
  hook_not_encrypted: "Die Adresse muss mit https:// beginnen.",
  only_staff: "Das können nur wir für Sie tun. Bitte schreiben Sie uns.",
  number_given: "Diese oder eine höhere Nummer wurde bereits vergeben. Nummern steigen nur.",
  option_value_not_offered: "Eine der gewählten Optionen ist nicht verfügbar.",
  option_quantity_out_of_range: "Eine der gewählten Mengen liegt außerhalb des zulässigen Bereichs.",
  order_not_pending: "Diese Bestellung wurde bereits bearbeitet.",
  order_is_pending: "Diese Bestellung steht bereits aus.",
  order_not_paid: "Für diese Bestellung wurde nichts gezahlt, was sich zurückgeben ließe.",
  order_not_refunded:
    "Die Bestellung ist zurückgezogen und ihr Geld ist jetzt Guthaben des Kontos, aber der Zahlungsanbieter hat es nicht erstattet. Bitte erstatten Sie es auf der Seite der Zahlung.",
  order_not_withdrawn: "Nur stornierte oder als Betrug markierte Bestellungen lassen sich löschen.",
  order_labels_name_taken: "Es gibt bereits einen Bestellstatus mit diesem Namen.",
  record_needed:
    "Dieser Eintrag lässt sich nicht löschen: Er ist noch nicht beendet, oder eine gültige Rechnung bezieht sich auf ihn.",
  passkey_alone:
    "Dieser Passkey prüft nicht, wer das Gerät in der Hand hat. Bitte melden Sie sich mit Ihrem Passwort an und verwenden Sie ihn danach als zweiten Schritt.",
  passkey_missing:
    "Es wurde kein Passkey verwendet. Bitte versuchen Sie es noch einmal, oder nehmen Sie ein anderes Gerät oder einen anderen Browser.",
  passkey_refused:
    "Dieser Passkey wurde nicht angenommen. Vielleicht wurde er entfernt, oder es hat zu lange gedauert.",
  password_wrong: "Das Passwort ist falsch.",
  pay_method_removal_closed: "Nur unser Team kann ein hinterlegtes Zahlungsmittel entfernen. Bitte schreiben Sie uns.",
  gateway_not_chosen:
    "Diese Rechnung wird auf die dafür gewählte Weise bezahlt. Bitte schreiben Sie uns, um das zu ändern.",
  profile_incomplete:
    "Es fehlt eine Angabe, die wir brauchen. Bitte füllen Sie alles aus, was mit einem Stern gekennzeichnet ist.",
  profile_locked: "Einiges davon kann nur unser Team ändern. Bitte wenden Sie sich an uns.",
  password_short: "Dieses Passwort ist für diese Installation zu kurz. Bitte wählen Sie ein längeres.",
  password_leaked:
    "Dieses Passwort ist aus einem Datenleck an anderer Stelle bekannt. Solche Passwörter probieren Angreifer zuerst. Bitte wählen Sie ein anderes.",
  password_used: "Dieses Passwort haben Sie schon einmal benutzt. Bitte wählen Sie ein neues.",
  reset_closed:
    "Das Team kann hier keinen solchen Link anfordern. Wer die Administrationskonten verwaltet, kann Ihnen einen schicken.",
  payment_currency_wrong: "Die Zahlung ist nicht in der Währung der Rechnung.",
  payment_declined: "Die Zahlung wurde abgelehnt.",
  payment_by_processor: "Diese Zahlung hat der Zahlungsanbieter gemeldet. Ändern lässt sich nur Ihr Vermerk.",
  payment_in_future: "Der Tag einer Zahlung kann nicht in der Zukunft liegen.",
  payment_without_reference:
    "Geben Sie die Nummer ein, unter der die Bank oder der Zahlungsanbieter diese Zahlung führt.",
  payment_under_way: "Für diese Rechnung ist bereits eine Zahlung unterwegs.",
  payment_unknown: "Die Zahlung, zu der das gehört, steht nicht in den Büchern.",
  commission_worthless: "Von der Zahlung, für die es diese Provision gibt, ist nichts übrig.",
  payout_below_minimum: "Das Guthaben hat den Mindestbetrag für eine Auszahlung noch nicht erreicht.",
  payout_exceeds_commission: "So viel Provision kann nicht ausgezahlt werden.",
  note_not_yours: "Sie dürfen diese Notiz lesen, aber nicht ändern.",
  permission_not_yours: "Sie können nur Rechte vergeben, die Sie selbst haben.",
  not_for_assignee: "Diese Person darf es nicht sehen und kann es daher nicht übernehmen.",
  copies_not_yours: "Sie können nur Kopien von Nachrichten senden lassen, deren Inhalt Sie selbst sehen dürfen.",
  price_changed: "Der Preis hat sich inzwischen geändert. Bitte prüfen Sie ihn und bestellen Sie noch einmal.",
  price_change_outdated:
    "Seit der Prüfung hat sich etwas geändert. Prüfen Sie noch einmal, was jetzt einen anderen Preis bekäme.",
  product_not_available: "Dieses Produkt ist nicht verfügbar.",
  promotion_not_valid: "Diesen Aktionscode gibt es nicht, oder er kann nicht mehr eingelöst werden.",
  promotion_not_begun: "Dieser Aktionscode gilt noch nicht.",
  promotion_over: "Dieser Aktionscode ist abgelaufen.",
  promotion_once: "Sie haben diesen Aktionscode bereits eingelöst.",
  promotion_new_customers: "Dieser Aktionscode gilt nur für die erste Bestellung.",
  promotion_present_customers: "Dieser Aktionscode gilt nur, wenn Sie bereits einen aktiven Dienst haben.",
  promotion_other_customers: "Dieser Aktionscode ist anderen Kundenkonten vorbehalten.",
  promotion_other_domains: "Dieser Aktionscode gilt für andere Domains.",
  promotion_other_cycle: "Dieser Aktionscode gilt für einen anderen Abrechnungszeitraum.",
  promotion_other_products: "Dieser Aktionscode gilt nicht für das, was in Ihrer Bestellung ist.",
  renewal_not_offered:
    "Dieser Dienst kann jetzt nicht verlängert werden. Es ist noch zu früh, oder eine Rechnung dafür ist offen.",
  quote_accepted: "Dieses Angebot wurde angenommen und kann nicht mehr geändert werden.",
  quote_changed: "Das Angebot hat sich inzwischen geändert. Bitte lesen Sie es noch einmal, bevor Sie es annehmen.",
  quote_expired: "Dieses Angebot ist abgelaufen.",
  quote_not_open: "Dieses Angebot ist nicht mehr offen.",
  quote_not_sent: "Dieses Angebot wurde noch nicht versandt.",
  quote_without_account: "Dieses Angebot ist für jemanden ohne Konto. Ordnen Sie es zuerst einem Kundenkonto zu.",
  registrant_required: "Bitte geben Sie an, für wen die Domains registriert werden sollen.",
  email_domain_refused:
    "Mit Adressen dieses Anbieters lassen sich keine Konten anlegen. Bitte verwenden Sie eine andere E-Mail-Adresse.",
  registration_closed: "Zurzeit können keine neuen Konten angelegt werden.",
  registration_with_order: "Ein Konto entsteht hier zusammen mit einer Bestellung. Bitte wählen Sie zuerst etwas aus.",
  second_step_demanded:
    "Hier ist ein zweiter Schritt vorgeschrieben. Richten Sie einen anderen ein, bevor Sie diesen entfernen.",
  second_step_missing: "Die Anmeldung in zwei Schritten ist nicht eingerichtet.",
  service_not_active: "Der Dienst ist nicht aktiv.",
  service_not_in_state: "Der Status des Dienstes lässt das nicht zu.",
  sign_in_blocked:
    "Aus Ihrem Netz gab es zu viele Fehlversuche. Deshalb kann sich von dort im Moment niemand anmelden. Bitte versuchen Sie es später noch einmal.",
  template_unreadable:
    "Die Vorlage ist nicht lesbar: Eine Markierung wird nicht geschlossen oder schließt etwas, das nicht geöffnet wurde.",
  mail_templates_name_taken: "Eine Vorlage mit diesem Namen gibt es bereits.",
  template_variable_unknown: "Die Vorlage verwendet eine Variable, die es in dieser Nachricht nicht gibt.",
  field_answer: "Ein Feld ist nicht so ausgefüllt, wie es sein muss.",
  field_kind_kept:
    "Für dieses Feld sind Werte gespeichert, daher kann sich seine Art nicht ändern. Legen Sie stattdessen ein neues Feld an.",
  field_pattern_unreadable:
    "Das Muster ist nicht lesbar. Nötig ist ein regulärer Ausdruck in der Syntax von RE2, also ohne Rückverweise und Lookarounds, und ohne Hunderte von Wiederholungen.",
  field_unknown: "Es wurde ein Feld ausgefüllt, nach dem hier nicht gefragt wird.",
  field_not_settable: "Gesetzt werden kann nur ein Feld der Abteilung, in der die Anfrage dann ist, und kein Passwort.",
  field_setting_department:
    "Eine Regel setzt ein Feld nur, wenn sie für genau eine Abteilung gilt oder die Anfragen in eine verschiebt.",
  field_setting_kept:
    "Eine Regel oder eine geplante Aktion setzt dieses Feld auf einen Wert, der dann nicht mehr passen würde. Ändern Sie zuerst die Regel oder die Aktion.",
  placeholder_unknown:
    "Der Text enthält einen Platzhalter, den wsctl nicht kennt, etwa ein Zusatzfeld, das es nicht gibt, das ein Passwort enthält oder das nur für das Team ist.",
  fields_key_taken: "Ein anderes Feld trägt diesen Namen bereits.",
  fields_origin: "Nur ein Feld der Kundschaft kann fragen, wie sie auf Sie aufmerksam wurde.",
  fields_on_invoice: "Ein Feld von Anfragen kann nicht auf Rechnungen stehen.",
  ticket_changed:
    "Jemand hat diese Anfrage inzwischen geändert oder beantwortet. Bitte sehen Sie sich an, was neu ist, und senden Sie dann noch einmal.",
  ticket_closed_by_staff: "Nur unser Team kann diese Anfrage schließen.",
  ticket_without_message: "Eine Anfrage braucht mindestens eine Nachricht, die auch außerhalb des Teams sichtbar ist.",
  template_list_alone:
    "Die Vorlage verwendet eine Liste wie einen einzelnen Text. Setzen Sie, was zu jedem Eintrag gesagt werden soll, zwischen zwei Markierungen, etwa {{#lines}} und {{/lines}}.",
  termination_before_suspension: "Dienste können erst gelöscht werden, nachdem sie gesperrt wurden.",
  server_full: "Kein Server hat Platz für diesen Dienst.",
  totp_already_on: "Eine Authenticator-App ist bereits eingerichtet.",
  totp_wrong: "Der Code ist falsch oder wurde bereits verwendet.",
  upgrade_not_offered: "Der Dienst kann so nicht geändert werden.",
  upgrade_paid_ahead:
    "Für den Dienst ist bereits mehr bezahlt, als dieser Tarif kostet. Bitte wechseln Sie zum Ende der laufenden Periode.",
  usage_price_missing: "Bitte geben Sie den Preis jeder Stufe in Ihrer Standardwährung an.",
  work_not_fitting: "Das trifft darauf nicht zu.",
  upgrade_changes_nothing: "Der Dienst ist bereits so eingerichtet.",
  einvoice_currency: "E-Rechnungen sind nur in Währungen mit höchstens zwei Nachkommastellen möglich.",
  einvoice_second_tax:
    "E-Rechnungen können keine zweite Steuer ausweisen. Verwenden Sie eine Steuerregel mit einer Steuer, oder wählen Sie für dieses Konto nur PDF.",
  einvoice_untaxed_category: "E-Rechnungen müssen angeben, warum Positionen ohne Steuer nicht besteuert werden.",
  einvoice_seller_address: "E-Rechnungen brauchen die Adresse des Verkäufers mit Ort und Postleitzahl.",
  einvoice_buyer_address: "E-Rechnungen brauchen eine Rechnungsadresse mit Ort und Postleitzahl.",
  einvoice_seller_identity: "E-Rechnungen brauchen die USt-IdNr. des Verkäufers oder seine Nummer im Handelsregister.",
  einvoice_seller_tax_id: "E-Rechnungen mit Steuer brauchen die USt-IdNr. oder die Steuernummer des Verkäufers.",
  einvoice_untaxed_mixed: "Auf einer E-Rechnung können nicht steuerbare Positionen nicht neben anderen stehen.",
  einvoice_undelivered:
    "Der Zugangspunkt konnte die E-Rechnung nicht über Peppol zustellen. Prüfen Sie die Peppol-ID des Kontos und versuchen Sie es dann erneut.",
  einvoice_no_access_point:
    "Kein Peppol-Zugangspunkt ist in Gebrauch. Richten Sie einen unter Einrichtung → Peppol-Zugangspunkte ein und versuchen Sie es dann erneut.",
  einvoice_tax_mismatch:
    "Die Steuer dieses Dokuments entspricht nicht genau genug ihrem Satz, wie es E-Rechnungen verlangen.",
  einvoice_seller_contact:
    "XRechnung braucht eine Ansprechperson des Verkäufers mit Name, Telefonnummer und E-Mail-Adresse.",
  einvoice_buyer_reference:
    "E-Rechnungen für dieses Konto brauchen eine Käuferreferenz oder, für öffentliche Auftraggeber in Deutschland, eine Leitweg-ID.",
  einvoice_payment: "XRechnung muss angeben, wie zu zahlen ist, etwa auf welches Bankkonto.",
  einvoice_seller_peppol: "Der Verkäufer braucht eine Peppol-ID, um über Peppol zu senden.",
  einvoice_buyer_peppol: "Das Konto braucht eine Peppol-ID, um über Peppol zu empfangen.",
};

export const denial: Messages["denial"] = {
  missing: "Das gibt es nicht mehr.",
  reused:
    "Dieser Idempotency-Key kam schon mit einer anderen Anfrage. Bitte geben Sie jeder Anfrage einen eigenen Schlüssel.",
  unauthorized: {
    unknown: "Sie sind nicht oder nicht mehr angemeldet. Bitte melden Sie sich an.",
    malformed: "Dieser Schlüssel ist nicht vollständig oder nicht von hier. Bitte kopieren Sie ihn noch einmal ganz.",
    expired: "Dieser Schlüssel ist abgelaufen. Bitte erstellen Sie einen neuen.",
  },
  forbidden: {
    permission: "Dazu haben Sie keine Berechtigung.",
    owner: "Das ist nur der Person möglich, der das Konto gehört.",
    in_person: "Das kann nur jeder Mensch für sich selbst tun, kein Programm und niemand in Vertretung.",
    second_step:
      "Bitte richten Sie zuerst einen zweiten Schritt für die Anmeldung ein. Bis dahin ist nichts anderes möglich.",
    network: "Dieser Schlüssel gilt nicht in dem Netz, aus dem der Aufruf kommt.",
    read_only: "Mit diesem Schlüssel lässt sich nur lesen, und dieser Aufruf würde etwas ändern.",
    blocked:
      "Diese Website ist aus Ihrem Netz nicht erreichbar. Wenn Sie das für einen Irrtum halten, wenden Sie sich bitte an uns.",
    other_site: "Das kam von einer anderen Website. Es wurde nichts geändert.",
  },
  tooMany: (time) => `Sie haben das zu oft versucht. Bitte versuchen Sie es um ${time} erneut.`,
  unproven: "Wir konnten nicht sicherstellen, dass ein Mensch das abgeschickt hat. Bitte versuchen Sie es noch einmal.",
  unconfirmed: "Es wurde nichts geändert, weil Sie nicht bestätigt haben, dass Sie es sind.",
  broken: (code) =>
    `Bei uns ist etwas schiefgegangen. Bitte versuchen Sie es später noch einmal. Wenn Sie uns danach fragen, nennen Sie den Code ${code}.`,
};
