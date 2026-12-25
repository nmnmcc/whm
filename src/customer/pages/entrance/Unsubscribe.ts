/** Where the link of a mail leads that nobody has to get: how many of them someone wants, without signing in. */
import { Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { explain, Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { SettingLines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { newsChoices } from "#components/Profile";
import { Part } from "#components/Record";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { NewsInput, Subscription } from "#domain/News";
import { NewsChoice } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const group = "news";

class GetSubscription extends UiHttpApi.QueryService<GetSubscription>()("customer/GetSubscription", {
  ...queries,
  group,
  endpoint: "subscription",
}) {}
class ChooseByLink extends UiHttpApi.CommandService<ChooseByLink>()("customer/ChooseByLink", {
  ...commands,
  group,
  endpoint: "chooseNews",
}) {}
class EndByLink extends UiHttpApi.CommandService<EndByLink>()("customer/EndByLink", {
  ...commands,
  group,
  endpoint: "unsubscribe",
}) {}

const paramsOf = (token: string) => ({ token: Redacted.make(token) });

const NewsForm = Form.about("NewsForm", Schema.String, {
  input: NewsInput,
  command: ChooseByLink,
  args: (payload, token) => ({ params: paramsOf(token), payload }),
});

/** Programs that look at every link in a mail must not change anything, so a button does it. */
const EndButton = Action.make("EndButton", Schema.String, {
  command: EndByLink,
  args: (token) => ({ params: paramsOf(token) }),
});

const Message = UiSchema.TaggedEnum({
  Chose: { before: NewsChoice },
  TookBack: {},
  Returned: {},
  Failed: { failure: Failure },
});

const saved = "news";

export const Unsubscribe = Html.component({
  name: "Unsubscribe",
  props: Schema.Struct({ route: CustomerRoute.subset(["Unsubscribe"]) }),
  /** What was chosen before, as long as that can come back. */
  model: Schema.Struct({ before: Schema.NullOr(NewsChoice) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    subscription: {
      query: GetSubscription,
      args: ({ props: { route } }) => ({ params: paramsOf(route.params.token) }),
    },
  },
})
  .make({
    init: () => ({ before: null }),
    update: {
      Chose: ($, { before }) => $.set({ before }).send(ToastProvider, undoable($.reads.words, saved)),
      TookBack: ($) =>
        $.model.before === null
          ? $.model
          : $.set({ before: null }).run(
              ChooseByLink.make({
                params: paramsOf($.props.route.params.token),
                payload: { choice: $.model.before },
              }).pipe(
                Command.match({
                  onSuccess: () => Message.Returned(),
                  onFailure: (failure) => Message.Failed({ failure }),
                }),
              ),
            ),
      Returned: ($) => $.set($.model).send(ToastProvider, told($.reads.words.messages.common.undone)),
      Failed: ($, { failure }) => $.set($.model).send(ToastProvider, told(explain(failure, $.reads.words))),
    },
    subscriptions: () => [undone(saved, () => Message.TookBack())],
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { account, entrance, titles } = texts;
      const own = entrance.unsubscribe;
      const { token } = h.props.route.params;

      const news = (choice: NewsChoice) => [
        NewsForm(h, {
          props: { subject: token, initial: { choice }, success: null },
          onEmit: { Sent: () => Message.Chose({ before: choice }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.radios(fields.cell("choice"), {
                label: account.profile.news,
                hint: words.translate(visit.site.consent.text) || undefined,
                options: newsChoices(words),
              }),
              Part(
                h,
                { title: own.others },
                SettingLines(h, [
                  { key: "billing", name: own.billing, end: h.span.class("faint").children(own.always) },
                  { key: "changes", name: own.changes, end: h.span.class("faint").children(own.always) },
                  {
                    key: "rest",
                    name: own.rest,
                    end: h.a.attrs({ href: CustomerRoute.Contacts.href() }).children(titles.Contacts),
                  },
                ]),
              ),
              fields.save(),
            );
          },
        }),
      ];

      const network = (isFollowed: boolean) => [
        h.p(own.network),
        isFollowed
          ? EndButton(h, { props: { subject: token, label: own.confirm, look: "main" } })
          : h.p.class("notice notice-good").attr("role", "status").children(own.done),
      ];

      return Page(h, {
        props: { title: titles.Unsubscribe, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.subscription, (subscription) =>
              subscription === null
                ? h.p.class("notice notice-bad").children(words.messages.rule.link_expired)
                : h.div.class("stack").children(
                    h.p.class("faint").children(subscription.email),
                    ...Subscription.match(subscription, {
                      News: ({ choice }) => news(choice),
                      Network: ({ isFollowed }) => network(isFollowed),
                    }),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSubscription.layer, ChooseByLink.layer, EndByLink.layer]));
