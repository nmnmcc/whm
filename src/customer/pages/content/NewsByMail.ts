/** Whether the account gets news and offers by mail, beside the news. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetNewsChoice extends UiHttpApi.QueryService<GetNewsChoice>()("customer/GetNewsChoice", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
class ChooseNews extends UiHttpApi.CommandService<ChooseNews>()("customer/ChooseNews", {
  ...commands,
  group: "account",
  endpoint: "chooseNews",
}) {}

const NewsSwitch = Toggle.make("NewsSwitch", Schema.Null, (_, isWanted) =>
  ChooseNews.make({ payload: { choice: isWanted ? "all" : "none" } }),
);

export const NewsByMail = Html.component({
  name: "NewsByMail",
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { account: { query: GetNewsChoice, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { profile } = texts.account;
      const { account } = h.queries;
      return Part(
        h,
        { title: texts.content.news.subscribe },
        AsyncResult.isSuccess(account) &&
          NewsSwitch(h, {
            props: {
              subject: null,
              id: "news",
              isOn: account.value.marketing !== "none",
              isOff: false,
              // The log keeps these words with the consent.
              label: words.translate(visit.site.consent.text) || profile.marketing,
              about: account.value.email,
              told: { on: profile.getsNews, off: profile.getsNoNews },
            },
          }),
      );
    },
  })
  .pipe(Component.provide([GetNewsChoice.layer, ChooseNews.layer]));
