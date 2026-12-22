/** The accounts of a server beside the services here: what only one of them has, and where they differ. */
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Array, Match, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Tabs } from "#components/Frame";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Badge, Day } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { told } from "#components/Submission";
import { Table } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import {
  type Compared,
  Correction,
  type Difference,
  type DifferenceKind,
  Ending,
  type PanelAccount,
  Takeover,
  TakeoverResult,
} from "#domain/Comparison";
import { Cycle } from "#domain/Cycle";
import { Refused } from "#domain/Errors";
import { ServerId } from "#domain/Ids";
import { panels } from "#domain/Modules";

import { commands, outside } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Trouble } from "./Connection.ts";

class Compare extends UiHttpApi.QueryService<Compare>()("staff/CompareAccounts", {
  ...outside,
  group: "comparison",
  endpoint: "compare",
}) {}
class TakeOver extends UiHttpApi.CommandService<TakeOver>()("staff/TakeOver", {
  ...commands,
  group: "comparison",
  endpoint: "takeOver",
}) {}
class Correct extends UiHttpApi.CommandService<Correct>()("staff/CorrectServices", {
  ...commands,
  group: "comparison",
  endpoint: "correct",
}) {}
class End extends UiHttpApi.CommandService<End>()("staff/EndServices", {
  ...commands,
  group: "comparison",
  endpoint: "end",
}) {}

const args = <A>(payload: A, id: ServerId) => ({ params: { id }, payload });
const TakeoverForm = Form.about("TakeoverForm", ServerId, { input: Takeover, command: TakeOver, args });
const CorrectionForm = Form.about("CorrectionForm", ServerId, { input: Correction, command: Correct, args });
const EndingForm = Form.about("EndingForm", ServerId, { input: Ending, command: End, args });

const views = ["stray", "lost", "different"] as const;

/** What an account is called in lists. */
const nameOf = ({ format }: Wording, { domain, username }: PanelAccount) =>
  domain === null ? username : format.host(domain);

/** Nothing is chosen at first. Accounts of a plan that a product has become services of that product. */
const takeoverOf = ({ plans, products }: Compared): typeof Takeover.Encoded => ({
  plans: Array.map(plans, ({ name, productId }) => ({
    plan: name,
    accounts: [],
    productId,
    cycle: Option.getOrElse(
      Option.flatMap(
        Array.findFirst(products, ({ id }) => id === productId),
        ({ cycles }) => Array.head(cycles),
      ),
      () => "monthly" as const,
    ),
    price: 0,
  })),
  groupId: null,
  due: { _tag: "Anniversary" },
  invites: false,
});

const Message = UiSchema.TaggedEnum({ TookOver: { result: TakeoverResult } });

