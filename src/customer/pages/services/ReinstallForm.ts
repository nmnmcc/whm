/** How a machine is made anew: with which system, with which key, and that it is meant. */
import { Array, Schema, String, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Finish, Outcome, Submit } from "#components/Submission";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { Reinstallation } from "#domain/Machines";
import { OwnServiceView } from "#domain/Services";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { GetReinstallation } from "./Queries.ts";
import { sizeOf } from "./Used.ts";

class Reinstall extends UiHttpApi.CommandService<Reinstall>()("customer/Reinstall", {
  ...commands,
  group: "services",
  endpoint: "reinstall",
}) {}

const Sheet = Form.about("ReinstallForm", ServiceId, {
  // What is on the disks is gone afterwards, so whoever means it names the machine.
  input: Schema.Struct({ ...Reinstallation.fields, host: Schema.NonEmptyString }),
  command: Reinstall,
  args: (written, id) => ({ params: { id }, payload: Struct.omit(written, ["host"]) }),
});

const Message = UiSchema.TaggedEnum({ Ordered: {} });

/** What else can be chosen than a key that is known here. No key is written like that. */
const other = "other";
const password = "password";

export const ReinstallForm = Html.component({
  name: "ReinstallFront",
  props: Schema.Struct({
    service: OwnServiceView,
    /** What is on its disk, if its panel tells. */ used: Schema.NullOr(Schema.Finite),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    offer: { query: GetReinstallation, args: ({ props: { service } }) => ({ params: { id: service.id } }) },
  },
})
  .make({
    init: () => null,
    update: { Ordered: ($) => $.run(going($.props.service).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { machine, vocabulary } = words.messages;
      const { confirm, erased } = texts.services.machine.reinstall;
      const { signIn } = texts.store;
      const { service, used } = h.props;
      const host = service.domain ?? service.username;
      return Loaded(h, words, h.queries.offer, ({ keys, system }) =>
        Sheet(h, {
          props: {
            subject: service.id,
            initial: { system: system?.value ?? null, sshKey: service.sshKey?.key ?? null, host: "" },
            success: vocabulary.machineActed.reinstall,
          },
          onEmit: { Sent: () => Message.Ordered() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { path, set, value } = fields.cell("sshKey");
            const isListed = value === null || Array.some(keys ?? [], ({ key }) => key === value);
            const chosen = fields.cell("system");
            const own = system?.value ?? null;
            const systems = {
              label: system === null ? "" : words.translate(system.name),
              options: Array.map(system?.values ?? [], ({ id, name }) => ({ value: id, label: words.translate(name) })),
            };
            const isMeant = String.toLowerCase(String.trim(form.whole.value.host)) === host;
            return fields.form(
              h.div.class("columns columns-s").children(
                system !== null &&
                  (own === null
                    ? fields.optionalSelect(chosen, systems)
                    : fields.select({ ...chosen, value: chosen.value ?? own }, systems)),
                keys !== null &&
                  fields.select(
                    {
                      path: `${path}-choice`,
                      value: value === null ? password : isListed ? value : other,
                      set: (key) => set(key === password ? null : key === other ? "" : key),
                    },
                    {
                      label: machine.sshKey,
                      options: [
                        ...Array.map(keys, ({ fingerprint, key, name }) => ({
                          value: key,
                          label: name === "" ? fingerprint : name,
                        })),
                        { value: other, label: texts.services.machine.reinstall.otherKey },
                        { value: password, label: signIn.password },
                      ],
                    },
                  ),
              ),
              !isListed &&
                h.div
                  .class("code")
                  .children(
                    fields.text(
                      { path, value: value ?? "", set },
                      { label: signIn.publicKey, hint: signIn.publicKeyHint },
                    ),
                  ),
              fields.text(fields.cell("host"), { label: confirm, hint: host }),
              Effects(h, words, [{ icon: "delete", name: erased, ...(used !== null && { end: sizeOf(words, used) }) }]),
              form.blamed === null && Outcome(h, words, form.submission),
              Finish(
                h,
                words,
                hrefOf(service),
                Submit(h, vocabulary.machineAction.reinstall, form.submission, "bad", !isMeant),
              ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetReinstallation.layer, Reinstall.layer]));
