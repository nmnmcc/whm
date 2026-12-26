/** Leads a domain of the account on to one of its websites: what goes on, what that takes the place of, and the button. */
import { Array, Effect, Option, pipe, Schema, Struct } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { OwnServers } from "#components/domain/OwnServers";
import { type Effect as Following, Effects } from "#components/Effects";
import { changing } from "#components/Everything";
import { Failure } from "#components/Failure";
import { Arriving } from "#components/Loaded";
import { Words } from "#components/Words";
import { DomainId, ServiceId } from "#domain/Ids";
import { Lead, passingOn, redirecting } from "#domain/SiteLeads";
import { namesAt } from "#domain/SiteMail";
import { HostName } from "#domain/Text";
import { ForwardsChange, shortly, valueOf, ZoneChange } from "#domain/Zone";

import { CustomerClient } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetForwards, GetRecords } from "../domains/Queries.ts";
import { LeadParts } from "./LeadParts.ts";
import { GetMail } from "./Queries.ts";

const Changes = Schema.Struct({
  id: DomainId,
  name: HostName,
  /** Nothing for what stays as it is. */
  records: Schema.NullOr(ZoneChange),
  forwards: Schema.NullOr(ForwardsChange),
});

/** Changes both at the registrar, which has them apart. */
class ChangeLeads extends Command.Service<ChangeLeads>()("customer/ChangeLeads", {
  ...changing,
  args: Struct.omit(Changes.fields, ["name"]),
  error: Failure,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ domains }) =>
        ({ forwards, id, records }) =>
          Effect.gen(function* () {
            const params = { id };
            if (records !== null) yield* domains.changeRecords({ params, payload: records });
            if (forwards !== null) yield* domains.changeForwards({ params, payload: forwards });
          }).pipe(HttpApiClientError.wrap),
    ),
  );
}

const LeadButton = Action.make("LeadOn", Changes, {
  command: ChangeLeads,
  args: Struct.omit(["name"]),
  backTo: ({ name }) => CustomerRoute.Domain.href({ params: { name } }),
});

export const LeadOn = Html.component({
  name: "LeadOnFields",
  props: Schema.Struct({
    id: DomainId,
    name: HostName,
    site: HostName,
    serviceId: ServiceId,
    /** Whether the website has mail that whoever looks may see. */
    hasMail: Schema.Boolean,
  }),
  /** What was chosen. Until then it is all that the domain is able to. */
  model: Schema.Struct({ lead: Schema.NullOr(Lead) }),
  message: UiSchema.TaggedEnum({ Chosen: { lead: Lead } }),
  reads: { words: Words, texts: Texts },
  queries: {
    zone: { query: GetRecords, args: ({ props: { id } }) => ({ params: { id } }) },
    forwarding: { query: GetForwards, args: ({ props: { id } }) => ({ params: { id } }) },
    mail: {
      query: GetMail,
      args: ({ props: { hasMail, serviceId } }) => (hasMail ? { params: { id: serviceId } } : undefined),
    },
  },
})
  .make({
    init: () => ({ lead: null }),
    update: { Chosen: (_, { lead }) => ({ lead }) },
    view: (h, { lead: chosen }) => {
      const { texts, words } = h.reads;
      const { newDomain: own } = texts.services;
      const { forwarding: mailTexts } = texts.domains;
      const { common } = words.messages;
      const { hasMail, id, name, site } = h.props;
      const { forwarding, mail, zone } = h.queries;
      const isKnown =
        !AsyncResult.isInitial(zone) &&
        !AsyncResult.isInitial(forwarding) &&
        (!hasMail || !AsyncResult.isInitial(mail));
      const records = pipe(
        AsyncResult.value(zone),
        Option.filter(({ isServed, kinds }) => isServed && Array.contains(kinds, "Redirect")),
        Option.map((told) => told.records ?? []),
        Option.getOrNull,
      );
      const names = Option.match(AsyncResult.value(mail), { onNone: () => [], onSome: (told) => namesAt(site, told) });
      const forwards = pipe(
        AsyncResult.value(forwarding),
        Option.filter(({ isServed }) => isServed && Array.isReadonlyArrayNonEmpty(names)),
        // Whoever was asked already is not asked again.
        Option.map(({ awaited, forwards: now }) => [
          ...(now ?? []),
          ...Array.map(awaited, ({ mailbox, target }) => ({ mailbox, target })),
        ]),
        Option.getOrNull,
      );
      const isElsewhere =
        Option.exists(AsyncResult.value(zone), ({ isServed }) => !isServed) ||
        Option.exists(AsyncResult.value(forwarding), ({ isServed }) => !isServed);
      const can = { web: records !== null, mail: forwards !== null };
      const lead: Lead = chosen ?? { web: can.web ? "permanent" : null, mail: can.mail };

      const ofRecords = records === null || lead.web === null ? null : redirecting(records, site, lead.web);
      const ofForwards = forwards === null || !lead.mail ? null : passingOn(forwards, site, names);
      const count = (all: ReadonlyArray<unknown> = []) => words.format.number(all.length);
      const follows: ReadonlyArray<Following> = [
        ...Array.map(ofRecords?.removed ?? [], (record) => ({
          icon: "delete" as const,
          name: shortly(record),
          end: valueOf(record),
        })),
        ...Array.map(ofForwards?.removed ?? [], ({ mailbox, target }) => ({
          icon: "delete" as const,
          name: `${mailbox}@${words.format.host(name)}`,
          end: target,
        })),
        ...(ofForwards === null || Array.isReadonlyArrayEmpty(ofForwards.added)
          ? []
          : [{ icon: "mail" as const, name: mailTexts.mail, end: count(ofForwards.added) }]),
      ];
      const isDone =
        isKnown &&
        Array.every([ofRecords, ofForwards], (change) => change === null || change.added.length === 0) &&
        (lead.web !== null || lead.mail);

      return h.div.class("form-rest").children(
        h.div.class("stack stack-l").children(
          isElsewhere && OwnServers(h, { props: { id, name } }),
          ...(isKnown
            ? LeadParts(h, words, texts, {
                can,
                lead,
                site,
                onChosen: (next) => ({ _tag: "Chosen" as const, lead: next }),
              })
            : [Arriving(h, words)]),
        ),
        h.aside.class("stack stack-l sum").children(
          Array.isReadonlyArrayNonEmpty(follows) && Effects(h, words, follows),
          isDone && h.p.class("faint").children(own.done),
          LeadButton(h, {
            props: {
              subject: { id, name, records: ofRecords, forwards: ofForwards },
              label: common.save,
              look: "main",
              isOff: !isKnown || isDone || (ofRecords === null && ofForwards === null),
              object: words.format.host(name),
              success: own.done,
            },
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([GetRecords.layer, GetForwards.layer, GetMail.layer, ChangeLeads.layer]));
