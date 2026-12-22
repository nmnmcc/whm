/** What is written down about a customer, in parts. Each is changed by itself, so that nobody undoes what others do meanwhile. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { keptFacts } from "#components/CustomFields";
import { peppolIdText } from "#components/Electronic";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Breaking, Empty, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { endonyms } from "#domain/Language";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { GroupTag } from "../../Links.ts";
import { type ProfilePart, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "../logs/ActivityText.ts";
import { Days, LogLine } from "../logs/Log.ts";
import { type Customer, CustomerPage, GetCustomer } from "./Frame.ts";
import { ListGroups } from "./Groups.ts";
import { needOf, ProfileForm } from "./ProfileForm.ts";

class ListConsents extends UiHttpApi.QueryService<ListConsents>()("staff/ListConsents", {
  ...queries,
  group: "customers",
  endpoint: "consents",
}) {}
const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerProfile: address } = Router.navigable(StaffRoute);

export const CustomerProfile = Html.component({
  name: "CustomerProfile",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerProfile"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    groups: { query: ListGroups, args: () => ({}) },
    consents: { query: ListConsents, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, entrance, vocabulary } = messages;
      const { activities: log } = texts.logs;
      const { edit, parts } = texts.customers.profile;
      const own = texts.customers.fields;
      const { params, search } = h.props.route;

      const opening = (part: ProfilePart, label: string) =>
        visit.may(needOf(part)) &&
        LinkButton(h, {
          label,
          ...Action.looks.plain,
          href: StaffRoute.CustomerProfile.href({ params, search: { edit: part } }),
        }).attr("aria-label", edit[part]);

      const given = (value: string | null) => (value === null || value === "" ? common.notGiven : value);
      const answer = (isSo: boolean) => (isSo ? common.yes : common.no);

      const factsIn = {
        contact: ({ company, email, name, phone }: Customer) =>
          Facts(h, [
            [own.name, name],
            [own.company, company === "" ? common.notGiven : Copyable(h, { props: { text: company, isName: true } })],
            [entrance.signIn.email, h.div.class("row").children(Breaking(h, email), opening("email", edit.email))],
            [own.phone, phone === null ? common.notGiven : h.span.class("whole").children(format.phone(phone))],
          ]),
        address: ({ address: place, postal }: Customer) =>
          place === null
            ? h.p.class("faint").children(common.notGiven)
            : h.div.children(
                ...Array.map([...postal, format.country(place.country)], (line, index) =>
                  h.div.key(`${index}`).children(line),
                ),
              ),
        billing: ({ currency, gateway, groupId, taxId }: Customer) =>
          Facts(h, [
            [own.taxId, given(taxId)],
            [own.currency, format.currency(currency)],
            [
              own.group,
              Option.match(
                Option.flatMap(
                  AsyncResult.value(h.queries.groups),
                  Array.findFirst(({ id }) => id === groupId),
                ),
                { onNone: () => common.none, onSome: (group) => GroupTag(h, group) },
              ),
            ],
            [own.gateway, gateway === null ? common.none : moduleName(gateway, words.naming)],
          ]),
        einvoices: ({ receiving: { format: kind, leitwegId, peppolId, reference } }: Customer) =>
          Facts(h, [
            [
              common.einvoice.format,
              kind === null
                ? common.einvoice.usual(vocabulary.einvoiceFormat[visit.site.einvoices.usual])
                : vocabulary.einvoiceFormat[kind],
            ],
            [common.einvoice.leitwegId, given(leitwegId)],
            [common.einvoice.reference, given(reference)],
            [common.einvoice.peppolValue, given(peppolId === null ? null : peppolIdText(peppolId))],
          ]),
        communication: ({ entryLinks, language, marketing, timeZone }: Customer) =>
          Facts(h, [
            [own.language, endonyms[language]],
            [own.timeZone, timeZone ?? own.timeZoneNone],
            [own.marketing, answer(marketing)],
            [own.entryLinks, answer(entryLinks)],
          ]),
        questions: ({ fields }: Customer) =>
          Facts(
            h,
            Array.map(keptFacts(words, fields), ([name, value]) => [name, given(value)] as const),
          ),
      };

      const part = (name: Exclude<ProfilePart, "email">, customer: Customer) =>
        h.div
          .key(name)
          .class("card")
          .children(Part(h, { title: parts[name], more: opening(name, common.edit) }, factsIn[name](customer)));

      const consents = Part(
        h,
        { title: own.consents },
        Loaded(h, words, h.queries.consents, (entries) =>
          Array.isReadonlyArrayNonEmpty(entries)
            ? Days(h, h.reads, entries, ({ activity, actor, createdAt, id, ip, name, program }) =>
                LogLine(h, words, {
                  id,
                  title: activityText(h.reads, activity),
                  about: [name ?? vocabulary.actorKind[actor], program === null ? "" : log.withKey(program), ip],
                  createdAt,
                  icon: "how_to_reg",
                }),
              )
            : Empty(h, { icon: "how_to_reg", text: own.noConsents }),
        ),
      );

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerProfile", (customer) => {
        const which = search.edit !== undefined && visit.may(needOf(search.edit)) ? search.edit : null;
        return h.div.class("stack-l stack").children(
          h.div
            .class("columns columns-l")
            .children(
              part("contact", customer),
              part("address", customer),
              part("billing", customer),
              part("einvoices", customer),
              part("communication", customer),
              Array.isReadonlyArrayNonEmpty(customer.fields) && part("questions", customer),
            ),
          Front(h, {
            props: { name: "edit", title: which === null ? null : edit[which] },
            slots: {
              form:
                which === null
                  ? null
                  : ProfileForm(h, { props: { customer, part: which }, onEmit: { Saved: () => Message.Saved() } }),
            },
          }),
          consents,
        );
      });
    },
  })
  .pipe(Component.provide([ListConsents.layer, GetCustomer.layer, ListGroups.layer]));
