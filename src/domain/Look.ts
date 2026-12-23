/**
 * How the pages, the mails and the documents look like the company that runs
 * the installation: one colour from which all others follow, and some files.
 */
import { Effect, Schema } from "effect";

import { StoreId } from "./Ids.ts";
import { expects } from "./Problem.ts";

/** A colour in the notation of the web, such as `#0a6549`. */
export const Color = Schema.TemplateLiteral(["#", Schema.String]).check(
  Schema.isPattern(/^#[0-9a-f]{6}$/i, expects("color")),
);
export type Color = typeof Color.Type;

/** The black in which the pages stand for whoever has not chosen a colour. */
export const usualColor: Color = "#0a0a0a";

/** How strong the colour of the operator is drawn: as it is, softer, stronger, or almost grey. */
export const Palette = Schema.Literals(["close", "calm", "vivid", "neutral"]);
export type Palette = typeof Palette.Type;

export const Corners = Schema.Literals(["round", "soft", "sharp"]);
export type Corners = typeof Corners.Type;

/**
 * The files that make the look: a logo for light pages, one for dark ones, one
 * for mails and documents, the icon of the tab, and the typeface of the pages.
 */
export const LookFileKind = Schema.Literals(["logo", "darkLogo", "paperLogo", "icon", "typeface"]);
export type LookFileKind = typeof LookFileKind.Type;

export const LookFileType = Schema.Literals(["svg", "png", "jpeg", "woff2"]);
export type LookFileType = typeof LookFileType.Type;

/** Mail programs show no drawings, and neither do documents. */
export const acceptedTypes: Readonly<Record<LookFileKind, ReadonlyArray<LookFileType>>> = {
  logo: ["svg", "png", "jpeg"],
  darkLogo: ["svg", "png", "jpeg"],
  paperLogo: ["png", "jpeg"],
  icon: ["svg", "png"],
  typeface: ["woff2"],
};

/** In bytes. Everyone who opens a page waits for them. */
export const largestLookFile = 1024 * 1024;

export const LookFile = Schema.Struct({
  type: LookFileType,
  /** In pixels, or in the units of a drawing. A typeface has none. */
  width: Schema.Finite,
  height: Schema.Finite,
  /** A random name, by which its store knows it, and another one for each file that is sent. */
  storedAs: Schema.String,
  /** Without one, it lies on the machine itself. */
  storeId: Schema.NullOr(StoreId).pipe(Schema.withDecodingDefaultKey(Effect.succeed(null))),
});
export type LookFile = typeof LookFile.Type;

/** Something for each of the files. */
export const forEachFile = <S extends Schema.Constraint>(schema: S) =>
  Schema.Struct({ logo: schema, darkLogo: schema, paperLogo: schema, icon: schema, typeface: schema } satisfies Record<
    LookFileKind,
    S
  >);

export const isPicture = (file: LookFile | null): file is LookFile => file !== null && file.type !== "svg";

/** No mail program and no document shows a drawing. The logo of the pages stands there if it is a picture. */
export const paperLogoOf = ({
  logo,
  paperLogo,
}: Readonly<Record<"logo" | "paperLogo", LookFile | null>>): {
  readonly kind: LookFileKind;
  readonly file: LookFile;
} | null =>
  paperLogo !== null ? { kind: "paperLogo", file: paperLogo } : isPicture(logo) ? { kind: "logo", file: logo } : null;

/** A file of the look together with its address. */
export const Shown = Schema.Struct({
  type: LookFileType,
  url: Schema.String,
  width: Schema.Finite,
  height: Schema.Finite,
});
export type Shown = typeof Shown.Type;
