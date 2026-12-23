/**
 * What the registries of some extensions ask beside the contacts, in the
 * values that registrars have for it. Each registrar says which of it it asks,
 * and `Attributes.ts` how it is told.
 */
import { Array, Record } from "effect";

import { FieldKey, type Requirement } from "#domain/CustomFields";
import type { RegistryField, RegistryShape } from "#domain/RegistryFields";
import type { InEach } from "#domain/Translated";
import type { RegistryFieldWords } from "#localization/catalogs/en/registryFields";
import { registryFields } from "#localization/RegistryFields";

type Key = keyof RegistryFieldWords;

const inEvery = (text: (words: RegistryFieldWords) => string): InEach<string> => Record.map(registryFields, text);

const field = (key: Key, shape: RegistryShape, required: Requirement): RegistryField => ({
  key: FieldKey.make(key),
  name: inEvery((words) => words[key].name),
  description: inEvery((words) => words[key].description),
  shape,
  required,
  isChangeable: true,
});

/** Required as soon as another field has one of these values. */
const when = (key: Key, is: Array.NonEmptyReadonlyArray<string>): Requirement => ({ when: FieldKey.make(key), is });

const line = (most: number, pattern: string | null = null): RegistryShape => ({ _tag: "Line", most, pattern });

const tick: RegistryShape = { _tag: "Tick" };

const choice = <const V extends string>(
  values: Array.NonEmptyReadonlyArray<V>,
  texts: (words: RegistryFieldWords) => Readonly<Record<V, string>>,
): RegistryShape => ({
  _tag: "Choice",
  choices: Array.map(values, (value) => ({ value, text: inEvery((words) => texts(words)[value]) })),
});

/** Languages, by the codes that a registry has for them and those of everyone else, named as each language names them. */
const languages = (codes: Array.NonEmptyReadonlyArray<readonly [value: string, language: string]>) =>
  ({
    _tag: "Choice",
    choices: Array.map(codes, ([value, language]) => ({
      value,
      text: Record.map(
        registryFields,
        (_, reader) => new Intl.DisplayNames([reader], { type: "language" }).of(language) ?? value,
      ),
    })),
  }) satisfies RegistryShape;

/** Numbers and names that registries know them by. */
const id = line(64);
const name = line(255);
const day = line(10, String.raw`\d{4}-\d{2}-\d{2}`);

export const usNexus = field(
  "us_nexus",
  choice(["C11", "C12", "C21", "C31", "C32"], (words) => words.us_nexus.choices),
  "always",
);
/** The registry of .us has foreign organizations say where they are from. */
export const usNexusCountry = field("us_nexus_country", { _tag: "Country" }, when("us_nexus", ["C31", "C32"]));
export const usPurpose = field(
  "us_purpose",
  choice(["P1", "P2", "P3", "P4", "P5"], (words) => words.us_purpose.choices),
  "always",
);

export const euWhoisPolicy = field("eu_whois_policy", tick, "always");
export const euDeletePolicy = field("eu_delete_policy", tick, "never");
export const euLanguage = field(
  "eu_language",
  languages([
    ["BG", "bg"],
    ["CS", "cs"],
    ["DS", "da"],
    ["DE", "de"],
    ["EL", "el"],
    ["EN", "en"],
    ["ES", "es"],
    ["ET", "et"],
    ["FI", "fi"],
    ["FR", "fr"],
    ["HU", "hu"],
    ["IT", "it"],
    ["LI", "lt"],
    ["LV", "lv"],
    ["MT", "mt"],
    ["NL", "nl"],
    ["PL", "pl"],
    ["PT", "pt"],
    ["RO", "ro"],
    ["SK", "sk"],
    ["SL", "sl"],
    ["SV", "sv"],
  ]),
  "never",
);

export const caLegalType = field(
  "ca_legal_type",
  choice(
    [
      "CCT",
      "RES",
      "CCO",
      "PRT",
      "TRS",
      "ASS",
      "TRD",
      "PLT",
      "EDU",
      "HOP",
      "LAM",
      "GOV",
      "TDM",
      "OMK",
      "ABO",
      "INB",
      "LGR",
      "MAJ",
    ],
    (words) => words.ca_legal_type.choices,
  ),
  "always",
);
export const caWhoisDisplay = field(
  "ca_whois_display",
  choice(["Full", "Private"], (words) => words.ca_whois_display.choices),
  "always",
);
export const caAgreement = field("ca_agreement", tick, "always");
export const caLanguage = field(
  "ca_language",
  languages([
    ["en", "en"],
    ["fr", "fr"],
  ]),
  "never",
);

