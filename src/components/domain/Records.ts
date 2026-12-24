/** The records of a domain at its registrar, which are all sent together. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { type RecordKind, ZoneInput } from "#domain/Zone";

import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";
import { OwnServers } from "./OwnServers.ts";
import { blank, recordFields } from "./RecordFields.ts";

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
      const { registry } = words.messages;
      const own = registry.records;

      const ZoneFields = (form: Fields.Parts<typeof ZoneInput.Encoded>, kinds: ReadonlyArray<RecordKind>) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.entries(fields.cell("records"), {
            label: own.label,
            add: own.add,
            blank: blank("A"),
            entry: (line) => {
              const { host, kind, ttl, value } = recordFields(words, fields, line);
              return h.div.class("row").children(kind(kinds), host(words.format.host(name)), ...value(), ttl());
            },
          }),
          fields.save(),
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
