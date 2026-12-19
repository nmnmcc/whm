/** Why another system did not do what it was asked to. */
import { Effect, Schema } from "effect";

export class ModuleError extends Schema.TaggedError<ModuleError, { readonly brand: unique symbol }>()("ModuleError", {
  /**
   * - `Unreachable`: there was no answer, or one that makes no sense. It may work later.
   * - `Refused`: the system said no, and will say so again.
   * - `Unsupported`: the system has no such function.
   */
  reason: Schema.Literals(["Unreachable", "Refused", "Unsupported"]),
  /** In the words of the other system, without any secret. */
  detail: Schema.String,
}) {}

export const isRefusal = ({ reason }: ModuleError): boolean => reason === "Refused";

export const refused = (detail: string) => Effect.fail(new ModuleError({ reason: "Refused", detail }));
export const unreachable = (detail: string) => Effect.fail(new ModuleError({ reason: "Unreachable", detail }));
export const unsupported = (detail: string) => Effect.fail(new ModuleError({ reason: "Unsupported", detail }));
