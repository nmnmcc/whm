/**
 * What the registries of domains ask beside the registrant. The registrar of a
 * domain says what that is, also one that is a plugin, so nothing about any
 * extension is known here. What is kept with a domain is checked by what its
 * registrar asks at that moment, as either may have changed.
 */
import { Array, Effect, Equal, Option, Predicate, Record } from "effect";

import type { Answers, AskedField } from "#domain/CustomFields";
import type { RegistrarName } from "#domain/Modules";
import { type RegistryField, type RegistryValues, valuesOf } from "#domain/RegistryFields";
import type { Extension } from "#domain/Text";
import type { InEach } from "#domain/Translated";

import { answering } from "./CustomFields.ts";
import { registrarOf } from "./plugins/Registry.ts";
import type { Wording } from "./Wording.ts";

/** Where something is asked: a domain, or an extension of which one is ordered. */
interface Place {
  readonly registrar: RegistrarName | null;
  readonly extension: Extension;
}

/** The fields that the registrar has for an extension. Without a registrar, staff know what they have to tell. */
export const askedAt = Effect.fn("RegistryFields.askedAt")(function* ({ extension, registrar }: Place) {
  if (Predicate.isNull(registrar)) return [];
  const { nature } = yield* registrarOf(registrar);
  return Option.getOrElse(Record.get(nature.fields, extension), (): ReadonlyArray<RegistryField> => []);
});

const only = <A>({ find }: Pick<Wording, "find">, text: InEach<A>): InEach<A> => {
  const found = find(text);
  return found === undefined ? {} : Record.singleton(found.language, found.text);
};

/** A field in the one language of its reader, as nobody needs the others. */
export const readBy =
  (wording: Pick<Wording, "find">) =>
  ({ description, key, name, required, shape }: RegistryField): AskedField => ({
    key,
    required,
    name: only(wording, name),
    description: only(wording, description),
    shape:
      shape._tag === "Choice"
        ? { ...shape, choices: Array.map(shape.choices, ({ text, value }) => ({ value, text: only(wording, text) })) }
        : shape,
  });

/**
 * What a domain has once these answers are taken. The answers that are missing
 * stay as they are kept, and all of it has to be what the registry asks:
 * whoever orders a domain cannot leave it to its registrar to refuse it.
 */
export const answeredAt = Effect.fn("RegistryFields.answeredAt")(function* (
  place: Place,
  kept: RegistryValues,
  answers: Answers,
) {
  const asked = yield* askedAt(place);
  const values = valuesOf(
    yield* answering(
      Array.map(asked, (field) => [field, kept[field.key]]),
      answers,
    ),
  );
  return {
    values,
    /** Whether something changes that the registry can still be told. */
    isNews: Array.some(asked, ({ isChangeable, key }) => isChangeable && !Equal.equals(kept[key], values[key])),
  };
});
