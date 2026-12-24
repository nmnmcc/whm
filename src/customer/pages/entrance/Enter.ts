/** Where a link leads with which a program of the operator signs someone in. */
import { Effect, Option, Redacted, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Facts, Moment, Status } from "#components/Show";
import { Words } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ComeIn extends UiHttpApi.CommandService<ComeIn>()("customer/ComeIn", {
  ...shared,
  group: "entrance",
  endpoint: "enter",
  // The page goes away.
  invalidates: () => [],
}) {}

class GetEnd extends UiHttpApi.QueryService<GetEnd>()("customer/GetEntryLinkEnd", {
  ...shared,
  group: "entrance",
  endpoint: "entryLinkEnd",
  staleTime: "Infinity",
}) {}

/** Another site, as far as a browser tells that somebody comes from there. */
const Origin = Schema.Struct({ host: Schema.String, href: Schema.String });

class LookBack extends Command.Service<LookBack>()("customer/LookBack", { success: Schema.NullOr(Origin) }) {
  static readonly layer = this.toLayer(
    Effect.succeed(() =>
      Effect.sync(() => {
        const from = URL.parse(document.referrer);
        return from === null || from.origin === window.location.origin ? null : { host: from.host, href: from.origin };
      }),
    ),
  );
}

const Message = UiSchema.TaggedEnum({
  Entered: {},
  Refused: { failure: Failure },
  LookedBack: { from: Schema.NullOr(Origin) },
});

export const Enter = Html.component({
  name: "Enter",
  props: Schema.Struct({ route: CustomerRoute.subset(["Enter"]) }),
  model: Schema.Struct({ failure: Schema.NullOr(Failure), from: Schema.NullOr(Origin) }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    end: {
      query: GetEnd,
      args: ({ model: { failure }, props: { route } }) =>
        failure === null ? undefined : { query: { token: Redacted.make(route.params.token) } },
    },
  },
})
  .make({
    // Programs that only look at the link run no scripts, so it still works for the person.
    init: ($) =>
      $.set({ failure: null, from: null }).run(
        ComeIn.make({ payload: { token: Redacted.make($.props.route.params.token) } }).pipe(
          Command.match({
            onSuccess: () => Message.Entered(),
            onFailure: (failure) => Message.Refused({ failure }),
          }),
        ),
      ),
    update: {
      Entered: ($) =>
        $.run(Leave.make({ to: within($.props.route.search.next, CustomerRoute.Home.href()) }).pipe(Command.asNoop)),
      Refused: ($, { failure }) =>
        $.set({ ...$.model, failure }).run(LookBack.make({}).pipe(Command.map((from) => Message.LookedBack({ from })))),
      LookedBack: ({ model }, { from }) => ({ ...model, from }),
    },
    view: (h, { failure, from }) => {
      const { texts, words } = h.reads;
      const { common, device } = words.messages;
      const { entrance, titles } = texts;
      const own = entrance.enter;
      const { next } = h.props.route.search;
      // The pages of a record have no title of their own, as they are named by it.
      const names: Readonly<Record<string, string>> = titles;
      const target = Option.map(
        CustomerRoute.parse(within(next, CustomerRoute.Home.href())),
        ({ _tag }) => names[_tag] ?? null,
      );

      const ways = h.div.class("stack").children(
        LinkButton(h, {
          label: common.signIn,
          look: "main",
          href: CustomerRoute.SignIn.href({ search: next === undefined ? {} : { next } }),
        }),
        from !== null && LinkButton(h, { label: own.back(from.host), href: from.href }),
      );

      return Page(h, {
        props: { title: titles.Enter, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            failure === null
              ? h.p.class("loading").attr("role", "status").children(common.loading)
              : Loaded(h, words, h.queries.end, (end) =>
                  h.div.class("stack").children(
                    end === null
                      ? h.p.class("notice notice-bad").attr("role", "alert").children(explain(failure, words))
                      : [
                          Status(h, "bad", end.usedWith === null ? own.isOver : own.isUsed),
                          Facts(h, [
                            [own.from, from === null ? null : from.host],
                            [own.to, Option.getOrNull(target)],
                            [end.usedWith === null ? own.over : own.used, Moment(h, words, end.at)],
                            [own.device, end.usedWith === null ? null : device(end.usedWith)],
                          ]),
                        ],
                    ways,
                  ),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([ComeIn.layer, GetEnd.layer, LookBack.layer]));
