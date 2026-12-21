/**
 * What wsctl's own registrars ask for the registries of some extensions, by
 * the keys of their fields. Only the server reads them, as forms get the texts
 * of each field with it.
 */
export const registryFields = {
  us_nexus: {
    name: "Connection to the United States",
    description: "The registry of .us gives names only to those who are connected to the United States.",
    choices: {
      C11: "Citizen of the United States",
      C12: "Permanent resident of the United States",
      C21: "Organization formed in the United States",
      C31: "Foreign organization that regularly does business in the United States",
      C32: "Foreign organization with an office or other facility in the United States",
    },
  },
  us_nexus_country: {
    name: "Country of the organization",
    description: "Where a foreign organization comes from.",
  },
  us_purpose: {
    name: "Intended use",
    description: "What the domain is for.",
    choices: {
      P1: "Business for profit",
      P2: "Non-profit organization, club, association or religious organization",
      P3: "Personal use",
      P4: "Education",
      P5: "Government",
    },
  },
  eu_whois_policy: {
    name: "Agrees that the registry passes on data as its policy says",
    description:
      "The registry of .eu may pass on the data of the registrant when a public authority orders it, when a provider of dispute resolution asks for it, and as its WHOIS policy says.",
  },
  eu_delete_policy: {
    name: "Agrees to the terms of renewal and deletion",
    description:
      "Unless it is renewed automatically, the domain has to be renewed before it expires, and before the 20th of the month in which it expires. Otherwise the registrar has it deleted.",
  },
  eu_language: {
    name: "Language of disputes",
    description: "The language in which a dispute about the domain is held.",
  },
  ca_legal_type: {
    name: "Legal type of the registrant",
    description: "Who the registrant is for CIRA, the registry of .ca.",
    choices: {
      CCO: "Corporation",
      CCT: "Canadian citizen",
      RES: "Permanent resident of Canada",
      GOV: "Government or government entity",
      EDU: "Educational institution",
      ASS: "Unincorporated association",
      HOP: "Hospital",
      PRT: "Partnership",
      TDM: "Owner of a trademark",
      TRD: "Trade union",
      PLT: "Political party",
      LAM: "Library, archive or museum",
      TRS: "Trust",
      ABO: "Aboriginal peoples",
      INB: "Indian band",
      LGR: "Legal representative",
      OMK: "Owner of an official mark",
      MAJ: "The Crown",
    },
  },
  ca_whois_display: {
    name: "Registrant in the WHOIS",
    description: "Only individuals can keep their details private. Everyone else is shown in full.",
    choices: { Full: "Shown in full", Private: "Kept private" },
  },
  ca_agreement: {
    name: "Agrees to the CIRA Registrant Agreement",
    description: "Version 2.0. CIRA registers no name without it.",
  },
  ca_language: {
    name: "Language of the registrant",
    description: "The language in which CIRA writes to the registrant. Without one it is English.",
  },
  uk_legal_type: {
    name: "Legal type of the registrant",
    description: "Who the registrant is for Nominet, the registry of .uk.",
    choices: {
      IND: "Individual in the United Kingdom",
      FIND: "Individual outside the United Kingdom",
      LTD: "Limited company in the United Kingdom",
      PLC: "Public limited company in the United Kingdom",
      PTNR: "Partnership in the United Kingdom",
      LLP: "Limited liability partnership in the United Kingdom",
      IP: "Industrial and provident society in the United Kingdom",
      STRA: "Sole trader in the United Kingdom",
      SCH: "School in the United Kingdom",
      RCHAR: "Registered charity in the United Kingdom",
      GOV: "Government body in the United Kingdom",
      OTHER: "Other organization in the United Kingdom",
      CRC: "Corporation by Royal Charter",
      FCORP: "Foreign company",
      STAT: "Statutory body in the United Kingdom",
      FOTHER: "Other foreign organization",
    },
  },
  uk_company_number: {
    name: "Company number",
    description: "The number under which a company, a limited liability partnership or a charity is registered.",
  },
  uk_registered_for: {
    name: "Registered for",
    description: "The company or the person that the domain is for.",
  },
  au_id_type: {
    name: "Kind of eligibility ID",
    description: "The number that shows that the registrant may have the name.",
    choices: {
      ABN: "Australian Business Number (ABN)",
      ACN: "Australian Company Number (ACN)",
      ARBN: "Australian Registered Body Number (ARBN)",
      RBN: "Business registration number",
      "ACT BN": "Business number in the Australian Capital Territory",
      "NSW BN": "Business number in New South Wales",
      "NT BN": "Business number in the Northern Territory",
      "QLD BN": "Business number in Queensland",
      "SA BN": "Business number in South Australia",
      "TAS BN": "Business number in Tasmania",
      "VIC BN": "Business number in Victoria",
      "WA BN": "Business number in Western Australia",
      TM: "Trademark number",
      Other: "Other",
    },
  },
  au_id: {
    name: "Eligibility ID",
    description: "The number of the kind chosen above.",
  },
  au_policy_reason: {
    name: "How the name belongs to the registrant",
    description: "",
    choices: {
      "1": "It is the name of the registrant or of its business, an abbreviation or an acronym of it",
      "2": "It is closely and substantially connected to what the registrant does",
    },
  },
  au_warranty: {
    name: "Confirms that the registrant may have the name",
    description:
      "The registrant warrants that they meet the rules of auDA, the registry of .au, for this name, and that what they have told is true and complete.",
  },
  au_eligibility_type: {
    name: "Kind of eligibility",
    description: "For a trademark, or for an ID of another kind.",
    choices: {
      "Trademark Owner": "Owner of the trademark",
      "Pending TM Owner": "Applicant for the trademark",
      Other: "Other",
    },
  },
  au_eligibility_name: {
    name: "Owner of the trademark",
    description: "The name of the company that owns the trademark.",
  },
  au_registrant_name: {
    name: "Name of the proprietor",
    description: "The individual who owns the business or the trademark.",
  },
  es_id_type: {
    name: "Kind of ID of the registrant",
    description: "",
    choices: {
      VATID: "Tax identification number (NIF)",
      ALIENID: "Foreigner identity number (NIE)",
      GENERICID: "Other identity document",
    },
  },
  es_id: {
    name: "ID of the registrant",
    description: "The number of the document chosen above.",
  },
  es_legal_form: {
    name: "Legal form of the registrant",
    description: "",
    choices: {
      Individual: "Individual",
      Association: "Association",
      CentralGovernmentBody: "Body of the central government",
      CivilSociety: "Civil partnership",
      CommunityofOwners: "Community of owners",
      CommunityProperty: "Community of property",
      Consulate: "Consulate",
      Cooperative: "Cooperative",
      DesignationofOriginSupervisoryCouncil: "Regulatory council of a designation of origin",
      EconomicInterestGroup: "Economic interest grouping",
      Embassy: "Embassy",
      EntityManagingNaturalAreas: "Body that manages natural areas",
      FarmPartnership: "Farm partnership",
      Foundation: "Foundation",
      GeneralandLimitedPartnership: "Limited partnership",
      GeneralPartnership: "General partnership",
      LimitedCompany: "Limited company",
      LocalAuthority: "Local authority",
      LocalPublicEntity: "Local public body",
      MutualInsuranceCompany: "Mutual insurance company",
      NationalPublicEntity: "National public body",
      OrderorReligiousInstitution: "Religious order or institution",
      PoliticalParty: "Political party",
      ProfessionalAssociation: "Professional association",
      PublicLawAssociation: "Association under public law",
      PublicLimitedCompany: "Public limited company",
      RegionalGovernmentBody: "Body of a regional government",
      RegionalPublicEntity: "Regional public body",
      SavingsBank: "Savings bank",
      SpanishOffice: "Spanish office",
      SportsAssociation: "Sports association",
      SportsFederation: "Sports federation",
      TemporaryAllianceofEnterprises: "Temporary joint venture",
      TradeUnion: "Trade union",
      WorkerownedCompany: "Worker-owned company",
      WorkerownedLimitedCompany: "Worker-owned limited company",
      Others: "Other",
    },
  },
  es_admin_id_type: {
    name: "Kind of ID of the administrative contact",
    description: "",
    choices: {
      NATIONALIDENTITY: "Spanish identity card (DNI)",
      ALIENID: "Foreigner identity number (NIE)",
      GENERICID: "Other identity document",
    },
  },
  es_admin_id: {
    name: "ID of the administrative contact",
    description: "The number of the document chosen above.",
  },
  es_agreement: {
    name: "Agrees to the terms of the registry of .es",
    description: "",
  },
  de_address: {
    name: "The administrative contact has an address in Germany",
    description: "The registry of .de asks for it.",
  },
  de_delete_policy: {
    name: "Agrees to the terms of renewal",
    description: "",
  },
  fr_legal_type: {
    name: "Legal type of the registrant",
    description: "",
    choices: { Individual: "Individual", Company: "Company or organization" },
  },
  fr_birth_date: { name: "Date of birth", description: "Of an individual." },
  fr_birth_place: { name: "Place of birth", description: "Of an individual." },
  fr_legal_id: {
    name: "SIREN or SIRET number",
    description: "Of a French company: 9 digits, or 14.",
  },
  fr_trademark: {
    name: "Number of a European trademark",
    description: "Of a company that has one.",
  },
  fr_duns: {
    name: "DUNS number",
    description: "Of a company with its head office in the European Union, as Dun & Bradstreet gives it.",
  },
  fr_local_id: {
    name: "Local company number",
    description: "Of a company with a number of a country in the European Economic Area.",
  },
  fr_jo_declared: {
    name: "Declared on",
    description: "For an association in the Journal officiel: the day of its declaration, as YYYY-MM-DD.",
  },
  fr_jo_published: {
    name: "Published on",
    description: "For an association: the day on which the Journal officiel published it, as YYYY-MM-DD.",
  },
  fr_jo_number: {
    name: "Number of the Journal officiel",
    description: "For an association.",
  },
  fr_jo_page: {
    name: "Page in the Journal officiel",
    description: "For an association: the page of the announcement.",
  },
  nu_id: {
    name: "Swedish ID number",
    description:
      "The personal identity number of someone who lives in Sweden, or the organization number of a company registered there.",
  },
  nu_vat: {
    name: "VAT number",
    description: "Of a Swedish organization, if it wants to give it.",
  },
};

export type RegistryFieldWords = typeof registryFields;
