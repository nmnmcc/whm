/**
 * Which registrar asks what for the registries of which extensions, and the
 * parameters in which it is told. Only what the documentation of a registrar
 * describes is here.
 */
import { Array, Option, pipe, Predicate, Record } from "effect";

import type { RegistryField, RegistryValues } from "#domain/RegistryFields";
import { extensionOf, type HostName } from "#domain/Text";

import type { Asked } from "../Registrar.ts";
import * as Fields from "./Fields.ts";

/** A field, and the parameters that tell its value. */
interface Attribute {
  readonly field: RegistryField;
  readonly told: (value: string | boolean) => Readonly<Record<string, string>>;
}

type Attributes = Readonly<Record<string, ReadonlyArray<Attribute>>>;

/** A text, as it was filled in or chosen. */
const text = (field: RegistryField, parameter: string): Attribute => ({
  field,
  told: (value) => (Predicate.isString(value) ? { [parameter]: value } : {}),
});

/** A tick, in the words that the registrar has for yes and no. */
const answer = (field: RegistryField, parameter: string, yes: string, no: string): Attribute => ({
  field,
  told: (value) => ({ [parameter]: value === true ? yes : no }),
});

/** A consent, without which there is nothing to tell. */
const consent = (field: RegistryField, parameters: Readonly<Record<string, string>>): Attribute => ({
  field,
  told: (value) => (value === true ? parameters : {}),
});

// For names in the United Kingdom, Australia and Spain the parameters begin with the extension.
const british = (extension: string) => [
  text(Fields.ukLegalType, `${extension}LegalType`),
  text(Fields.ukCompanyNumber, `${extension}CompanyID`),
  text(Fields.ukRegisteredFor, `${extension}Registeredfor`),
];
const australian = (extension: string) => [
  text(Fields.auIdType(["ABN", "ACN", "RBN", "TM"]), `${extension}RegistrantIdType`),
  text(Fields.auId, `${extension}RegistrantId`),
];
const spanish = (extension: string) => [
  text(Fields.esLegalForm, `${extension}LegalFormType`),
  text(Fields.esIdType, `${extension}RegistrantIdType`),
  text(Fields.esId, `${extension}RegistrantId`),
];

export const namecheap: Attributes = {
  ".us": [
    text(Fields.usNexus, "RegistrantNexus"),
    text(Fields.usNexusCountry, "RegistrantNexusCountry"),
    text(Fields.usPurpose, "RegistrantPurpose"),
  ],
  ".eu": [
    text(Fields.euLanguage, "EUAdrLang"),
    consent(Fields.euWhoisPolicy, { EUAgreeWhoisPolicy: "YES" }),
    answer(Fields.euDeletePolicy, "EUAgreeDeletePolicy", "YES", "NO"),
  ],
  ".ca": [
    text(Fields.caLegalType, "CIRALegalType"),
    text(Fields.caWhoisDisplay, "CIRAWhoisDisplay"),
    text(Fields.caLanguage, "CIRALanguage"),
    consent(Fields.caAgreement, { CIRAAgreementVersion: "2.0", CIRAAgreementValue: "Y" }),
  ],
  ".co.uk": british("COUK"),
  ".me.uk": british("MEUK"),
  ".org.uk": british("ORGUK"),
  ".com.au": australian("COMAU"),
  ".net.au": australian("NETAU"),
  ".org.au": australian("ORGAU"),
  ".es": [
    ...spanish("ES"),
    text(Fields.esAdminIdType, "ESAdminIdType"),
    text(Fields.esAdminId, "EsAdminID"),
    answer(Fields.esAgreement, "ESAcceptAgreement", "Yes", "No"),
  ],
  ".com.es": spanish("COMES"),
  ".nom.es": spanish("NOMES"),
  ".org.es": spanish("ORGES"),
  ".de": [
    consent(Fields.deAddress, { DEConfirmAddress: "DE" }),
    answer(Fields.deDeletePolicy, "DEAgreeDelete", "Yes", "No"),
  ],
  ".fr": [
    text(Fields.frLegalType, "FRLegalType"),
    text(Fields.frBirthDate, "FRRegistrantBirthDate"),
    text(Fields.frBirthPlace, "FRRegistrantBirthplace"),
    text(Fields.frLegalId, "FRRegistrantLegalId"),
    text(Fields.frTrademark, "FRRegistrantTradeNumber"),
    text(Fields.frDuns, "FRRegistrantDunsNumber"),
    text(Fields.frLocalId, "FRRegistrantLocalId"),
    text(Fields.frJoDeclared, "FRRegistrantJoDateDec"),
    text(Fields.frJoPublished, "FRRegistrantJoDatePub"),
    text(Fields.frJoNumber, "FRRegistrantJoNumber"),
    text(Fields.frJoPage, "FRRegistrantJoPage"),
  ],
  ".nu": [text(Fields.nuId, "NUOrgNo"), text(Fields.nuVat, "NUvatNo")],
};

export const namesilo: Attributes = {
  ".us": [text(Fields.usNexus, "usnc"), text(Fields.usPurpose, "usap")],
};

/** What ResellerClub takes with the contact of the registrant. */
export const resellerclubContact: Attributes = {
  ".us": [text(Fields.usNexus, "category"), text(Fields.usPurpose, "purpose")],
};

const businessNumbers = ["ACT BN", "NSW BN", "NT BN", "QLD BN", "SA BN", "TAS BN", "VIC BN", "WA BN"] as const;

const thirdLevelAustralian: ReadonlyArray<Attribute> = Array.map(
  [
    text(Fields.auIdType(["ABN", "ACN", "ARBN", ...businessNumbers, "TM", "Other"]), "id-type"),
    text(Fields.auId, "id"),
    text(Fields.auEligibilityType, "eligibilityType"),
    text(Fields.auEligibilityName, "eligibilityName"),
    text(Fields.auRegistrantName(businessNumbers), "registrantName"),
    text(Fields.auPolicyReason, "policyReason"),
    consent(Fields.auWarranty, { isAUWarranty: "true" }),
  ],
  ({ field, told }) => ({ field: { ...field, isChangeable: false }, told }),
);

/** What it takes with the registration, and never again. */
export const resellerclubOrder: Attributes = {
  ".com.au": thirdLevelAustralian,
  ".net.au": thirdLevelAustralian,
};

const askedIn = (attributes: Attributes): Asked =>
  Record.map(attributes, (some) => Array.map(some, ({ field }) => field));

/** What each registrar asks for its extensions. */
export const askedBy = {
  namecheap: askedIn(namecheap),
  namesilo: askedIn(namesilo),
  resellerclub: askedIn({ ...resellerclubContact, ...resellerclubOrder }),
};

/** The values of a domain in the parameters of its registrar. Nothing is told of what is not known. */
export const toldOf = (attributes: Attributes, name: HostName, values: RegistryValues) =>
  Record.fromEntries(
    pipe(
      extensionOf(name),
      Option.flatMap((extension) => Record.get(attributes, extension)),
      Option.getOrElse((): ReadonlyArray<Attribute> => []),
      Array.flatMap(({ field, told }) => {
        const value = values[field.key];
        return value === undefined ? [] : Record.toEntries(told(value));
      }),
    ),
  );
