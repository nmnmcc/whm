/**
 * What NameSilo asks for the registries of some extensions, and the
 * parameters in which it is told.
 */
import { Registrar } from "@nmnmcc/wsctl/plugin";

const { text } = Registrar.Attributes;
const { Fields } = Registrar;

export const attributes: Registrar.Attributes.Attributes = {
  ".us": [text(Fields.usNexus, "usnc"), text(Fields.usPurpose, "usap")],
};
