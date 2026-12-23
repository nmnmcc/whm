/** The colour of the company and what follows from it, with how that looks by day and by night. */
import { Array, Option, Schema, String } from "effect";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Color, Corners, Palette } from "#domain/Look";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { mainStyle } from "#style/Colors";

type Values = typeof SettingsForm.Encoded;

const colorIn = Schema.decodeUnknownOption(Color);

/** Parts of a page in the colours that are chosen, before anybody else sees them. */
const Sample = <M>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  company: string,
  { brandColor, brandCorners, brandPalette }: Values,
) =>
  Option.match(colorIn(brandColor), {
    onNone: () => null,
    onSome: (color) =>
      h.div.class("look-samples").children(
        ...Array.map(["light", "dark"] as const, (mode) =>
          h.div
            .key(mode)
            .class("look-sample")
            .style({ colorScheme: mode, ...mainStyle({ color, palette: brandPalette }, mode === "dark") })
            .attrs({ inert: "", "data-corners": brandCorners })
            .children(
              h.div.class("look-sample-title").children(company),
              h.div
                .class("look-sample-card")
                .children(
                  h.p(setup.look.sampleText),
                  h.p(h.span.class("look-sample-link").children(setup.look.sampleLink)),
                ),
              h.div
                .class("row")
                .children(
                  Button(h, { label: setup.look.sampleButton, look: "main" }),
                  Button(h, { label: setup.look.sampleOther }),
                ),
            ),
        ),
      ),
  });

export const lookFields = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  form: Fields.Parts<Values>,
  said: (name: keyof Values) => Fields.Labelled,
) => {
  const { look, settings } = texts.setup;
  const { path, set, value } = fields.cell("brandColor");
  const color: Form.Cell<string, Values> = {
    path,
    value,
    // What is being typed is no colour yet, and the form says so.
    set: (typed) => set(`#${String.replace(/^#/, "")(typed)}`),
  };
  return [
    fields.group(
      "colors",
      { label: settings.groups.colors },
      h.div
        .class("look-color")
        .children(
          form.written(
            h.input.class("look-color-chooser").attrs({ type: "color", "aria-label": said("brandColor").label }),
            { ...color, path: "brandColorChooser", value: Option.getOrElse(colorIn(value), () => "#000000") },
          ),
          fields.text(color, said("brandColor")),
        ),
      fields.select(fields.cell("brandPalette"), {
        ...said("brandPalette"),
        options: Array.map(Palette.literals, (palette) => ({ value: palette, label: look.palette[palette] })),
      }),
      fields.select(fields.cell("brandCorners"), {
        ...said("brandCorners"),
        options: Array.map(Corners.literals, (corners) => ({ value: corners, label: look.corners[corners] })),
      }),
      Sample(h, texts, form.whole.value.companyName, form.whole.value),
    ),
    fields.group(
      "sheet",
      { label: settings.groups.sheet },
      h.div.class("code").children(fields.area(fields.cell("ownStyles"), { ...said("ownStyles"), rows: 8 })),
    ),
  ];
};
