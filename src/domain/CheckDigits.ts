/** Check digits after ISO/IEC 7064 MOD 97-10, which IBANs and Leitweg-IDs have. */
import { Array, String } from "effect";

/** Digits stay, and letters count as the numbers 10 to 35, which is what they are in base 36. */
const digitsOf = (text: string): string =>
  Array.join(
    Array.map(String.split("")(text), (character) => `${Number.parseInt(character, 36)}`),
    "",
  );

/** Whether a text of digits and capitals, with its check digits, leaves 1 when divided by 97. */
export const leavesOne = (text: string): boolean =>
  Array.reduce(String.split("")(digitsOf(text)), 0, (rest, digit) => (rest * 10 + Number(digit)) % 97) === 1;
