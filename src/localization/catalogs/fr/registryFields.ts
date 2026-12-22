import type { RegistryFieldWords } from "../en/registryFields.ts";

export const registryFields: RegistryFieldWords = {
  us_nexus: {
    name: "Lien avec les États-Unis",
    description:
      "Le registre du .us n’attribue de noms de domaine qu’aux personnes et organisations qui ont un lien avec les États-Unis.",
    choices: {
      C11: "Personne de nationalité américaine",
      C12: "Personne ayant le statut de résident permanent aux États-Unis",
      C21: "Organisation constituée aux États-Unis",
      C31: "Organisation étrangère exerçant régulièrement une activité aux États-Unis",
      C32: "Organisation étrangère disposant d’un bureau ou d’un autre établissement aux États-Unis",
    },
  },
  us_nexus_country: {
    name: "Pays de l’organisation",
    description: "Le pays d’origine d’une organisation étrangère.",
  },
  us_purpose: {
    name: "Usage prévu",
    description: "À quoi sert le nom de domaine.",
    choices: {
      P1: "Activité commerciale à but lucratif",
      P2: "Organisation à but non lucratif, club, association ou organisation religieuse",
      P3: "Usage personnel",
      P4: "Enseignement",
      P5: "Administration publique",
    },
  },
  eu_whois_policy: {
    name: "Accepte que le registre transmette des données selon sa politique",
    description:
      "Le registre du .eu peut transmettre les données du titulaire sur ordre d’une autorité publique, à la demande d’un prestataire de règlement des litiges, et selon sa politique WHOIS.",
  },
  eu_delete_policy: {
    name: "Accepte les conditions de renouvellement et de suppression",
    description:
      "Sauf renouvellement automatique, le nom de domaine doit être renouvelé avant son expiration, et avant le 20 du mois où il expire. Sinon, le bureau d’enregistrement le fait supprimer.",
  },
  eu_language: {
    name: "Langue des litiges",
    description: "La langue dans laquelle se déroule un litige portant sur le nom de domaine.",
  },
  ca_legal_type: {
    name: "Statut juridique du titulaire",
    description: "La catégorie du titulaire pour CIRA, le registre du .ca.",
    choices: {
      CCO: "Société",
      CCT: "Personne de nationalité canadienne",
      RES: "Personne ayant le statut de résident permanent au Canada",
      GOV: "Gouvernement ou entité gouvernementale",
      EDU: "Établissement d’enseignement",
      ASS: "Association sans personnalité morale",
      HOP: "Hôpital",
      PRT: "Société de personnes",
      TDM: "Titulaire d’une marque",
      TRD: "Syndicat",
      PLT: "Parti politique",
      LAM: "Bibliothèque, archives ou musée",
      TRS: "Fiducie",
      ABO: "Peuples autochtones",
      INB: "Bande indienne",
      LGR: "Représentation légale",
      OMK: "Titulaire d’une marque officielle",
      MAJ: "La Couronne",
    },
  },
  ca_whois_display: {
    name: "Titulaire dans le WHOIS",
    description:
      "Seules les personnes physiques peuvent masquer leurs coordonnées. Pour tous les autres titulaires, tout est affiché.",
    choices: { Full: "Affiché en entier", Private: "Masqué" },
  },
  ca_agreement: {
    name: "Accepte la convention d’enregistrement du titulaire de CIRA",
    description: "Version 2.0. Sans elle, CIRA n’enregistre aucun nom de domaine.",
  },
  ca_language: {
    name: "Langue du titulaire",
    description: "La langue dans laquelle CIRA écrit au titulaire. À défaut, c’est l’anglais.",
  },
  uk_legal_type: {
    name: "Statut juridique du titulaire",
    description: "La catégorie du titulaire pour Nominet, le registre du .uk.",
    choices: {
      IND: "Personne physique au Royaume-Uni",
      FIND: "Personne physique hors du Royaume-Uni",
      LTD: "Société à responsabilité limitée (Ltd) au Royaume-Uni",
      PLC: "Société anonyme (PLC) au Royaume-Uni",
      PTNR: "Société de personnes au Royaume-Uni",
      LLP: "Société de personnes à responsabilité limitée (LLP) au Royaume-Uni",
      IP: "Société coopérative (Industrial and Provident Society) au Royaume-Uni",
      STRA: "Entreprise individuelle au Royaume-Uni",
      SCH: "École au Royaume-Uni",
      RCHAR: "Organisme caritatif enregistré au Royaume-Uni",
      GOV: "Organisme gouvernemental au Royaume-Uni",
      OTHER: "Autre organisation au Royaume-Uni",
      CRC: "Organisme constitué par charte royale",
      FCORP: "Société étrangère",
      STAT: "Organisme créé par la loi au Royaume-Uni",
      FOTHER: "Autre organisation étrangère",
    },
  },
  uk_company_number: {
    name: "Numéro d’immatriculation",
    description: "Le numéro sous lequel une société, une LLP ou un organisme caritatif est enregistré.",
  },
  uk_registered_for: {
    name: "Enregistré pour",
    description: "La société ou la personne à qui le nom de domaine est destiné.",
  },
  au_id_type: {
    name: "Type de justificatif d’éligibilité",
    description: "Le numéro qui montre que le titulaire a droit à ce nom de domaine.",
    choices: {
      ABN: "Numéro d’entreprise australien (ABN)",
      ACN: "Numéro de société australien (ACN)",
      ARBN: "Numéro d’organisme enregistré australien (ARBN)",
      RBN: "Numéro d’immatriculation d’entreprise",
      "ACT BN": "Numéro d’entreprise dans le Territoire de la capitale australienne",
      "NSW BN": "Numéro d’entreprise en Nouvelle-Galles du Sud",
      "NT BN": "Numéro d’entreprise dans le Territoire du Nord",
      "QLD BN": "Numéro d’entreprise dans le Queensland",
      "SA BN": "Numéro d’entreprise en Australie-Méridionale",
      "TAS BN": "Numéro d’entreprise en Tasmanie",
      "VIC BN": "Numéro d’entreprise dans l’État de Victoria",
      "WA BN": "Numéro d’entreprise en Australie-Occidentale",
      TM: "Numéro de marque",
      Other: "Autre",
    },
  },
  au_id: {
    name: "Numéro du justificatif d’éligibilité",
    description: "Le numéro du type choisi ci-dessus.",
  },
  au_policy_reason: {
    name: "Lien entre le nom de domaine et le titulaire",
    description: "",
    choices: {
      "1": "C’est le nom du titulaire ou de son entreprise, ou une abréviation ou un acronyme de ce nom",
      "2": "Il est étroitement et substantiellement lié à l’activité du titulaire",
    },
  },
  au_warranty: {
    name: "Confirme que le titulaire a droit au nom de domaine",
    description:
      "Le titulaire garantit remplir les règles d’auDA, le registre du .au, pour ce nom de domaine, et avoir fourni des informations exactes et complètes.",
  },
  au_eligibility_type: {
    name: "Type d’éligibilité",
    description: "Par une marque, ou par un numéro d’un autre type.",
    choices: {
      "Trademark Owner": "Titulaire de la marque",
      "Pending TM Owner": "Demande de marque en cours",
      Other: "Autre",
    },
  },
  au_eligibility_name: {
    name: "Titulaire de la marque",
    description: "Le nom de la société titulaire de la marque.",
  },
  au_registrant_name: {
    name: "Nom de la personne propriétaire",
    description: "La personne physique à qui appartient l’entreprise ou la marque.",
  },
  es_id_type: {
    name: "Type d’identifiant du titulaire",
    description: "",
    choices: {
      VATID: "Numéro d’identification fiscale (NIF)",
      ALIENID: "Numéro d’identité d’étranger (NIE)",
      GENERICID: "Autre pièce d’identité",
    },
  },
  es_id: {
    name: "Identifiant du titulaire",
    description: "Le numéro du document choisi ci-dessus.",
  },
  es_legal_form: {
    name: "Forme juridique du titulaire",
    description: "",
    choices: {
      Individual: "Personne physique",
      Association: "Association",
      CentralGovernmentBody: "Organe de l’administration centrale",
      CivilSociety: "Société civile",
      CommunityofOwners: "Copropriété",
      CommunityProperty: "Indivision",
      Consulate: "Consulat",
      Cooperative: "Coopérative",
      DesignationofOriginSupervisoryCouncil: "Conseil régulateur d’une appellation d’origine",
      EconomicInterestGroup: "Groupement d’intérêt économique",
      Embassy: "Ambassade",
      EntityManagingNaturalAreas: "Organisme gestionnaire d’espaces naturels",
      FarmPartnership: "Société agricole",
      Foundation: "Fondation",
      GeneralandLimitedPartnership: "Société en commandite",
      GeneralPartnership: "Société en nom collectif",
      LimitedCompany: "Société à responsabilité limitée",
      LocalAuthority: "Collectivité locale",
      LocalPublicEntity: "Établissement public local",
      MutualInsuranceCompany: "Société d’assurance mutuelle",
      NationalPublicEntity: "Établissement public national",
      OrderorReligiousInstitution: "Ordre ou institution religieuse",
      PoliticalParty: "Parti politique",
      ProfessionalAssociation: "Association professionnelle",
      PublicLawAssociation: "Association de droit public",
      PublicLimitedCompany: "Société anonyme",
      RegionalGovernmentBody: "Organe d’un gouvernement régional",
      RegionalPublicEntity: "Établissement public régional",
      SavingsBank: "Caisse d’épargne",
      SpanishOffice: "Bureau en Espagne",
      SportsAssociation: "Association sportive",
      SportsFederation: "Fédération sportive",
      TemporaryAllianceofEnterprises: "Groupement momentané d’entreprises",
      TradeUnion: "Syndicat",
      WorkerownedCompany: "Société détenue par ses salariés",
      WorkerownedLimitedCompany: "Société à responsabilité limitée détenue par ses salariés",
      Others: "Autre",
    },
  },
  es_admin_id_type: {
    name: "Type d’identifiant du contact administratif",
    description: "",
    choices: {
      NATIONALIDENTITY: "Carte d’identité espagnole (DNI)",
      ALIENID: "Numéro d’identité d’étranger (NIE)",
      GENERICID: "Autre pièce d’identité",
    },
  },
  es_admin_id: {
    name: "Identifiant du contact administratif",
    description: "Le numéro du document choisi ci-dessus.",
  },
  es_agreement: {
    name: "Accepte les conditions du registre du .es",
    description: "",
  },
  de_address: {
    name: "Le contact administratif a une adresse en Allemagne",
    description: "Le registre du .de l’exige.",
  },
  de_delete_policy: {
    name: "Accepte les conditions de renouvellement",
    description: "",
  },
  fr_legal_type: {
    name: "Statut juridique du titulaire",
    description: "",
    choices: { Individual: "Personne physique", Company: "Personne morale (société ou organisation)" },
  },
  fr_birth_date: { name: "Date de naissance", description: "Pour une personne physique." },
  fr_birth_place: { name: "Lieu de naissance", description: "Pour une personne physique." },
  fr_legal_id: {
    name: "Numéro SIREN ou SIRET",
    description: "Pour une entreprise française : 9 ou 14 chiffres.",
  },
  fr_trademark: {
    name: "Numéro de marque de l’Union européenne",
    description: "Pour une entreprise qui en possède une.",
  },
  fr_duns: {
    name: "Numéro DUNS",
    description: "Pour une entreprise dont le siège est dans l’Union européenne, tel que l’attribue Dun & Bradstreet.",
  },
  fr_local_id: {
    name: "Numéro d’entreprise local",
    description: "Pour une entreprise dotée d’un numéro d’un pays de l’Espace économique européen.",
  },
  fr_jo_declared: {
    name: "Date de déclaration",
    description: "Pour une association publiée au Journal officiel : le jour de sa déclaration, au format YYYY-MM-DD.",
  },
  fr_jo_published: {
    name: "Date de publication",
    description: "Pour une association : le jour où le Journal officiel l’a publiée, au format YYYY-MM-DD.",
  },
  fr_jo_number: {
    name: "Numéro de parution au Journal officiel",
    description: "Pour une association.",
  },
  fr_jo_page: {
    name: "Page au Journal officiel",
    description: "Pour une association : la page de l’annonce.",
  },
  nu_id: {
    name: "Numéro d’identification suédois",
    description:
      "Le numéro d’identité personnel d’une personne qui réside en Suède, ou le numéro d’organisation d’une entreprise qui y est immatriculée.",
  },
  nu_vat: {
    name: "Numéro de TVA",
    description: "Pour une organisation suédoise, si elle souhaite l’indiquer.",
  },
};
