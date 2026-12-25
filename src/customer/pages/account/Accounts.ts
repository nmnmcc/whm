/** The accounts that someone gets into, with what waits in each: to go into one, to leave one, and to open another. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { ListPlaces } from "#components/Address";
import { LinkButton } from "#components/Button";
import { Heading } from "#components/Editing";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave, within } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Menu, MenuLink } from "#components/Menu";
import { Page } from "#components/Page";
import { Cut, Day, Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactId, CustomerId } from "#domain/Ids";
import { type OwnInvitation, OwnMembership } from "#domain/Users";

import { commands, queries } from "../../Client.ts";
import { ListAccounts, ListInvitations, roleIn } from "../../OwnAccounts.ts";
import { CustomerRoute } from "../../routes.ts";
import { openedIn, opening } from "../../Tab.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountFields, beginningOf, ConsentField, OpeningInput, openingOf } from "../entrance/Opening.ts";

class ChooseAccount extends UiHttpApi.CommandService<ChooseAccount>()("customer/ChooseAccount", {
  ...commands,
  group: "self",
  endpoint: "choose",
}) {}
class OpenAccount extends UiHttpApi.CommandService<OpenAccount>()("customer/OpenAccount", {
  ...commands,
  group: "self",
  endpoint: "openAccount",
}) {}
class GetLeaving extends UiHttpApi.QueryService<GetLeaving>()("customer/GetLeaving", {
  ...queries,
  group: "self",
  endpoint: "leaving",
}) {}
class LeaveAccount extends UiHttpApi.CommandService<LeaveAccount>()("customer/LeaveAccount", {
  ...commands,
  group: "self",
  endpoint: "leave",
}) {}

class AcceptOwn extends UiHttpApi.CommandService<AcceptOwn>()("customer/AcceptOwn", {
  ...commands,
  group: "self",
  endpoint: "acceptOwn",
}) {}
class TakeOver extends UiHttpApi.CommandService<TakeOver>()("customer/TakeOver", {
  ...commands,
  group: "self",
  endpoint: "takeOver",
}) {}
class DeclineOwn extends UiHttpApi.CommandService<DeclineOwn>()("customer/DeclineOwn", {
  ...commands,
  group: "self",
  endpoint: "declineOwn",
}) {}

const ofInvitation = (id: ContactId) => ({ params: { id } });
const AcceptButton = Action.make("AcceptOwnButton", ContactId, { command: AcceptOwn, args: ofInvitation });
const TakeOverButton = Action.make("TakeOverButton", ContactId, { command: TakeOver, args: ofInvitation });
const DeclineButton = Action.make("DeclineOwnButton", ContactId, { command: DeclineOwn, args: ofInvitation });

const args = (id: CustomerId) => ({ params: { id } });
const LeaveButton = Action.make("LeaveButton", CustomerId, { command: LeaveAccount, args });

const OpeningForm = Form.make("OpeningForm", {
  input: Schema.Struct({ account: OpeningInput }),
  command: OpenAccount,
  args: ({ account }) => ({ payload: openingOf(account) }),
});

/** What somebody has to know before they leave an account. */
const Leaving = Html.component({
  name: "Leaving",
  props: Schema.Struct({ account: OwnMembership }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Left: {} }),
  events: UiSchema.TaggedEnum({ Left: {} }),
  reads: { words: Words, texts: Texts },
  queries: { leaving: { query: GetLeaving, args: ({ props: { account } }) => args(account.id) } },
})
  .make({
    init: () => null,
    update: { Left: ($, left) => $.emit(left) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { accounts: own } = texts.account;
      const { common, rights, vocabulary } = words.messages;
      const { account } = h.props;
      return Loaded(h, words, h.queries.leaving, ({ email, kinds }) =>
        h.div.class("stack").children(
          Facts(h, [
            [rights.role, roleIn(words, account)],
            [rights.owner, account.owner],
          ]),
          Effects(h, words, [
            { icon: "lock", name: rights.permissions, end: own.withdrawn },
            ...Array.map(kinds, (kind) => ({
              icon: "mail" as const,
              name: own.mails(vocabulary.mailKind[kind]),
              ...(email === null ? {} : { end: email }),
            })),
          ]),
          h.p(own.consequence),
          h.div.class("finish").children(
            LeaveButton(h, {
              props: { subject: account.id, label: own.leave, look: "bad" },
              onEmit: { Done: () => ({ _tag: "Left" }) },
            }),
            LinkButton(h, { label: common.cancel, href: CustomerRoute.Accounts.href() }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetLeaving.layer, LeaveAccount.layer]));

const Message = UiSchema.TaggedEnum({ Entered: { id: CustomerId }, Stayed: {}, Left: {} });

export const Accounts = Html.component({
  name: "Accounts",
  props: Schema.Struct({ route: CustomerRoute.subset(["Accounts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    accounts: { query: ListAccounts, args: () => ({}) },
    invitations: { query: ListInvitations, args: () => ({}) },
    places: { query: ListPlaces, args: () => ({}) },
  },
})
  .make({
    // Whoever is on the way to a page that names its account has chosen already.
    init: ($) =>
      Option.match(openedIn($.props.route.search.next ?? ""), {
        onNone: () => null,
        onSome: (id) =>
          $.set(null).run(
            ChooseAccount.make(args(id)).pipe(
              Command.match({ onSuccess: () => Message.Entered({ id }), onFailure: () => Message.Stayed() }),
            ),
          ),
      }),
    update: {
      Entered: ($, { id }) =>
        $.run(
          Leave.make({ to: opening(within($.props.route.search.next, CustomerRoute.Home.href()), id) }).pipe(
            Command.asNoop,
          ),
        ),
      Stayed: ($) => $.model,
      // Whoever leaves the account in which they are is in none, which the whole page has to know.
      Left: ($) => $.run(Leave.make({ to: CustomerRoute.Accounts.href() }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { accounts: own } = texts.account;
      const { format, messages } = words;
      const { search } = h.props.route;
      const add =
        visit.site.registration === "closed"
          ? null
          : { label: own.add, href: CustomerRoute.Accounts.href({ search: { do: "new" } }) };
      const isOpening = add !== null && search.do === "new";
      const open = Option.getOrElse(AsyncResult.value(h.queries.invitations), Array.empty<OwnInvitation>);
      const invited =
        Array.isReadonlyArrayNonEmpty(open) &&
        h.section.class("stack").children(
          h.h2(own.open),
          Table(h, words, {
            rows: open,
            key: ({ id }) => id,
            empty: { add: null },
            columns: [
              { name: own.name, cell: ({ account }) => h.strong.class("cut").attr("title", account).children(account) },
              { name: messages.rights.role, cell: (invitation) => roleIn(words, invitation) },
              { name: messages.rights.owner, cell: ({ owner }) => Cut(h, owner ?? "–") },
              { name: own.expires, cell: ({ until }) => Day(h, words, until) },
              {
                name: null,
                cell: ({ id, rights }) =>
                  h.div.class("row row-end").children(
                    // Without rights it is the whole account that they are offered.
                    (rights === null ? TakeOverButton : AcceptButton)(h, {
                      props: { subject: id, label: texts.entrance.invitation.accept, look: "text" },
                      onEmit: { Done: ({ result }) => Message.Entered({ id: result }) },
                    }),
                    DeclineButton(h, {
                      props: { subject: id, label: texts.entrance.invitation.decline, look: "text" },
                      onEmit: { Done: () => Message.Stayed() },
                    }),
                  ),
              },
            ],
          }),
        );
      return Page(h, {
        props: { title: texts.titles.Accounts, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            add === null ? page.title(h.h1) : Heading(h, page.title(h.h1), add),
            Front(h, {
              key: "new",
              props: { title: isOpening ? own.add : null, name: "do" },
              slots: {
                form:
                  isOpening &&
                  Loaded(h, words, h.queries.places, ({ currencies: local }) =>
                    OpeningForm(h, {
                      props: {
                        subject: null,
                        initial: { account: beginningOf(visit, visit.person?.name ?? "", { local }) },
                      },
                      onEmit: { Sent: ({ result }) => Message.Entered({ id: result }) },
                      view: (form) => {
                        const fields = Fields.of(h, words, form);
                        const account = fields.cell("account");
                        return fields.form(
                          AccountFields(h, words, texts, visit, fields, account),
                          ConsentField(texts, words, visit, fields, account),
                          fields.finish(own.create, CustomerRoute.Accounts.href()),
                        );
                      },
                    }),
                  ),
              },
            }),
            Loaded(h, words, h.queries.accounts, (accounts) => {
              const left = Option.getOrNull(
                Array.findFirst(accounts, ({ id, isOwner }) => id === search.leave && !isOwner),
              );
              return h.div.class("stack").children(
                Front(h, {
                  key: "leave",
                  props: { title: left === null ? null : own.question(left.name), name: "leave" },
                  slots: {
                    form:
                      left !== null &&
                      Leaving(h, { key: left.id, props: { account: left }, onEmit: { Left: () => Message.Left() } }),
                  },
                }),
                Table(h, words, {
                  rows: accounts,
                  key: ({ id }) => id,
                  empty: { text: own.none, add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ company, id, name, needsSecondStep }) =>
                        h.div(
                          needsSecondStep
                            ? h.strong.class("cut").attr("title", name).children(name)
                            : h.a
                                .class("cut")
                                .attrs({
                                  href: opening(within(search.next, CustomerRoute.Home.href()), id),
                                  // The page as a whole is about another account then.
                                  rel: "external",
                                  title: name,
                                })
                                .children(name),
                          needsSecondStep
                            ? h.div
                                .class("small")
                                .children(h.a.attr("href", CustomerRoute.Security.href()).children(own.secondStep))
                            : company !== "" && h.div.class("small faint").children(Cut(h, company)),
                        ),
                    },
                    { name: messages.rights.role, cell: (account) => roleIn(words, account) },
                    { name: messages.rights.owner, cell: ({ owner }) => Cut(h, owner ?? "–") },
                    {
                      name: own.services,
                      isNumber: true,
                      isShort: true,
                      cell: ({ services }) => (services === null ? "–" : format.number(services)),
                    },
                    {
                      name: own.unpaid,
                      cell: ({ unpaid }) => {
                        if (unpaid === null || unpaid.count === 0) return "–";
                        const text = own.owed(format.count(unpaid.count), format.money(unpaid.amount));
                        return unpaid.overdue === 0 ? text : Status(h, "bad", text);
                      },
                    },
                    {
                      name: own.quotes,
                      isNumber: true,
                      isShort: true,
                      cell: ({ quotes }) => (quotes === null || quotes === 0 ? "–" : format.number(quotes)),
                    },
                    {
                      name: own.entered,
                      cell: ({ enteredAt }) => (enteredAt === null ? "–" : Day(h, words, format.dayOf(enteredAt))),
                    },
                    {
                      name: null,
                      cell: ({ id, isOwner, name }) =>
                        !isOwner &&
                        Menu(h, {
                          key: id,
                          props: { id: h.id(`menu ${id}`), label: name, icon: "more" },
                          slots: {
                            entries: MenuLink(h, {
                              label: own.leave,
                              icon: "logout",
                              href: CustomerRoute.Accounts.href({ search: { ...search, leave: id } }),
                            }),
                          },
                        }),
                    },
                  ],
                }),
                invited,
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListAccounts.layer,
      ListInvitations.layer,
      ChooseAccount.layer,
      OpenAccount.layer,
      AcceptOwn.layer,
      TakeOver.layer,
      DeclineOwn.layer,
    ]),
  );
