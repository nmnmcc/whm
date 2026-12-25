/** What is asked before a campaign goes out: when, to how many, in which language each of them reads it, and how long it takes. */
import { Array, Duration, Number, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close } from "#components/Front";
import { Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CampaignStart, CampaignView, Readership } from "#domain/Campaigns";
import { CampaignId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { find } from "#domain/Translated";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class StartCampaign extends UiHttpApi.CommandService<StartCampaign>()("staff/StartCampaign", {
  ...commands,
  group: "campaigns",
  endpoint: "start",
}) {}

const StartForm = Form.about("StartForm", CampaignId, {
  input: CampaignStart,
  command: StartCampaign,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Started: {} });

export const CampaignSending = Html.component({
  name: "CampaignSending",
  props: Schema.Struct({ campaign: CampaignView, readership: Readership }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Started: ($) => $.run(Close.make({ name: "form" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns: own } = texts;
      const { format, house } = words;
      const { campaign, readership } = h.props;
      const { draft, id, minutes, portion } = campaign;
      const portions = Math.ceil(readership.customers / portion);
      /** Who has none in their language reads that of the house. */
      const readBy = (language: Language) => find(draft, [language, house])?.language ?? house;
      const written = Array.flatMap(Language.literals, (language) => {
        const readers = Array.filter(readership.languages, (each) => readBy(each.language) === language);
        const customers = Number.sumAll(Array.map(readers, Struct.get("customers")));
        return customers === 0 ? [] : [{ language, readers, customers }];
      });
      return h.div.class("stack stack-l").children(
        Facts(h, [
          [own.mail, find(draft, [house])?.text.subject ?? ""],
          [own.portions, format.number(portions)],
          [own.duration, portions > 1 ? format.duration(Duration.minutes((portions - 1) * minutes)) : null],
        ]),
        Table(h, words, {
          rows: written,
          empty: { text: own.nobody, add: null },
          key: Struct.get("language"),
          columns: [
            { name: own.text, cell: ({ language }) => endonyms[language] },
            {
              name: own.languages,
              cell: ({ readers }) =>
                format.list(
                  Array.map(readers, ({ customers, language }) => `${endonyms[language]} ${format.number(customers)}`),
                ),
            },
            { name: own.recipients, cell: ({ customers }) => format.number(customers), isNumber: true },
          ],
        }),
        StartForm(h, {
          props: { subject: id, initial: { at: null } },
          onEmit: { Sent: () => Message.Started() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.optionalMoment(fields.cell("at"), { label: own.at, hint: own.atHint }),
              fields.submit(own.send(format.count(readership.customers))),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([Close.layer, StartCampaign.layer]));
