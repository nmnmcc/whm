/** Who looks at the page, and what the installation is like. */
import { Schema } from "effect";
import { Component } from "effect/ui";

import { CustomerVisit } from "#domain/Site";

export const Visit = Component.define({
  name: "Visit",
  props: CustomerVisit,
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props,
}).make({ init: () => null, update: ($) => $.model });
