/** What a customer does with several of their products at once, in the bar below the list. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Together } from "#components/domain/Together";
import { Front } from "#components/Front";
import { Chosen, Worked } from "#components/Several";
import { mayAccess } from "#domain/Access";
import { HoldingsRefusals } from "#domain/Holdings";
import { AutomaticRenewals, OwnProduct } from "#domain/OwnProducts";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListRoute, listAt } from "./Lists.ts";
import { renewalOf } from "./Renewal.ts";

class ChooseRenewals extends UiHttpApi.CommandService<ChooseRenewals>()("customer/ChooseRenewals", {
  ...commands,
  group: "account",
  endpoint: "chooseRenewals",
}) {}

const ChooseButton = Action.make("ChooseRenewals", AutomaticRenewals, {
  command: ChooseRenewals,
  args: (payload) => ({ payload }),
});

/** What some products are called at the server, which asks of services and domains apart. */
const idsOf = (products: ReadonlyArray<OwnProduct>) => ({
  services: Array.flatMap(products, (each) => (each._tag === "Service" ? [each.id] : [])),
  domains: Array.flatMap(products, (each) => (each._tag === "Domain" ? [each.id] : [])),
});

const Message = UiSchema.TaggedEnum({ Switched: { refused: HoldingsRefusals } });

export const OwnDeeds = Html.component({
  name: "OwnDeeds",
  props: Schema.Struct({ route: ListRoute, chosen: Schema.Array(OwnProduct) }),
  model: Schema.Null,
  message: Message,
  reads: { texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Switched: ($, { refused }) => $.send(Chosen, Worked({ refused: [...refused.services, ...refused.domains] })),
    },
    view: (h) => {
      const { texts, visit } = h.reads;
      const { session, site } = visit;
      const { products: own } = texts;
      const { chosen, route } = h.props;
      const may = (needed: Parameters<typeof mayAccess>[1]) => session !== null && mayAccess(session, needed);

      const renewed = Array.filter(chosen, (each) => renewalOf(each) !== null);
      /** Those that do not do so yet and that whoever looks may change. */
      const switched = (isAutomatic: boolean) =>
        idsOf(
          Array.filter(chosen, (each) => {
            const renewal = renewalOf(each);
            return (
              renewal !== null &&
              renewal.isChangeable &&
              renewal.isAutomatic !== isAutomatic &&
              (each._tag === "Domain" ? may("domains.change") : site.cancellation && may("services.change"))
            );
          }),
        );
      const button = (isAutomatic: boolean) => {
        const ids = switched(isAutomatic);
        return (
          ids.services.length + ids.domains.length > 0 &&
          ChooseButton(h, {
            key: `${isAutomatic}`,
            props: {
              subject: { ...ids, isAutomatic },
              label: isAutomatic ? own.turnOn : own.turnOff,
              ...(isAutomatic ? {} : { doubt: { question: own.turnOff, consequence: own.turnedOff } }),
            },
            onEmit: { Done: ({ result }) => Message.Switched({ refused: result }) },
          })
        );
      };
      const domains = Array.flatMap(chosen, (each) =>
        each._tag === "Domain" && Array.isReadonlyArrayNonEmpty(each.together)
          ? [Struct.pick(each, ["id", "name", "together"])]
          : [],
      );
      const withForm = listAt(route, { ...route.search, form: "domains" });

      return h.div.class("row").children(
        may("orders") &&
          Array.isReadonlyArrayNonEmpty(renewed) &&
          LinkButton(h, {
            label: own.renew,
            href: CustomerRoute.Renewals.href({ search: { renew: Array.map(renewed, ({ id }) => id) } }),
          }),
        button(true),
        button(false),
        Array.isReadonlyArrayNonEmpty(domains) &&
          h.div.key("domains").children(
            LinkButton(h, { label: own.domainSettings, href: withForm }),
            Front(h, {
              props: { title: route.search.form === "domains" ? own.domainSettings : null, name: "form" },
              slots: { form: Together(h, { props: { domains } }) },
            }),
          ),
      );
    },
  })
  .pipe(Component.provide(ChooseRenewals.layer));
