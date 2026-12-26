/** The name to which an address of a machine leads back, as mail servers ask for it. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { MachineAddress, ReverseName } from "#domain/Machines";
import { OwnServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { networkIn } from "./Machine.ts";

class NameAddress extends UiHttpApi.CommandService<NameAddress>()("customer/NameAddress", {
  ...commands,
  group: "services",
  endpoint: "nameAddress",
}) {}

const Sheet = Form.about("ReverseForm", ServiceId, {
  input: ReverseName,
  command: NameAddress,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Named: {} });

export const ReverseForm = Html.component({
  name: "ReverseFront",
  props: Schema.Struct({ service: OwnServiceView, about: MachineAddress }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Named: ($) => $.run(going($.props.service).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { about, service } = h.props;
      // The machine chooses its addresses in a network by itself, and most take the first one.
      const network = networkIn(about.address);
      return Sheet(h, {
        props: {
          subject: service.id,
          initial: { address: network === null ? about.address : `${network}1`, name: about.reverse },
        },
        onEmit: { Sent: () => Message.Named() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            network !== null && fields.text(fields.cell("address"), { label: texts.services.service.ip }),
            fields.optionalText(fields.cell("name"), {
              label: texts.store.domain.hostname,
              hint: texts.services.machine.usualName,
            }),
            fields.finish(words.messages.common.save, hrefOf(service)),
          );
        },
      });
    },
  })
  .pipe(Component.provide(NameAddress.layer));
