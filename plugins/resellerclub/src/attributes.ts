/**
 * What ResellerClub asks for the registries of some extensions, and the
 * parameters in which it is told.
 */
import { Registrar } from "@nmnmcc/wsctl/plugin";
import { Array } from "effect";

const { consent, text } = Registrar.Attributes;
const { Fields } = Registrar;

/** What it takes with the contact of the registrant. */
export const ofContact: Registrar.Attributes.Attributes = {
  ".us": [text(Fields.usNexus, "category"), text(Fields.usPurpose, "purpose")],
};

const businessNumbers = ["ACT BN", "NSW BN", "NT BN", "QLD BN", "SA BN", "TAS BN", "VIC BN", "WA BN"] as const;

const thirdLevelAustralian: ReadonlyArray<Registrar.Attributes.Attribute> = Array.map(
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
export const ofOrder: Registrar.Attributes.Attributes = {
  ".com.au": thirdLevelAustralian,
  ".net.au": thirdLevelAustralian,
};
