/**
 * What Namecheap asks for the registries of some extensions, and the
 * parameters in which it is told. Only what its documentation describes is here.
 */
import { Registrar } from "@nmnmcc/wsctl/plugin";

const { answer, consent, text } = Registrar.Attributes;
const { Fields } = Registrar;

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

export const attributes: Registrar.Attributes.Attributes = {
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
