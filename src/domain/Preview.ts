/** How the pages for customers would be if the draft of the rules held, which is shown beside the forms for them. */
import { Schema } from "effect";
import { UrlParams } from "effect/http";

import { Language } from "./Language.ts";
import { Color, Corners, Palette } from "./Look.ts";

/** What is shown: a page as visitors find it, the one that they find while the pages are closed, or a mail. */
export const PreviewPage = Schema.Literals(["home", "store", "signIn", "closed", "mail"]);
export type PreviewPage = typeof PreviewPage.Type;

/** What the address of a preview says. */
export const Preview = Schema.Struct({
  page: PreviewPage,
  language: Language,
  mode: Schema.Literals(["light", "dark"]),
  // Colours are seen while they are chosen. All else is as it waits in the draft.
  brandColor: Schema.optionalKey(Color),
  brandPalette: Schema.optionalKey(Palette),
  brandCorners: Schema.optionalKey(Corners),
});
export type Preview = typeof Preview.Type;

export const previewPath = "/admin/preview";

/**
 * Where a preview is, below the address of the installation. Its parts always
 * have the same order, as a frame loads whatever has another address anew.
 */
export const previewOf = ({ brandColor, brandCorners, brandPalette, language, mode, page }: Preview): `/${string}` =>
  `${previewPath}?${UrlParams.toString({ page, language, mode, brandColor, brandPalette, brandCorners })}`;
