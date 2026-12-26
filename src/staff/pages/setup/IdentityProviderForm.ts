/** What a service has to be told with which customers sign in. */
import { Array, Option, Schema } from "effect";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import type { ProviderEdit } from "#domain/Identities";
import { addressIn, type SiteView } from "#domain/Site";
import { Slug } from "#domain/Text";
import { ProviderKind } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export type Values = typeof ProviderEdit.Encoded;

export const IdentityProviderInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { connections, setup: { identityProviders: own } }: StaffTexts,
  form: Fields.Parts<Values>,
  { back, isStored, site }: { readonly back: string; readonly isStored: boolean; readonly site: Pick<SiteView, "url"> },
) => {
  const { common, vocabulary } = words.messages;
  const fields = Fields.of(h, words, form);
  const { kind, slug } = form.whole.value;
  // The service wants to know it before it gives a client ID and a secret.
  const returnPath = Option.map(Schema.decodeOption(Slug)(slug), (known) =>
    CustomerRoute.SignInWith.href({ params: { slug: known } }),
  );
  return fields.form(
    // Which one it is to be has just been chosen in the list of all services.
    isStored &&
      fields.select(fields.cell("kind"), {
        label: own.kind,
        options: Array.map(ProviderKind.literals, (value) => ({ value, label: vocabulary.providerKind[value] })),
      }),
    fields.text(fields.cell("name"), { label: own.name }),
    fields.text(fields.cell("slug"), { label: own.slug }),
    Option.match(returnPath, {
      onNone: () => null,
      onSome: (path) => Facts(h, [[own.returnUrl, Copyable(h, { key: path, props: { text: addressIn(site, path) } })]]),
    }),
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
    fields.optionalDay(fields.cell("secretEndsOn"), { label: connections.endsOn }),
    fields.finish(common.save, back),
  );
};
