/** The colour of the company and what follows from it. */
import { Array, Number, Option, Schema, String, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Facts } from "#components/Show";
import type { Wording } from "#components/Words";
import { Color, Corners, Palette } from "#domain/Look";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { black, schemeOf, white } from "#style/Colors";
import { contrastOf } from "#style/Shade";

type Values = typeof SettingsForm.Encoded;

const colorIn = Schema.decodeUnknownOption(Color);

/** The brand that the form says, as far as it is one. */
const brandIn = ({ brandColor, brandPalette }: Values) =>
  Option.map(colorIn(brandColor), (color) => ({ color, palette: brandPalette }));

/** What of the look is chosen in the form, for a preview. What is still being typed is no colour. */
export const chosenIn = (values: Values) => ({
  ...Option.match(colorIn(values.brandColor), { onNone: () => ({}), onSome: (brandColor) => ({ brandColor }) }),
  ...Struct.pick(values, ["brandCorners", "brandPalette"]),
});

export const lookFields = <M>(
  h: Html.H<M>,
  { format, messages }: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  form: Fields.Parts<Values>,
  said: (name: keyof Values) => Fields.Labelled,
  /** The colour of the version that holds. */
  published: Color,
) => {
  const { look, settings } = texts.setup;
  const { path, set, value } = fields.cell("brandColor");
  const brand = brandIn(form.whole.value);
  /** How well the main colour can be read on a page, which is drawn with another one at night. */
  const contrastOn = (ground: Color, isDark: boolean) =>
    Option.match(brand, {
      onNone: () => "–",
      onSome: (some) => `${format.decimal(Number.round(contrastOf(schemeOf(some, isDark).main, ground), 1))} : 1`,
    });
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
      value !== published &&
        h.div.class("row").children(
          h.span(look.published(published)),
          form.control(h, "takeColorBack", (within, tell) =>
            Button(within, { label: messages.common.undo, look: "text", onPress: tell(set(published)) }),
          ),
        ),
      fields.select(fields.cell("brandPalette"), {
        ...said("brandPalette"),
        options: Array.map(Palette.literals, (palette) => ({ value: palette, label: look.palette[palette] })),
      }),
      Facts(h, [
        [look.onWhite, contrastOn(white, false)],
        [look.onBlack, contrastOn(black, true)],
      ]),
    ),
    fields.radios(fields.cell("brandCorners"), {
      ...said("brandCorners"),
      options: Array.map(Array.reverse(Corners.literals), (corners) => ({
        value: corners,
        label: look.corners[corners],
      })),
    }),
    fields.group(
      "sheet",
      { label: settings.groups.sheet },
      h.div.class("code").children(fields.area(fields.cell("ownStyles"), { ...said("ownStyles"), rows: 8 })),
    ),
  ];
};
