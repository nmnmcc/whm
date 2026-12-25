/** How a rule of the operator is changed where it stands alone, as its schema has it. */
import { Array, Option, Predicate, Schema, SchemaAST } from "effect";

import { markOf } from "./Modules.ts";
import { counts, RuleUnit } from "./Settings.ts";
import { type RuleName, RulesChange } from "./SettingsVersions.ts";

export type RuleInput =
  | { readonly _tag: "Flag" }
  | { readonly _tag: "Choice"; readonly choices: ReadonlyArray<string> }
  | { readonly _tag: "Count"; readonly unit: RuleUnit; readonly isOptional: boolean };

const isUnit = Schema.is(RuleUnit);

const countOf = (ast: SchemaAST.AST, isOptional: boolean): Option.Option<RuleInput> =>
  Option.map(Option.filter(Option.some(markOf(ast, counts)), isUnit), (unit): RuleInput => ({
    _tag: "Count",
    unit,
    isOptional,
  }));

/** One that takes more than a single control, such as a text in every language, has none. */
export const inputOf = (rule: RuleName): Option.Option<RuleInput> => {
  const { ast }: { readonly ast: SchemaAST.AST } = RulesChange.fields[rule];
  if (SchemaAST.isBoolean(ast)) return Option.some({ _tag: "Flag" });
  if (!SchemaAST.isUnion(ast)) return countOf(ast, false);
  const choices = Array.filter(ast.types, SchemaAST.isLiteral);
  if (choices.length === ast.types.length)
    return Option.some({ _tag: "Choice", choices: Array.map(choices, ({ literal }) => `${literal}`) });
  const [only, ...others] = Array.filter(ast.types, Predicate.not(SchemaAST.isNull));
  return only === undefined || others.length > 0 ? Option.none() : countOf(only, true);
};
