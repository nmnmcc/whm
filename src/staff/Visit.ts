/** Who looks at the page, what they may do, and what the installation is like. */
import { Schema } from "effect";
import { Component } from "effect/ui";

import { grants } from "#domain/Access";
import { StaffVisit } from "#domain/Site";
import type { Permission } from "#domain/Vocabulary";

import { isThere, maySee } from "./Navigation.ts";
import type { StaffRoute } from "./routes.ts";

export const Visit = Component.define({
  name: "Visit",
  props: StaffVisit,
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => ({
    ...props,
    /** Whether they may do what needs a permission. */
    may: (needed: Permission): boolean => props.session !== null && grants(props.session.permissions, needed),
    /** Whether they may open a page, so that a link to it makes sense. */
    sees: (tag: StaffRoute["_tag"]): boolean =>
      props.session !== null && maySee(props.session, tag) && isThere(props.site, tag),
  }),
}).make({ init: () => null, update: ($) => $.model });
