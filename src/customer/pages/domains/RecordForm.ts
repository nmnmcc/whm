/** One DNS record of a domain, new or as it is, in front of the page with all of them. */
import { Array, Equal, Option, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { blank, recordFields } from "#components/domain/RecordFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { DomainId } from "#domain/Ids";
import { OwnDomainPart } from "#domain/OwnDomains";
import { Ticked } from "#domain/Questions";
import { HostName } from "#domain/Text";
import { hindering, recordKey, shortly, useOf, valueOf, ZoneRecord, ZoneView } from "#domain/Zone";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hrefOf, visit } from "./Address.ts";

export class ChangeRecords extends UiHttpApi.CommandService<ChangeRecords>()("customer/ChangeRecords", {
  ...commands,
  group: "domains",
  endpoint: "changeRecords",
}) {}

/** The domain, and the record in whose place the new one comes. */
const Subject = Schema.Struct({ id: DomainId, replaced: Schema.NullOr(ZoneRecord) });

const RecordInput = Schema.Struct({
  record: ZoneRecord,
  /** Whoever changes what the website or the mail needs says that they mean it. */
  isMeant: Ticked,
});
type Entered = typeof RecordInput.Encoded;

const written = Schema.encodeOption(ZoneRecord);
const read = Schema.decodeUnknownOption(ZoneRecord);

const OwnForm = Form.about("RecordForm", Subject, {
  input: RecordInput,
  command: ChangeRecords,
  args: ({ record }, { id, replaced }) => ({
    params: { id },
    payload: { removed: replaced === null ? [] : [replaced], added: [record] },
  }),
});
const RemoveButton = Action.make("RemoveRecord", Schema.Struct({ id: DomainId, record: ZoneRecord }), {
  command: ChangeRecords,
  args: ({ id, record }) => ({ params: { id }, payload: { removed: [record], added: [] } }),
});

const Message = UiSchema.TaggedEnum({ Changed: {} });

export const RecordForm = Html.component({
  name: "RecordFront",
  props: Schema.Struct({
    id: DomainId,
    name: HostName,
    kinds: ZoneView.fields.kinds,
    records: Schema.Array(ZoneRecord),
    replaced: Schema.NullOr(ZoneRecord),
    /** The page that it stands in front of. */
    part: OwnDomainPart,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Changed: ($) => $.run(visit($.props.name, $.props.part).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, registry } = words.messages;
      const { dns: own } = texts.domains;
      const { id, kinds, name, part, records, replaced } = h.props;
      const host = words.format.host(name);
      const use = replaced === null ? "other" : useOf(replaced);
      const others = Array.filter(records, (record) => !Equal.equals(record, replaced));
      const initial: Entered = {
        record: Option.getOrElse(Option.flatMap(Option.fromNullishOr(replaced), written), () =>
          blank(Option.getOrElse(Array.head(kinds), () => "A" as const)),
        ),
        isMeant: use === "other",
      };
      /** The records that cannot stand beside the one that is entered. */
      const clash = ({ record }: Entered) =>
        Option.match(read(record), { onNone: () => [], onSome: (wanted) => hindering(others, wanted) });

      return h.div.class("stack").children(
        OwnForm(h, {
          key: replaced === null ? "new" : recordKey(replaced),
          props: { subject: { id, replaced }, initial, success: registry.records.saved },
          onEmit: { Sent: () => Message.Changed() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { host: hostField, kind, ttl, value } = recordFields(words, fields, fields.cell("record"));
            return fields.form(
              h.div.class("columns columns-s").children(kind(kinds), ttl()),
              hostField(host),
              ...value(),
              h.div.attr("role", "status").children(
                ...Array.map(clash(form.whole.value), (record) =>
                  h.p
                    .key(recordKey(record))
                    .class("late small")
                    .children(own.clash(shortly(record), valueOf(record))),
                ),
              ),
              use !== "other" && fields.checkbox(fields.cell("isMeant"), { label: own.meant[use] }),
              fields.finish(replaced === null ? common.add : common.save, hrefOf(name, part)),
            );
          },
        }),
        replaced !== null &&
          RemoveButton(h, {
            props: {
              subject: { id, record: replaced },
              label: common.remove,
              look: "bad",
              doubt: {
                question: own.removal(shortly(replaced)),
                ...(use === "other" ? {} : { consequence: own.lost[use] }),
              },
              success: registry.records.saved,
            },
            onEmit: { Done: () => Message.Changed() },
          }),
      );
    },
  })
  .pipe(Component.provide(ChangeRecords.layer));
