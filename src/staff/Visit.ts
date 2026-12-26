/** Who looks at the page, what they may do, and what the installation is like. */
import { Option, Schema } from "effect";
import { Component } from "effect/ui";

import { grants, type Need } from "#domain/Permission";
import { StaffVisit } from "#domain/Site";

import { isThere, maySee } from "./Navigation.ts";
import { StaffRoute } from "./routes.ts";

export const Visit = Component.define({
  name: "Visit",
  props: StaffVisit,
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => {
    const sees = (tag: StaffRoute["_tag"]): boolean =>
      props.session !== null && maySee(props.session, tag) && isThere(props.site, tag);
    return {
      ...props,
      /** Whether they may do what needs a permission. */
      may: (needed: Need): boolean => props.session !== null && grants(props.session.permissions, needed),
      /** Whether they may open a page, so that a link to it makes sense. */
      sees,
      /** Whether they may open what is at an address of ours. The pages of customers are open to all. */
      opens: (address: string): boolean =>
        Option.match(StaffRoute.parse(address), { onNone: () => true, onSome: ({ _tag }) => sees(_tag) }),
    };
  },
}).make({ init: () => null, update: ($) => $.model });
