/**
 * What whoever looks at a page may do on it. Its forms and buttons read that
 * here and are not offered where the server would refuse them, so that no
 * page has to think of it.
 */
import { Schema } from "effect";
import { Component } from "effect/ui";

import { grants, Need, Permission } from "#domain/Permission";

export const Rights = Component.define({
  name: "Rights",
  props: Schema.Struct({
    /** What the role of an administrator grants. Without it, whoever gets to a page may do all that it offers. */
    granted: Schema.optionalKey(Schema.Array(Permission)),
    /** What the forms and buttons of the page need, unless they say something else. */
    usual: Schema.optionalKey(Schema.NullOr(Need)),
    /** Whether they only look for now. What changes something is seen then, and cannot be pressed. */
    looksOnly: Schema.optionalKey(Schema.Boolean),
  }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props: { granted, looksOnly = false, usual = null } }) => ({
    looksOnly,
    may: (needed: Need | null = usual): boolean => granted === undefined || needed === null || grants(granted, needed),
  }),
}).make({ init: () => null, update: ($) => $.model });