export const ServerAccounts = Html.component({
  name: "ServerAccounts",
  props: Schema.Struct({ route: StaffRoute.subset(["ServerAccounts"]) }),
  /** What could not be taken over the last time, and why. */
  model: Schema.Struct({ left: TakeoverResult.fields.left }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { comparison: { query: Compare, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ left: [] }),
    update: {
      TookOver: ($, { result }) =>
        $.set({ left: result.left }).send(
          ToastProvider,
          told($.reads.texts.comparison.stray.taken($.reads.words.format.count(result.taken))),
        ),
    },
    view: (h, { left }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { vocabulary } = messages;
      const own = texts.comparison;
      const { params, search } = h.props.route;
      const { id } = params;

      const strayPart = (compared: Compared) =>
        TakeoverForm(h, {
          props: { subject: id, initial: takeoverOf(compared), success: null },
          onEmit: { Sent: ({ result }) => Message.TookOver({ result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { due, plans } = form.whole.value;
            const products = Array.map(compared.products, ({ id: value, name }) => ({ value, label: translate(name) }));
            const cyclesOf = (productId: string | null): ReadonlyArray<Cycle> =>
              Option.match(
                Array.findFirst(compared.products, (product) => product.id === productId),
                { onNone: () => Cycle.literals, onSome: ({ cycles }) => cycles },
              );
            const isNew = Array.some(plans, ({ accounts, productId }) => productId === null && accounts.length > 0);

            const planPart = (plan: Form.Cell<(typeof plans)[number], typeof form.whole.value>) => {
              const { accounts: chosen, cycle, productId } = plan.value;
              const accounts = Array.filter(compared.stray, ({ account }) => account.plan === plan.value.plan);
              const ids = Array.flatMap(accounts, ({ account, address }) => (address === null ? [] : [account.id]));
              const choose = (accountIds: ReadonlyArray<string>) => plan.set({ ...plan.value, accounts: accountIds });
              return fields.group(
                plan.path,
                { label: plan.value.plan === "" ? own.stray.noPlan : own.stray.plan(plan.value.plan) },
                h.div.class("form").children(
                  fields.optionalSelect(
                    {
                      path: `${plan.path}.productId`,
                      value: productId,
                      set: (next) => {
                        const offered = cyclesOf(next);
                        return plan.set({
                          ...plan.value,
                          productId: next,
                          cycle: Array.contains(offered, cycle) ? cycle : (offered[0] ?? cycle),
                        });
                      },
                    },
                    {
                      label: own.stray.product,
                      none: own.stray.newProduct,
                      options: products,
                      ...(productId === null ? { hint: own.stray.newProductHint } : {}),
                    },
                  ),
                  fields.select(Form.at(plan, "cycle"), {
                    label: own.stray.cycle,
                    options: Array.map(cyclesOf(productId), (value) => ({ value, label: vocabulary.cycle[value] })),
                  }),
                  productId === null &&
                    cycle !== "free" &&
                    fields.amount(Form.at(plan, "price"), compared.currency, { label: own.stray.price }),
                ),
                h.div.class("check").children(
                  form.control(h, `${plan.path}.all`, (within, tell) =>
                    Checkbox(within, {
                      parent: true,
                      checked: chosen.length === ids.length,
                      indeterminate: chosen.length > 0 && chosen.length < ids.length,
                      label: own.stray.all(format.count(ids.length)),
                      onToggle: (isChosen) => tell(choose(isChosen ? ids : [])),
                    }),
                  ),
                ),
                Table(h, words, {
                  rows: accounts,
                  key: ({ account }) => account.id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.account,
                      cell: ({ account, address }) =>
                        form.control(h, `${plan.path}.accounts.${account.id}`, (within, tell) =>
                          Checkbox(within, {
                            checked: Array.contains(chosen, account.id),
                            disabled: address === null,
                            label: nameOf(words, account),
                            onToggle: (isChosen) =>
                              tell(
                                choose(
                                  isChosen
                                    ? [...chosen, account.id]
                                    : Array.filter(chosen, (one) => one !== account.id),
                                ),
                              ),
                          }),
                        ),
                    },
                    { name: own.username, cell: ({ account }) => account.username },
                    {
                      name: own.stray.email,
                      cell: ({ account, address }) =>
                        account.email === null && address !== null
                          ? h.span.class("faint").children(address)
                          : (address ?? ""),
                    },
                    {
                      name: own.customer,
                      cell: ({ address, customer }) =>
                        address === null
                          ? h.span.class("faint").children(own.stray.nobody)
                          : customer === null
                            ? Badge(h, "quiet", own.stray.newCustomer)
                            : CustomerLink(h, words, visit, customer),
                    },
                    {
                      name: own.stray.since,
                      cell: ({ account }) => (account.since === null ? "" : Day(h, words, account.since)),
                      needsName: true,
                    },
                    {
                      name: own.state,
                      cell: ({ account }) => ServiceBadge(h, words, account.suspended ? "suspended" : "active"),
                    },
                  ],
                }),
              );
            };

            return form.root(h.form.class("stack stack-l")).children(
              fields.group(
                "plans",
                { label: own.stray.accounts, hint: own.stray.intro },
                h.div.class("stack stack-l").children(...Array.map(Form.entriesOf(fields.cell("plans")), planPart)),
              ),
              fields.group(
                "billing",
                { label: own.stray.billing },
                h.div.class("form").children(
                  isNew &&
                    fields.optionalSelect(fields.cell("groupId"), {
                      label: own.stray.group,
                      none: own.stray.newGroup(compared.server.name),
                      options: Array.map(compared.groups, ({ id: value, name }) => ({
                        value,
                        label: translate(name),
                      })),
                    }),
                  fields.segments(
                    {
                      path: "due",
                      value: due._tag,
                      set: (tag) => ({
                        ...form.whole.value,
                        due: tag === "Day" ? { _tag: "Day", day: "" } : { _tag: "Anniversary" },
                      }),
                    },
                    {
                      label: own.stray.due,
                      options: [
                        { value: "Anniversary", label: own.stray.anniversary },
                        { value: "Day", label: own.stray.oneDay },
                      ],
                      ...(due._tag === "Anniversary" ? { hint: own.stray.anniversaryHint } : {}),
                    },
                  ),
                  due._tag === "Day" &&
                    fields.day(
                      {
                        path: "due.day",
                        value: due.day,
                        set: (day) => ({ ...form.whole.value, due: { _tag: "Day", day } }),
                      },
                      { label: own.stray.dueOn },
                    ),
                  fields.checkbox(fields.cell("invites"), { label: own.stray.invites, hint: own.stray.invitesHint }),
                ),
              ),
              fields.submit(own.stray.submit),
            );
          },
        });

      const lostPart = (compared: Compared) =>
        EndingForm(h, {
          props: { subject: id, initial: { services: [] }, success: own.lost.ended },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const services = fields.cell("services");
            const ids = Array.map(compared.lost, ({ service }) => service.id);
            return form.root(h.form.class("stack stack-l")).children(
              fields.group(
                "services",
                { label: own.lost.services, hint: own.lost.intro },
                h.div.class("check").children(
                  form.control(h, "services.all", (within, tell) =>
                    Checkbox(within, {
                      parent: true,
                      checked: services.value.length === ids.length,
                      indeterminate: services.value.length > 0 && services.value.length < ids.length,
                      label: own.lost.all(format.count(ids.length)),
                      onToggle: (isChosen) => tell(services.set(isChosen ? ids : [])),
                    }),
                  ),
                ),
                Table(h, words, {
                  rows: compared.lost,
                  key: ({ service }) => service.id,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.lost.service,
                      cell: ({ service }) =>
                        h.div.class("row").children(
                          form.control(h, `services.${service.id}`, (within, tell) =>
                            Checkbox(within, {
                              checked: Array.contains(services.value, service.id),
                              ariaLabel:
                                service.domain === null ? translate(service.product) : format.host(service.domain),
                              onToggle: (isChosen) =>
                                tell(
                                  services.set(
                                    isChosen
                                      ? [...services.value, service.id]
                                      : Array.filter(services.value, (one) => one !== service.id),
                                  ),
                                ),
                            }),
                          ),
                          ServiceLink(h, words, visit, service),
                        ),
                    },
                    { name: own.customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    { name: own.username, cell: ({ username }) => username },
                    { name: own.state, cell: ({ status }) => ServiceBadge(h, words, status) },
                  ],
                }),
              ),
              fields.submit(own.lost.submit),
            );
          },
        });

      /** What a service says beside what its account says. */
      const said = (difference: Difference) => {
        const { change, kinds, none } = own.different;
        const [here, there] = Match.valueTags(difference, {
          Domain: (domain) => [domain.here === null ? none : format.host(domain.here), format.host(domain.there)],
          Username: (username) => [username.here || none, username.there],
          Address: (address) => [address.here, address.there],
          Plan: (plan) => [plan.here || none, plan.there],
          Status: (status) => [vocabulary.serviceStatus[status.here], vocabulary.serviceStatus[status.there]],
          Since: (since) => [format.day(since.here), format.day(since.there)],
        });
        return change(kinds[difference._tag], here ?? none, there ?? none);
      };

      const differentPart = (compared: Compared) =>
        CorrectionForm(h, {
          props: {
            subject: id,
            initial: {
              corrections: Array.map(compared.different, ({ service }) => ({ serviceId: service.id, kinds: [] })),
            },
            success: own.different.corrected,
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const rows = Array.zipWith(
              compared.different,
              Form.entriesOf(fields.cell("corrections")),
              (different, entry) => ({ ...different, entry }),
            );
            return form.root(h.form.class("stack stack-l")).children(
              fields.group(
                "corrections",
                { label: own.different.differences, hint: own.different.intro },
                Table(h, words, {
                  rows,
                  key: ({ service }) => service.id,
                  empty: { add: null },
                  columns: [
                    { name: own.different.service, cell: ({ service }) => ServiceLink(h, words, visit, service) },
                    { name: own.customer, cell: ({ customer }) => CustomerLink(h, words, visit, customer) },
                    {
                      name: own.different.differences,
                      cell: ({ differences, entry }) =>
                        h.div.class("stack").children(
                          ...Array.map(differences, (difference) => {
                            const kind: DifferenceKind = difference._tag;
                            const { kinds } = entry.value;
                            const isPossible = difference._tag !== "Plan" || difference.product !== null;
                            return h.div.key(kind).children(
                              form.control(h, `${entry.path}.${kind}`, (within, tell) =>
                                Checkbox(within, {
                                  checked: Array.contains(kinds, kind),
                                  disabled: !isPossible,
                                  label: said(difference),
                                  onToggle: (isChosen) =>
                                    tell(
                                      entry.set({
                                        ...entry.value,
                                        kinds: isChosen ? [...kinds, kind] : Array.filter(kinds, (one) => one !== kind),
                                      }),
                                    ),
                                }),
                              ),
                              !isPossible && h.p.class("group-hint").children(own.different.noProduct),
                            );
                          }),
                        ),
                    },
                  ],
                }),
              ),
              fields.submit(own.different.submit),
            );
          },
        });

      const listsOf = (compared: Compared) => {
        const counts = {
          stray: compared.stray.length,
          lost: compared.lost.length,
          different: compared.different.length,
        };
        const shown =
          search.show ??
          Option.getOrElse(
            Array.findFirst(views, (view) => counts[view] > 0),
            () => "stray" as const,
          );
        const parts = { stray: strayPart, lost: lostPart, different: differentPart };
        return h.div.class("stack").children(
          h.p.class("faint").children(own.agree(format.count(compared.equal))),
          compared.resold > 0 && h.p.class("faint").children(own.resold(format.count(compared.resold))),
          Tabs(
            h,
            own.views,
            Array.map(views, (view) => ({
              href: StaffRoute.ServerAccounts.href({ params, search: { show: view } }),
              label: own[view].tab,
              current: view === shown ? "page" : undefined,
              ...(counts[view] > 0 ? { badge: format.number(counts[view]) } : {}),
            })),
          ),
          Array.isReadonlyArrayNonEmpty(left) &&
            h.section.class("stack").children(
              h.h2(own.stray.left),
              Table(h, words, {
                rows: left,
                key: ({ account }) => account,
                empty: { add: null },
                columns: [
                  { name: own.account, cell: ({ account }) => account },
                  { name: own.stray.why, cell: (refused) => explain(new Refused(refused), words) },
                ],
              }),
            ),
          counts[shown] === 0 ? h.p.class("empty").children(own[shown].empty) : parts[shown](compared),
        );
      };

      return Page(h, {
        props: { title: texts.titles.ServerAccounts },
        view: (page) =>
          h.section.class("stack").children(
            Loaded(h, words, h.queries.comparison, (comparison) => {
              const { server } = comparison;
              return h.div.class("stack").children(
                Head(h, {
                  title: page.title(h.h1),
                  about: h.span
                    .class("row")
                    .children(
                      visit.sees("Server")
                        ? h.a.attr("href", StaffRoute.Server.href({ params })).children(server.name)
                        : h.span(server.name),
                      h.span.class("faint").children(panels[server.module].label),
                    ),
                }),
                comparison._tag === "Unanswered"
                  ? Trouble(h, texts, server.hostname, comparison.trouble)
                  : listsOf(comparison),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([Compare.layer, TakeOver.layer, Correct.layer, End.layer]));
