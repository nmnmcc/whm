/** What is brought back from a backup, and whether one is made before. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Icon, type IconName } from "#components/Icon";
import { Words } from "#components/Words";
import { ServiceId } from "#domain/Ids";
import { OwnServiceView } from "#domain/Services";
import { type BackupPart, givesWay, Restoring, SiteBackup, SiteBackups } from "#domain/SiteBackups";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hrefOf, visit as going } from "./Address.ts";
import { SiteBackupsTag } from "./Queries.ts";
import { sizeOf } from "./Used.ts";

class RestoreBackup extends UiHttpApi.CommandService<RestoreBackup>()("customer/RestoreBackup", {
  ...commands,
  group: "services",
  endpoint: "restoreBackup",
  invalidates: () => [SiteBackupsTag],
}) {}

const Sheet = Form.about("RestoreForm", Schema.Struct({ id: ServiceId, backup: Schema.String }), {
  input: Restoring,
  command: RestoreBackup,
  args: (payload, params) => ({ params, payload }),
});

const icons = { files: "file", databases: "database", mail: "mail" } as const satisfies Readonly<
  Record<BackupPart, IconName>
>;

const Message = UiSchema.TaggedEnum({ Ordered: {} });

export const RestoreForm = Html.component({
  name: "RestoreFront",
  props: Schema.Struct({ service: OwnServiceView, shelf: SiteBackups, backup: SiteBackup }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Ordered: ($) => $.run(going($.props.service, "backups").pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { backups: own } = texts.services;
      const { backup, service, shelf } = h.props;
      const { id, megabytes, parts } = backup;
      const named = (some: SiteBackup["parts"]) => format.list(Array.map(some, (part) => own.part[part]));
      const always = Array.intersection(parts, shelf.always);
      const chosen = Array.difference(parts, always);
      const isReplaced = givesWay(shelf, id);
      return Sheet(h, {
        props: {
          subject: { id: service.id, backup: id },
          // The files are what is changed most, and what is brought back for that.
          initial: {
            parts: Array.union(Array.take(parts, 1), always),
            savesFirst: shelf.makes && !isReplaced,
          },
          success: own.begun,
        },
        onEmit: { Sent: () => Message.Ordered() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { savesFirst, parts: back } = form.whole.value;
          const known = Array.flatMap(parts, (part) =>
            Array.contains(back, part) && Array.contains(shelf.passwords, part) ? own.passwords[part] : [],
          );
          return fields.form(
            Array.isReadonlyArrayNonEmpty(always) && h.p.class("faint").children(own.always(named(always))),
            Array.isReadonlyArrayNonEmpty(chosen) &&
              fields.checks(fields.cell("parts"), {
                label: own.contents,
                options: Array.map(chosen, (part) => ({ value: part, label: own.part[part] })),
              }),
            shelf.makes &&
              fields.checkbox(fields.cell("savesFirst"), {
                label: own.savesFirst,
                hint: isReplaced ? own.givesWay : undefined,
                isOff: isReplaced,
                isSwitch: true,
              }),
            Array.isReadonlyArrayNonEmpty(known) &&
              h.div
                .class("notice notice-warn")
                .attr("role", "status")
                .children(
                  Icon(h, "key"),
                  h.div(h.p(own.oldPasswords(format.moment(backup.madeAt), format.list(known))), h.p(own.newPasswords)),
                ),
            Effects(h, words, [
              ...Array.map(back, (part) => ({ icon: icons[part], name: own.part[part], end: own.overwritten })),
              ...(savesFirst
                ? [
                    {
                      icon: "storage",
                      name: own.fresh,
                      ...(megabytes !== null && { end: sizeOf(words, megabytes) }),
                    } as const,
                  ]
                : []),
            ]),
            fields.finish(own.restore, hrefOf(service, "backups")),
          );
        },
      });
    },
  })
  .pipe(Component.provide(RestoreBackup.layer));
