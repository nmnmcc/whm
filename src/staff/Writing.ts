/** How the days and the amounts of a table can be written that somebody uploads. */
import { Array } from "effect";

import { DayOrder, DecimalMark } from "#domain/Imports";

const dayOrders: Readonly<Record<DayOrder, string>> = { ymd: "2026-12-31", dmy: "31.12.2026", mdy: "12/31/2026" };
const decimalMarks: Readonly<Record<DecimalMark, string>> = { ".": "1234.50", ",": "1234,50" };

export const dayChoices = Array.map(DayOrder.literals, (value) => ({ value, label: dayOrders[value] }));
export const decimalChoices = Array.map(DecimalMark.literals, (value) => ({ value, label: decimalMarks[value] }));
