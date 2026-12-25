/** Tells of an account that has taken in another one: until when both can be split again, or what is in the way of that. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { OpenMerger } from "#domain/Mergers";

import { commands } from "../../Client.ts";
import { nounOfHit, shown } from "../../Hits.ts";
import { Texts } from "../../Texts.ts";

class SplitCustomers extends UiHttpApi.CommandService<SplitCustomers>()("staff/SplitCustomers", {
  ...commands,
  group: "customers",
  endpoint: "split",
}) {}

const SplitButton = Action.make("SplitButton", CustomerId, {
  command: SplitCustomers,
  needs: "customers.delete",
  args: (id) => ({ params: { id } }),
});

export const Splitting = Html.component({
  name: "Splitting",
  props: Schema.Struct({ id: CustomerId, merger: OpenMerger }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { texts: Texts, words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { consequence, done, open, question, shared, stuck, submit } = texts.customers.split;
      const {
        id,
        merger: {
          former: { email, name },
          hindrance,
          until,
        },
      } = h.props;
      const notice = h.div.class("notice");
      if (hindrance === null)
        return notice.children(
          h.p(open(name, email, words.format.day(until))),
          SplitButton(h, {
            props: { subject: id, label: submit, doubt: { question: question(name), consequence }, success: done },
          }),
        );
      const { record } = hindrance;
      const link = (hit: NonNullable<typeof record>) => {
        const { href, name: called } = shown(words)(hit);
        return h.p(
          words.messages.common.about(shared, nounOfHit(texts)[hit._tag]),
          " ",
          h.a.attr("href", href).children(called),
        );
      };
      return notice.children(h.p(stuck(name, email)), record !== null && link(record));
    },
  })
  .pipe(Component.provide(SplitCustomers.layer));
