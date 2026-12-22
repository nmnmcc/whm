import type { RegistryFieldWords } from "../en/registryFields.ts";

export const registryFields: RegistryFieldWords = {
  us_nexus: {
    name: "Bezug zu den Vereinigten Staaten",
    description:
      "Die Registrierungsstelle von .us vergibt Domains nur an Personen und Organisationen mit Bezug zu den Vereinigten Staaten.",
    choices: {
      C11: "Person mit Staatsangehörigkeit der Vereinigten Staaten",
      C12: "Person mit dauerhaftem Aufenthaltsrecht in den Vereinigten Staaten",
      C21: "In den Vereinigten Staaten gegründete Organisation",
      C31: "Ausländische Organisation, die regelmäßig in den Vereinigten Staaten geschäftlich tätig ist",
      C32: "Ausländische Organisation mit Büro oder anderer Niederlassung in den Vereinigten Staaten",
    },
  },
  us_nexus_country: {
    name: "Land der Organisation",
    description: "Woher eine ausländische Organisation stammt.",
  },
  us_purpose: {
    name: "Verwendungszweck",
    description: "Wofür die Domain bestimmt ist.",
    choices: {
      P1: "Gewinnorientiertes Unternehmen",
      P2: "Gemeinnützige Organisation, Verein, Verband oder religiöse Organisation",
      P3: "Private Nutzung",
      P4: "Bildung",
      P5: "Staatliche Stelle",
    },
  },
  eu_whois_policy: {
    name: "Stimmt der Weitergabe von Daten nach den Richtlinien der Registrierungsstelle zu",
    description:
      "Die Registrierungsstelle von .eu darf die Daten des Domaininhabers weitergeben, wenn eine Behörde es anordnet, wenn eine Streitbeilegungsstelle sie anfordert und wie es ihre WHOIS-Richtlinie vorsieht.",
  },
  eu_delete_policy: {
    name: "Stimmt den Bedingungen für Verlängerung und Löschung zu",
    description:
      "Sofern sie nicht automatisch verlängert wird, muss die Domain vor ihrem Ablauf verlängert werden, und zwar vor dem 20. des Monats, in dem sie abläuft. Sonst lässt der Registrar sie löschen.",
  },
  eu_language: {
    name: "Sprache bei Streitigkeiten",
    description: "Die Sprache, in der ein Streit um die Domain verhandelt wird.",
  },
  ca_legal_type: {
    name: "Rechtsform des Domaininhabers",
    description: "Als was CIRA, die Registrierungsstelle von .ca, den Domaininhaber einordnet.",
    choices: {
      CCO: "Körperschaft",
      CCT: "Person mit kanadischer Staatsangehörigkeit",
      RES: "Person mit dauerhaftem Aufenthaltsrecht in Kanada",
      GOV: "Regierung oder staatliche Stelle",
      EDU: "Bildungseinrichtung",
      ASS: "Nicht eingetragener Verein",
      HOP: "Krankenhaus",
      PRT: "Personengesellschaft",
      TDM: "Inhaberschaft einer Marke",
      TRD: "Gewerkschaft",
      PLT: "Politische Partei",
      LAM: "Bibliothek, Archiv oder Museum",
      TRS: "Trust",
      ABO: "Indigene Völker",
      INB: "Indian Band",
      LGR: "Gesetzliche Vertretung",
      OMK: "Inhaberschaft einer amtlichen Marke",
      MAJ: "Die Krone",
    },
  },
  ca_whois_display: {
    name: "Domaininhaber im WHOIS",
    description:
      "Nur bei Privatpersonen können die Angaben verborgen bleiben. Alle anderen werden vollständig angezeigt.",
    choices: { Full: "Vollständig angezeigt", Private: "Verborgen" },
  },
  ca_agreement: {
    name: "Stimmt der Vereinbarung von CIRA für Domaininhaber zu",
    description: "Version 2.0. Ohne sie registriert CIRA keine Domain.",
  },
  ca_language: {
    name: "Sprache des Domaininhabers",
    description: "Die Sprache, in der CIRA dem Domaininhaber schreibt. Ohne Angabe ist es Englisch.",
  },
  uk_legal_type: {
    name: "Rechtsform des Domaininhabers",
    description: "Als was Nominet, die Registrierungsstelle von .uk, den Domaininhaber einordnet.",
    choices: {
      IND: "Privatperson im Vereinigten Königreich",
      FIND: "Privatperson außerhalb des Vereinigten Königreichs",
      LTD: "Gesellschaft mit beschränkter Haftung (Ltd) im Vereinigten Königreich",
      PLC: "Aktiengesellschaft (PLC) im Vereinigten Königreich",
      PTNR: "Personengesellschaft im Vereinigten Königreich",
      LLP: "Partnerschaft mit beschränkter Haftung (LLP) im Vereinigten Königreich",
      IP: "Genossenschaft (Industrial and Provident Society) im Vereinigten Königreich",
      STRA: "Einzelunternehmen im Vereinigten Königreich",
      SCH: "Schule im Vereinigten Königreich",
      RCHAR: "Eingetragene Wohltätigkeitsorganisation im Vereinigten Königreich",
      GOV: "Behörde im Vereinigten Königreich",
      OTHER: "Andere Organisation im Vereinigten Königreich",
      CRC: "Durch Royal Charter gegründete Körperschaft",
      FCORP: "Ausländisches Unternehmen",
      STAT: "Durch Gesetz errichtete Körperschaft im Vereinigten Königreich",
      FOTHER: "Andere ausländische Organisation",
    },
  },
  uk_company_number: {
    name: "Registernummer",
    description:
      "Die Nummer, unter der ein Unternehmen, eine LLP oder eine Wohltätigkeitsorganisation eingetragen ist.",
  },
  uk_registered_for: {
    name: "Registriert für",
    description: "Das Unternehmen oder die Person, für die die Domain bestimmt ist.",
  },
  au_id_type: {
    name: "Art des Berechtigungsnachweises",
    description: "Die Nummer, die belegt, dass die Domain diesem Domaininhaber zusteht.",
    choices: {
      ABN: "Australische Unternehmensnummer (ABN)",
      ACN: "Australische Gesellschaftsnummer (ACN)",
      ARBN: "Australische Registernummer für Körperschaften (ARBN)",
      RBN: "Unternehmensregisternummer",
      "ACT BN": "Unternehmensnummer im Australischen Hauptstadtterritorium",
      "NSW BN": "Unternehmensnummer in New South Wales",
      "NT BN": "Unternehmensnummer im Northern Territory",
      "QLD BN": "Unternehmensnummer in Queensland",
      "SA BN": "Unternehmensnummer in Südaustralien",
      "TAS BN": "Unternehmensnummer in Tasmanien",
      "VIC BN": "Unternehmensnummer in Victoria",
      "WA BN": "Unternehmensnummer in Westaustralien",
      TM: "Markennummer",
      Other: "Andere",
    },
  },
  au_id: {
    name: "Nummer des Berechtigungsnachweises",
    description: "Die Nummer der oben gewählten Art.",
  },
  au_policy_reason: {
    name: "Bezug der Domain zum Domaininhaber",
    description: "",
    choices: {
      "1": "Sie ist der Name des Domaininhabers oder des eigenen Unternehmens, eine Abkürzung oder ein Akronym davon",
      "2": "Sie ist eng und wesentlich mit der Tätigkeit des Domaininhabers verbunden",
    },
  },
  au_warranty: {
    name: "Bestätigt die Berechtigung für die Domain",
    description:
      "Der Domaininhaber sichert zu, die Regeln von auDA, der Registrierungsstelle von .au, für diese Domain zu erfüllen und wahre und vollständige Angaben gemacht zu haben.",
  },
  au_eligibility_type: {
    name: "Art der Berechtigung",
    description: "Durch eine Marke oder durch eine Nummer anderer Art.",
    choices: {
      "Trademark Owner": "Eingetragene Marke",
      "Pending TM Owner": "Angemeldete Marke",
      Other: "Andere",
    },
  },
  au_eligibility_name: {
    name: "Unternehmen, dem die Marke gehört",
    description: "Der Name dieses Unternehmens.",
  },
  au_registrant_name: {
    name: "Name der Person, der es gehört",
    description: "Die Privatperson, der das Unternehmen oder die Marke gehört.",
  },
  es_id_type: {
    name: "Art der Identifikationsnummer des Domaininhabers",
    description: "",
    choices: {
      VATID: "Steuer-Identifikationsnummer (NIF)",
      ALIENID: "Identifikationsnummer für ausländische Personen (NIE)",
      GENERICID: "Anderes Ausweisdokument",
    },
  },
  es_id: {
    name: "Identifikationsnummer des Domaininhabers",
    description: "Die Nummer des oben gewählten Dokuments.",
  },
  es_legal_form: {
    name: "Rechtsform des Domaininhabers",
    description: "",
    choices: {
      Individual: "Privatperson",
      Association: "Verein",
      CentralGovernmentBody: "Stelle der Zentralregierung",
      CivilSociety: "Gesellschaft bürgerlichen Rechts",
      CommunityofOwners: "Eigentümergemeinschaft",
      CommunityProperty: "Bruchteilsgemeinschaft (Comunidad de bienes)",
      Consulate: "Konsulat",
      Cooperative: "Genossenschaft",
      DesignationofOriginSupervisoryCouncil: "Kontrollrat einer geschützten Ursprungsbezeichnung",
      EconomicInterestGroup: "Wirtschaftliche Interessenvereinigung",
      Embassy: "Botschaft",
      EntityManagingNaturalAreas: "Verwaltung von Naturgebieten",
      FarmPartnership: "Landwirtschaftliche Gesellschaft",
      Foundation: "Stiftung",
      GeneralandLimitedPartnership: "Kommanditgesellschaft",
      GeneralPartnership: "Offene Handelsgesellschaft",
      LimitedCompany: "Gesellschaft mit beschränkter Haftung",
      LocalAuthority: "Kommunale Gebietskörperschaft",
      LocalPublicEntity: "Lokale öffentliche Einrichtung",
      MutualInsuranceCompany: "Versicherungsverein auf Gegenseitigkeit",
      NationalPublicEntity: "Nationale öffentliche Einrichtung",
      OrderorReligiousInstitution: "Religiöser Orden oder religiöse Einrichtung",
      PoliticalParty: "Politische Partei",
      ProfessionalAssociation: "Berufsverband",
      PublicLawAssociation: "Vereinigung des öffentlichen Rechts",
      PublicLimitedCompany: "Aktiengesellschaft",
      RegionalGovernmentBody: "Stelle einer Regionalregierung",
      RegionalPublicEntity: "Regionale öffentliche Einrichtung",
      SavingsBank: "Sparkasse",
      SpanishOffice: "Niederlassung in Spanien",
      SportsAssociation: "Sportverein",
      SportsFederation: "Sportverband",
      TemporaryAllianceofEnterprises: "Arbeitsgemeinschaft von Unternehmen",
      TradeUnion: "Gewerkschaft",
      WorkerownedCompany: "Belegschaftseigene Gesellschaft",
      WorkerownedLimitedCompany: "Belegschaftseigene Gesellschaft mit beschränkter Haftung",
      Others: "Andere",
    },
  },
  es_admin_id_type: {
    name: "Art der Identifikationsnummer des administrativen Kontakts",
    description: "",
    choices: {
      NATIONALIDENTITY: "Spanischer Personalausweis (DNI)",
      ALIENID: "Identifikationsnummer für ausländische Personen (NIE)",
      GENERICID: "Anderes Ausweisdokument",
    },
  },
  es_admin_id: {
    name: "Identifikationsnummer des administrativen Kontakts",
    description: "Die Nummer des oben gewählten Dokuments.",
  },
  es_agreement: {
    name: "Stimmt den Bedingungen der Registrierungsstelle von .es zu",
    description: "",
  },
  de_address: {
    name: "Der administrative Kontakt hat eine Anschrift in Deutschland",
    description: "Die Registrierungsstelle von .de verlangt das.",
  },
  de_delete_policy: {
    name: "Stimmt den Bedingungen für die Verlängerung zu",
    description: "",
  },
  fr_legal_type: {
    name: "Rechtsform des Domaininhabers",
    description: "",
    choices: { Individual: "Privatperson", Company: "Unternehmen oder Organisation" },
  },
  fr_birth_date: { name: "Geburtsdatum", description: "Bei Privatpersonen." },
  fr_birth_place: { name: "Geburtsort", description: "Bei Privatpersonen." },
  fr_legal_id: {
    name: "SIREN- oder SIRET-Nummer",
    description: "Bei französischen Unternehmen: 9 oder 14 Ziffern.",
  },
  fr_trademark: {
    name: "Nummer einer Unionsmarke",
    description: "Bei Unternehmen, die eine haben.",
  },
  fr_duns: {
    name: "DUNS-Nummer",
    description: "Bei Unternehmen mit Hauptsitz in der Europäischen Union, wie Dun & Bradstreet sie vergibt.",
  },
  fr_local_id: {
    name: "Lokale Unternehmensnummer",
    description: "Bei Unternehmen mit einer Nummer aus einem Land des Europäischen Wirtschaftsraums.",
  },
  fr_jo_declared: {
    name: "Angemeldet am",
    description: "Bei Vereinen im Journal officiel: der Tag ihrer Anmeldung, im Format YYYY-MM-DD.",
  },
  fr_jo_published: {
    name: "Veröffentlicht am",
    description: "Bei Vereinen: der Tag, an dem das Journal officiel sie veröffentlicht hat, im Format YYYY-MM-DD.",
  },
  fr_jo_number: {
    name: "Ausgabe des Journal officiel",
    description: "Bei Vereinen.",
  },
  fr_jo_page: {
    name: "Seite im Journal officiel",
    description: "Bei Vereinen: die Seite der Bekanntmachung.",
  },
  nu_id: {
    name: "Schwedische Identifikationsnummer",
    description:
      "Die Personennummer einer Person, die in Schweden lebt, oder die Organisationsnummer eines dort eingetragenen Unternehmens.",
  },
  nu_vat: {
    name: "USt-IdNr.",
    description: "Bei schwedischen Organisationen, wenn sie sie angeben möchten.",
  },
};
