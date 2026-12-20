/** The field for how the customer likes to pay for a service or a domain. */
import { Array } from "effect";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { GatewayName } from "#domain/Modules";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

export const WayField = <M, Whole extends object>(
  words: Wording,
  { sales }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<GatewayName | null, Whole>,
) =>
  fields.optionalSelect(cell, {
    label: sales.way,
    hint: sales.wayHint,
    none: sales.anyWay,
    options: Array.map(GatewayName.literals, (value) => ({ value, label: moduleName(value, words.messages) })),
  });