export const ukLegalType = field(
  "uk_legal_type",
  choice(
    [
      "IND",
      "FIND",
      "STRA",
      "PTNR",
      "LTD",
      "PLC",
      "LLP",
      "IP",
      "RCHAR",
      "SCH",
      "GOV",
      "CRC",
      "STAT",
      "OTHER",
      "FCORP",
      "FOTHER",
    ],
    (words) => words.uk_legal_type.choices,
  ),
  "always",
);
export const ukCompanyNumber = field("uk_company_number", id, when("uk_legal_type", ["LTD", "PLC", "LLP", "RCHAR"]));
export const ukRegisteredFor = field("uk_registered_for", name, "always");

/** The kinds of number that show who may have a name below the extension, as the registrar knows them. */
export const auIdType = (kinds: Array.NonEmptyReadonlyArray<keyof RegistryFieldWords["au_id_type"]["choices"]>) =>
  field(
    "au_id_type",
    choice(kinds, (words) => words.au_id_type.choices),
    "always",
  );
export const auId = field("au_id", id, "always");
export const auPolicyReason = field(
  "au_policy_reason",
  choice(["1", "2"], (words) => words.au_policy_reason.choices),
  "always",
);
export const auWarranty = field("au_warranty", tick, "always");
export const auEligibilityType = field(
  "au_eligibility_type",
  choice(["Trademark Owner", "Pending TM Owner", "Other"], (words) => words.au_eligibility_type.choices),
  when("au_id_type", ["TM", "Other"]),
);
export const auEligibilityName = field("au_eligibility_name", name, when("au_id_type", ["TM"]));
/** Whoever stands behind a business that has its number from a state or territory, a trademark or something else. */
export const auRegistrantName = (businesses: Array.NonEmptyReadonlyArray<string>) =>
  field("au_registrant_name", name, when("au_id_type", [...businesses, "TM", "Other"]));

export const esIdType = field(
  "es_id_type",
  choice(["VATID", "ALIENID", "GENERICID"], (words) => words.es_id_type.choices),
  "always",
);
export const esId = field("es_id", id, "always");
export const esLegalForm = field(
  "es_legal_form",
  choice(
    [
      "Individual",
      "LimitedCompany",
      "PublicLimitedCompany",
      "GeneralPartnership",
      "GeneralandLimitedPartnership",
      "CivilSociety",
      "Cooperative",
      "WorkerownedCompany",
      "WorkerownedLimitedCompany",
      "EconomicInterestGroup",
      "TemporaryAllianceofEnterprises",
      "FarmPartnership",
      "MutualInsuranceCompany",
      "SavingsBank",
      "CommunityofOwners",
      "CommunityProperty",
      "Association",
      "Foundation",
      "ProfessionalAssociation",
      "PublicLawAssociation",
      "SportsAssociation",
      "SportsFederation",
      "TradeUnion",
      "PoliticalParty",
      "OrderorReligiousInstitution",
      "DesignationofOriginSupervisoryCouncil",
      "EntityManagingNaturalAreas",
      "CentralGovernmentBody",
      "RegionalGovernmentBody",
      "LocalAuthority",
      "NationalPublicEntity",
      "RegionalPublicEntity",
      "LocalPublicEntity",
      "Embassy",
      "Consulate",
      "SpanishOffice",
      "Others",
    ],
    (words) => words.es_legal_form.choices,
  ),
  "always",
);
export const esAdminIdType = field(
  "es_admin_id_type",
  choice(["NATIONALIDENTITY", "ALIENID", "GENERICID"], (words) => words.es_admin_id_type.choices),
  "always",
);
export const esAdminId = field("es_admin_id", id, "always");
export const esAgreement = field("es_agreement", tick, "never");

export const deAddress = field("de_address", tick, "always");
export const deDeletePolicy = field("de_delete_policy", tick, "never");

export const frLegalType = field(
  "fr_legal_type",
  choice(["Individual", "Company"], (words) => words.fr_legal_type.choices),
  "always",
);
const ofIndividuals = when("fr_legal_type", ["Individual"]);
export const frBirthDate = field("fr_birth_date", line(50), ofIndividuals);
export const frBirthPlace = field("fr_birth_place", name, ofIndividuals);
// A company has one of these numbers, and the registrar says nothing of which.
export const frLegalId = field("fr_legal_id", line(14, String.raw`\d{9}|\d{14}`), "never");
export const frTrademark = field("fr_trademark", id, "never");
export const frDuns = field("fr_duns", line(9, String.raw`\d{9}`), "never");
export const frLocalId = field("fr_local_id", id, "never");
export const frJoDeclared = field("fr_jo_declared", day, "never");
export const frJoPublished = field("fr_jo_published", day, "never");
export const frJoNumber = field("fr_jo_number", id, "never");
export const frJoPage = field("fr_jo_page", id, "never");

export const nuId = field("nu_id", id, "always");
export const nuVat = field("nu_vat", id, "never");
