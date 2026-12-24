/** The terms of the operator, which whoever orders accepts, unless there are none. */
import { Schema } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { expects } from "#domain/Problem";

const isTrue = (value: boolean): boolean => value;

/** Whether they are accepted, without which nothing is sent. */
export const Agreed = Schema.Boolean.check(Schema.makeFilter(isTrue, expects("terms_accepted")));

export const Terms = <M, C extends View.Children<M>[number]>(
  h: Html.H<M>,
  { box, label, url }: { readonly url: string; readonly label: string; /** The box to tick. */ readonly box: C },
) => h.div.class("stack").children(box, h.p(h.a.attrs({ href: url, target: "_blank" }).children(label)));
