/** The records of a domain at its registrar, which are all sent together. */
import { Array, Match, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import { HostName } from "#domain/Text";
import { type RecordKind, ZoneInput } from "#domain/Zone";

import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";
import { OwnServers } from "./OwnServers.ts";

class GetRecords extends UiHttpApi.QueryService<GetRecords>()("registrar/GetRecords", {
  ...asked,
  endpoint: "records",
}) {}
class SetRecords extends UiHttpApi.CommandService<SetRecords>()("registrar/SetRecords", {
  ...told,
  endpoint: "setRecords",
}) {}

const ZoneForm = Form.about("ZoneForm", DomainId, {
  input: ZoneInput,
  command: SetRecords,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ZoneInput);

type Written = (typeof ZoneInput.Encoded)["records"][number];

/** A record of a kind, for a name. Every registrar takes four hours, though some take no less than two. */
const blank = (kind: RecordKind, { host, ttl }: Pick<Written, "host" | "ttl"> = { host: "", ttl: 14_400 }): Written => {
  const all = { host, ttl };
  const server = { target: "", priority: 10 };
  return Match.value(kind).pipe(
    Match.withReturnType<Written>(),
    Match.whenOr("A", "AAAA", (_tag) => ({ ...all, _tag, address: "" })),
    Match.when("CNAME", (_tag) => ({ ...all, _tag, target: "" })),
    Match.when("MX", (_tag) => ({ ...all, ...server, _tag })),
    Match.when("TXT", (_tag) => ({ ...all, _tag, text: "" })),
    Match.when("SRV", (_tag) => ({ ...all, ...server, _tag, weight: 0, port: noNumber })),
    Match.when("Redirect", (_tag) => ({ ...all, _tag, url: "", isPermanent: false })),
    Match.when("Frame", (_tag) => ({ ...all, _tag, url: "" })),
    Match.exhaustive,
  );
};

export const Records = Html.component({
  name: "DomainRecords",
  props: Schema.Struct({ id: DomainId, name: HostName }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { records: { query: GetRecords, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { id, name } = h.props;
      const { common, registry } = words.messages;
      const own = registry.records;

      const ZoneFields = (form: Fields.Parts<typeof ZoneInput.Encoded>, kinds: ReadonlyArray<RecordKind>) => {
        const fields = Fields.of(h, words, form);
        type Line<A> = Form.Cell<A, typeof ZoneInput.Encoded>;

        const server = <A extends { readonly target: string; readonly priority: number }>(
          line: Line<A>,
          label: string,
        ) => [
          fields.text(Form.at(line, "target"), { label }),
          fields.integer(Form.at(line, "priority"), { label: own.priority, hint: own.priorityHint }),
        ];
        const valueOf = (line: Line<Written>) =>
          Match.valueTags(line.value, {
            A: (value) => [fields.text(Form.at({ ...line, value }, "address"), { label: own.address })],
            AAAA: (value) => [fields.text(Form.at({ ...line, value }, "address"), { label: own.address })],
            CNAME: (value) => [fields.text(Form.at({ ...line, value }, "target"), { label: own.target.CNAME })],
            MX: (value) => server({ ...line, value }, own.target.MX),
            TXT: (value) => [fields.text(Form.at({ ...line, value }, "text"), { label: own.text })],
            SRV: (value) => [
              ...server({ ...line, value }, own.target.SRV),
              fields.integer(Form.at({ ...line, value }, "weight"), { label: own.weight }),
              fields.integer(Form.at({ ...line, value }, "port"), { label: own.port }),
            ],
            Redirect: (value) => [
              fields.text(Form.at({ ...line, value }, "url"), { label: own.url, type: "url" }),
              fields.checkbox(Form.at({ ...line, value }, "isPermanent"), {
                label: own.isPermanent,
                hint: own.isPermanentHint,
              }),
            ],
            Frame: (value) => [fields.text(Form.at({ ...line, value }, "url"), { label: own.url, type: "url" })],
          });
        const kindOf = (line: Line<Written>): Line<RecordKind> => ({
          path: `${line.path}.kind`,
          value: line.value._tag,
          set: (kind) => line.set(blank(kind, line.value)),
        });

        return fields.form(
          fields.entries(fields.cell("records"), {
            label: own.label,
            hint: own.hostHint(words.format.host(name)),
            add: own.add,
            blank: blank("A"),
            entry: (line) =>
              h.div.class("row").children(
                fields.select(kindOf(line), {
                  label: own.kind,
                  options: Array.map(kinds, (value) => ({ value, label: own.kinds[value] })),
                }),
                fields.text(Form.at(line, "host"), { label: own.host }),
                ...valueOf(line),
                fields.integer(Form.at(line, "ttl"), { label: own.ttl }),
              ),
          }),
          fields.submit(common.save),
        );
      };

      return Loaded(h, words, h.queries.records, ({ isServed, kinds, others, records }) =>
        h.div.class("stack stack-l").children(
          !isServed && OwnServers(h, { props: { id, name } }),
          records !== null &&
            ZoneForm(h, {
              props: { subject: id, initial: filled({ records }), success: own.saved },
              view: (form) => ZoneFields(form, kinds),
            }),
          Array.isReadonlyArrayNonEmpty(others) &&
            h.section
              .class("stack")
              .children(
                h.p(own.others),
                h.ul.children(...Array.map(others, (line, index) => h.li.key(`${index}`).children(h.code(line)))),
              ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetRecords.layer, SetRecords.layer]));
