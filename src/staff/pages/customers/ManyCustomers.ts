/** What staff do with several customers of the list at once. */
import { Array, Option, Result, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CustomerEntry, GroupView, Regrouping } from "#domain/Accounts";
import { CustomerGroupId, CustomerId } from "#domain/Ids";
import { Refusals } from "#domain/Several";
import { addressIn } from "#domain/Site";
import { GroupTerm } from "#domain/Terms";

import { addresses, commands, queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Group extends UiHttpApi.CommandService<Group>()("staff/GroupCustomers", {
  ...commands,
  group: "customers",
  endpoint: "group",
}) {}
class Mark extends UiHttpApi.CommandService<Mark>()("staff/MarkCustomers", {
  ...commands,
  group: "customers",
  endpoint: "markSeveral",
}) {}
class ForeseeGrouping extends UiHttpApi.QueryService<ForeseeGrouping>()("staff/ForeseeGrouping", {
  ...queries,
  group: "customers",
  endpoint: "foreseeGrouping",
}) {}

const Customers = Schema.Array(CustomerId);
const needs = "customers.change";

const Deeds = More.make("CustomersDeeds", Customers, {
  deactivate: More.doing({
    command: Mark,
    needs,
    args: (customers: ReadonlyArray<CustomerId>) => ({ payload: { customers, status: "inactive" as const } }),
  }),
});

const GroupForm = Form.about("GroupCustomersForm", Customers, {
  input: Regrouping,
  command: Group,
  args: (regrouping, customers) => ({ payload: { customers, ...regrouping } }),
});

const decode = Schema.decodeUnknownOption(CustomerGroupId);

/** What the group that is chosen changes for each of them, as soon as the server has said it. */
const Foreseen = Html.component({
  name: "ForeseenGrouping",
  props: Schema.Struct({ customers: Customers, groupId: Regrouping.fields.groupId }),
  model: Schema.Null,
  message: Schema.Never,
  queries: { found: { query: ForeseeGrouping, args: ({ props }) => ({ payload: props }) } },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ found: Option.getOrElse(AsyncResult.value(p.queries.found), Array.empty) }),
});

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Done: Refused, Sent: Refused });

export const CustomersActions = Html.component({
  name: "CustomersActions",
  props: Schema.Struct({
    route: StaffRoute.subset(["Customers"]),
    chosen: Schema.NonEmptyArray(CustomerEntry),
    groups: Schema.Array(GroupView),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })),
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { customer: about, list, regrouping: own, state } = texts.customers;
      const { chosen, groups, route } = h.props;
      const customers = Array.map(chosen, Struct.get("id"));
      const mayGroup = visit.may(needs) && Array.isReadonlyArrayNonEmpty(groups);
      const isOpen = mayGroup && route.search.form === "group";
      const back = StaffRoute.Customers.href({ search: Struct.omit(route.search, ["form"]) });
      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject: customers,
            entries: [
              visit.sees("WriteMail") && {
                label: about.write,
                icon: "mail",
                href: StaffRoute.WriteMail.href({ search: { customers } }),
              },
              mayGroup && {
                label: list.join,
                icon: "team",
                href: StaffRoute.Customers.href({ search: { ...route.search, form: "group" } }),
              },
              Array.every(chosen, ({ status }) => status === "active") && {
                name: "deactivate",
                label: state.deactivate,
                icon: "suspend",
              },
              {
                label: texts.reports.exports.export,
                icon: "download",
                isFile: true,
                href: addressIn(visit.site, addresses.customers.file({ query: { customers } })),
              },
            ],
            shown: 4,
          },
          onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
        }),
        Front(h, {
          props: { name: "form", title: isOpen ? list.join : null },
          slots: {
            form: isOpen
              ? GroupForm(h, {
                  props: {
                    subject: customers,
                    initial: {
                      groupId: Option.getOrNull(Option.map(Array.head(groups), Struct.get("id"))),
                      keepsTerms: true,
                    },
                    success: null,
                  },
                  onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
                  view: (within) => {
                    const fields = Fields.of(h, words, within);
                    const { groupId } = within.whole.value;
                    return fields.form(
                      fields.optionalSelect(fields.cell("groupId"), {
                        label: texts.customers.fields.group,
                        isDemanded: true,
                        none: list.noGroup,
                        options: Array.map(groups, ({ discount, id, name }) => ({
                          value: id,
                          label: own.group(name, words.format.rate(discount)),
                        })),
                      }),
                      Foreseen(h, {
                        props: { customers, groupId: Option.getOrNull(decode(groupId)) },
                        view: ({ found }) => {
                          const of = (id: CustomerId) => Array.findFirst(found, (one) => one.id === id);
                          const priceAt = (id: CustomerId, when: "after" | "before") =>
                            Option.match(of(id), {
                              onNone: () => null,
                              onSome: (one) => words.format.money(one[when]),
                            });
                          const losing = Array.flatMap(GroupTerm.literals, (term) => {
                            const names = Array.filterMap(chosen, ({ id, name }) =>
                              Option.exists(of(id), ({ lost }) => Array.contains(lost, term))
                                ? Result.succeed(name)
                                : Result.failVoid,
                            );
                            return Array.isReadonlyArrayEmpty(names) ? [] : [{ term, names }];
                          });
                          return h.div.class("stack").children(
                            Table(h, words, {
                              rows: chosen,
                              key: ({ id }) => id,
                              columns: [
                                { name: texts.titles.Customer, cell: ({ name }) => name },
                                {
                                  name: own.former,
                                  cell: ({ group }) => (group === null ? null : GroupTag(h, group)),
                                },
                                { name: own.before, isNumber: true, cell: ({ id }) => priceAt(id, "before") },
                                { name: own.after, isNumber: true, cell: ({ id }) => priceAt(id, "after") },
                              ],
                            }),
                            Array.isReadonlyArrayNonEmpty(losing) &&
                              h.div.children(
                                fields.checkbox(fields.cell("keepsTerms"), { label: own.keep }),
                                h.ul
                                  .class("small faint")
                                  .children(
                                    ...Array.map(losing, ({ names, term }) =>
                                      h.li.key(term).children(vocabulary.term[term], " – ", words.format.list(names)),
                                    ),
                                  ),
                              ),
                          );
                        },
                      }),
                      fields.finish(common.save, back),
                    );
                  },
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([Group.layer, Mark.layer, ForeseeGrouping.layer, Close.layer]));
