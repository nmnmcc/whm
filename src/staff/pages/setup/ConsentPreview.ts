/** What visitors would be asked about the scripts of other makers by what a form says, beside that form. */
import { Array, Option, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { ConsentQuestion } from "#components/ConsentQuestion";
import type { Wording } from "#components/Words";
import { countingScript, ownScriptAs } from "#domain/Others";
import { Settings, type SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

const read = Schema.decodeOption(
  Schema.Struct(Struct.pick(Settings.fields, ["ownScript", "statistics", "statisticsAsks"])),
);

export const ConsentPreview = <M>(
  h: Html.H<M>,
  words: Wording,
  { settings, setup }: StaffTexts,
  values: typeof SettingsForm.Encoded,
) => {
  const { common, others: own } = words.messages;
  const asking = Option.map(read(values), ({ ownScript, statistics, statisticsAsks }) =>
    Array.filter(
      [
        ...(statistics === null ? [] : [countingScript(statistics, statisticsAsks)]),
        ...(ownScript === null ? [] : [ownScriptAs(ownScript)]),
      ],
      ({ asks }) => asks,
    ),
  );
  return h.aside.class("card stack stays").children(
    h.h2(setup.settings.others.window),
    ...Option.match(asking, {
      // As long as something is no value, nobody could be asked about it.
      onNone: () => [h.p.class("faint").children(common.nothing)],
      onSome: (scripts) =>
        Array.isReadonlyArrayNonEmpty(scripts)
          ? [
              h.div
                .class("stack")
                .attr("inert", "")
                .children(
                  h.h3(own.title),
                  ConsentQuestion(h, words, scripts),
                  values.privacyUrl !== null && h.p(h.a.children(settings.setting.privacyUrl.label)),
                  h.div.class("row").children(Button(h, { label: own.allow }), Button(h, { label: own.decline })),
                ),
            ]
          : [h.p.class("faint").children(common.nothing)],
    }),
  );
};
