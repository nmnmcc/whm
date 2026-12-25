/** The people and the files of an account, for whoever writes to it. */
import { Array, Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Addressee } from "#domain/Job";
import type { Addressed } from "#domain/Mailings";
import { About } from "#domain/Message";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";

export class GetBelongings extends UiHttpApi.QueryService<GetBelongings>()("staff/GetBelongings", {
  ...queries,
  group: "mailings",
  endpoint: "belongings",
}) {}

/** Those that belong to what a mail is about, as soon as that is chosen. */
export const Belonging = Html.component({
  name: "Belonging",
  props: Schema.Struct({ about: Schema.Option(About) }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    found: {
      query: GetBelongings,
      args: ({ props: { about } }) => Option.getOrUndefined(Option.map(about, (payload) => ({ payload }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ found: p.queries.found }),
});

/** How a form tells the people of an account apart. */
export const keyOf = (one: (typeof Addressee)["Encoded"]) => (one._tag === "Owner" ? "owner" : one.id);

/** Each of them as a choice, with the address, as that is what may not work. */
export const peopleIn = ({ customers }: StaffTexts, people: ReadonlyArray<Addressed>) =>
  Array.map(people, ({ addressee, email, name }) => ({
    value: keyOf(addressee),
    label: Array.join(
      [...(name === null ? [] : [name]), email, ...(addressee._tag === "Owner" ? [customers.mailing.owner] : [])],
      " · ",
    ),
  }));
