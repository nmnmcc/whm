/** Text within HTML and the like, where it must not become markup. */
import { flow, String } from "effect";

export const escaped: (text: string) => string = flow(
  String.replaceAll("&", "&amp;"),
  String.replaceAll("<", "&lt;"),
  String.replaceAll(">", "&gt;"),
  String.replaceAll('"', "&quot;"),
  String.replaceAll("'", "&#39;"),
);
