/** What a schema is marked with, for whoever has to find the values of a kind wherever they are. */
import { Array, Option, type SchemaAST } from "effect";

/**
 * A mark, on a schema itself or on one of its checks: a setting that a plugin narrows with a check of its own keeps its
 * shape.
 */
export const markOf = (ast: SchemaAST.AST, mark: string): unknown =>
  ast.annotations?.[mark] ??
  Option.getOrUndefined(
    Array.findFirst(ast.checks ?? [], ({ annotations }) => Option.fromNullishOr(annotations?.[mark])),
  );

/** Whether a schema carries a mark. */
export const isMarked = (ast: SchemaAST.AST, mark: string): boolean => markOf(ast, mark) === true;
