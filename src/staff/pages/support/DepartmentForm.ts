/** What is said of a department, in the parts that its page shows. */
import { Array } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import type { ReplyTargets } from "#domain/ReplyTimes";
import type { DepartmentInput } from "#domain/Support";
import { Closers, Priority } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";

export class EditDepartment extends UiHttpApi.CommandService<EditDepartment>()("staff/EditDepartment", {
  ...commands,
  group: "desk",
  endpoint: "editDepartment",
}) {}

type Values = typeof DepartmentInput.Encoded;

export const departmentFields = <M, Asked extends View.Children<M>[number]>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Values>,
  {
    asked,
    isNew,
    usual,
  }: {
    readonly isNew: boolean;
    /** What else those who write are asked, once there is a department that can ask it. */
    readonly asked: Asked;
    /** What holds for all departments, where this one says nothing else. */
    readonly usual: { readonly targets: ReplyTargets; readonly closesAfter: number | null };
  },
) => {
  const { departments: own, replyTimes } = texts.support;
  const { common, vocabulary } = words.messages;
  const { format } = words;
  const fields = Fields.of(h, words, form);
  const customersOnly = fields.cell("customersOnly");
  const hidden = fields.cell("hidden");
  const closesAfter = fields.cell("closesAfter");
  const targets = fields.cell("targets");
  const target = (which: keyof ReplyTargets, label: string) => {
    const { [which]: minutes } = usual.targets;
    return fields.optionalDuration(
      {
        path: `${targets.path}.${which}`,
        value: targets.value[which],
        set: (next) => targets.set({ ...targets.value, [which]: next }),
      },
      { label, ...(minutes === null ? {} : { none: format.worked(minutes) }) },
    );
  };

  return fields.sheet(
    Part(
      h,
      { title: own.name },
      fields.translated(fields.cell("name"), { label: own.name }),
      fields.translated(fields.cell("description"), { label: own.description }),
    ),
    Part(
      h,
      { title: own.receiving },
      fields.optionalText(fields.cell("email"), { label: own.email, type: "email" }),
      fields.select(
        {
          path: customersOnly.path,
          value: customersOnly.value ? "customers" : "everyone",
          set: (who) => customersOnly.set(who === "customers"),
        },
        {
          label: own.access,
          options: [
            { value: "everyone", label: own.everyone },
            { value: "customers", label: own.customers },
          ],
        },
      ),
      fields.entries(fields.cell("aliases"), {
        label: own.aliases,
        add: common.add,
        blank: "",
        entry: (address) => fields.text(address, { label: own.email, type: "email" }),
      }),
      fields.checkbox(fields.cell("opensByMail"), { label: own.opensByMail, isSwitch: true }),
      fields.checkbox(
        { path: hidden.path, value: !hidden.value, set: (isPublic) => hidden.set(!isPublic) },
        { label: own.isPublic, isSwitch: true },
      ),
    ),
    asked,
    Part(
      h,
      { title: own.replies },
      ...Array.map(Array.reverse(Priority.literals), (priority) => target(priority, own.first[priority])),
      target("next", replyTimes.next),
      fields.checkbox(fields.cell("confirms"), { label: own.confirms, isSwitch: true }),
    ),
    Part(
      h,
      { title: own.closing },
      fields.select(fields.cell("closedBy"), {
        label: vocabulary.ticketField.closedBy,
        options: Array.map(Closers.literals, (value) => ({ value, label: vocabulary.closers[value] })),
      }),
      fields.optionalInteger(closesAfter, {
        label: own.closesAfter,
        unit: texts.setup.settings.units.hours(format.count(closesAfter.value ?? usual.closesAfter ?? 0)),
        ...(usual.closesAfter === null ? {} : { none: format.number(usual.closesAfter) }),
      }),
      fields.checkbox(fields.cell("asksOpinion"), { label: own.asksOpinion, isSwitch: true }),
    ),
    isNew ? fields.finish(common.save, StaffRoute.Departments.href()) : fields.save(),
  );
};
