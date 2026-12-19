/**
 * The words for the reader of the page. A component that shows any reads them
 * here, so that none comes from elsewhere than a catalog.
 */
import { Predicate, Schema } from "effect";
import { Component } from "effect/ui";

import { Reading, SiteView } from "#domain/Site";
import type { SharedMessages } from "#localization/Messages";
import * as Reader from "#localization/Words";

/** Messages are functions and never travel with a page: the server and the browser each load the catalog. */
export const catalog = <Messages>() => Schema.declare((value): value is Messages => Predicate.isObject(value));

/** What a component reads of `Words`. */
export type Wording = Reader.Words<SharedMessages>;

export const Words = Component.define({
  name: "Words",
  props: Schema.Struct({ site: SiteView, reading: Reading, messages: catalog<SharedMessages>() }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props: { messages, reading, site } }) => Reader.make(reading, site, messages),
}).make({ init: () => null, update: ($) => $.model });
