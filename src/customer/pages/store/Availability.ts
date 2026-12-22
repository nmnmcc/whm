/** Looks whether a name can be registered, while it is typed. */
import { Option, Schema } from "effect";
import { Html } from "effect/ui/html";

import { WantedDomain } from "#domain/DomainIdeas";
import { Look } from "#domain/Store";

import { FindDomains } from "./Queries.ts";

export const Availability = Html.component({
  name: "Availability",
  props: Schema.Struct({ name: Schema.String, look: Look }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    found: {
      query: FindDomains,
      args: ({ props: { look, name } }) =>
        Option.getOrUndefined(
          Option.map(Schema.decodeOption(WantedDomain)(name), (wanted) => ({ query: { ...look, wanted } })),
        ),
      // Each question goes to the registrars, which answer only so many.
      debounce: "1 second",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries }) => queries.found });
