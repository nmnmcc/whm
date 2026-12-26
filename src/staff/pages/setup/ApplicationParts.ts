/** What staff say of a program in which people sign in with their sign-in here, and what the program is told. */
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { ApplicationInput } from "#domain/Applications";
import { addressIn, type SiteView } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export type Values = typeof ApplicationInput.Encoded;

export const ApplicationInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup: { applications: own, name } }: StaffTexts,
  form: Fields.Parts<Values>,
  back: string,
) => {
  const fields = Fields.of(h, words, form);
  return fields.form(
    fields.text(fields.cell("name"), { label: name }),
    fields.text(fields.cell("address"), { label: own.address, type: "url" }),
    fields.lines(fields.cell("returnAddresses"), {
      label: own.returnAddresses,
      hint: own.returnAddressesHint,
      rows: 3,
    }),
    fields.finish(words.messages.common.save, back),
  );
};

/** From there a program learns every other address of wsctl. */
export const discoveryIn = (site: SiteView): string => addressIn(site, "/.well-known/openid-configuration");
