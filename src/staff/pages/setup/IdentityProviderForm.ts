/** What a service has to be told with which customers sign in. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { ProviderEdit } from "#domain/Identities";
import { ProviderKind } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export type Values = typeof ProviderEdit.Encoded;

export const IdentityProviderInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup: { identityProviders: own } }: StaffTexts,
  form: Fields.Parts<Values>,
  { back, isStored }: { readonly back: string; readonly isStored: boolean },
) => {
  const { common, vocabulary } = words.messages;
  const fields = Fields.of(h, words, form);
  const { kind } = form.whole.value;
  return fields.form(
    fields.select(fields.cell("kind"), {
      label: own.kind,
      options: Array.map(ProviderKind.literals, (value) => ({ value, label: vocabulary.providerKind[value] })),
    }),
    fields.text(fields.cell("name"), { label: own.name }),
    fields.text(fields.cell("slug"), { label: own.slug }),
    kind !== "google" &&
      kind !== "github" &&
      fields.optionalText(fields.cell("issuer"), {
        label: own.issuer,
        hint: kind === "microsoft" ? own.directoryHint : own.issuerHint,
        isDemanded: kind === "oidc",
        type: "url",
      }),
    fields.text(fields.cell("clientId"), { label: own.clientId }),
    fields.secret(fields.cell("secret"), { label: own.secret, isStored }),
    fields.checkbox(fields.cell("enabled"), { label: own.enabled }),
    fields.finish(common.save, back),
  );
};
