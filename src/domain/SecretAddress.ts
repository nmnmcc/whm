/**
 * Addresses that let in whoever knows them, such as those in a mail. Each path calls the part that does so by the same
 * name, so that nobody has to say of a new one that it is secret.
 */
import { Predicate } from "effect";

export const secretParam = "token";

/** Whether an address is one of them, by the parameters of its path. */
export const letsIn = (params: unknown): boolean => Predicate.hasProperty(params, secretParam);
