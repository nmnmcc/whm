import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { always } from "#domain/WorkTime";
import { beginningOn, blankTask, following, type Plan } from "#staff/pages/projects/Laying";

/** Nobody works at weekends. The fifth of February 2027 is a Friday. */
const time = { week: { ...always, saturday: null, sunday: null }, restDays: [] };
const move = [
  { title: "Copy the files", days: 0, assigneeId: null },
  { title: "Switch the domain", days: 2, assigneeId: null },
  { title: "Tidy up", days: null, assigneeId: null },
];
const empty: Plan = { startsOn: "2027-02-05", dueOn: null, tasks: [] };

const written = ({ tasks }: Plan) => Array.map(tasks, ({ dueOn, title }) => [title, dueOn]);

const named = (plan: Plan, index: number, values: Partial<Plan["tasks"][number]>): Plan => ({
  ...plan,
  tasks: Array.map(plan.tasks, (task, at) => (at === index ? { ...task, ...values } : task)),
});

describe("The tasks of a new project", () => {
  it("are laid out by a list from the start on, and the project is due with the last of them", () => {
    const plan = following(empty, move, time);
    assert.deepStrictEqual(written(plan), [
      ["Copy the files", "2027-02-05"],
      ["Switch the domain", "2027-02-09"],
      ["Tidy up", null],
    ]);
    assert.strictEqual(plan.dueOn, "2027-02-09");
  });

  it("move along with the start, except on days that staff have written", () => {
    const plan = named(following(empty, move, time), 1, { dueOn: "2027-03-01" });
    const renamed = named(plan, 0, { title: "Copy all files" });
    const moved = beginningOn(renamed, "2027-02-08", time);
    assert.deepStrictEqual(written(moved), [
      ["Copy all files", "2027-02-08"],
      ["Switch the domain", "2027-03-01"],
      ["Tidy up", null],
    ]);
    assert.strictEqual(moved.dueOn, "2027-02-10");
    assert.strictEqual(beginningOn({ ...renamed, dueOn: "2027-06-01" }, "2027-02-08", time).dueOn, "2027-06-01");
  });

  it("wait for a start that is not written yet", () => {
    const erased = beginningOn(following(empty, move, time), "", time);
    assert.deepStrictEqual(written(beginningOn(erased, "2027-02-08", time)), [
      ["Copy the files", "2027-02-08"],
      ["Switch the domain", "2027-02-10"],
      ["Tidy up", null],
    ]);
    const unknown = following({ ...empty, startsOn: "" }, move, time);
    assert.deepStrictEqual(written(beginningOn(unknown, "2027-02-05", time))[1], ["Switch the domain", "2027-02-09"]);
  });

  it("make room for those of another list, and what staff have written stays", () => {
    const plan = following(empty, move, time);
    const own = { ...plan, tasks: [...plan.tasks, blankTask, { ...blankTask, title: "Call Lena" }] };
    const other = following(
      named(own, 2, { title: "Tidy up the server" }),
      [{ title: "Build", days: 1, assigneeId: null }],
      time,
    );
    assert.deepStrictEqual(written(other), [
      ["Build", "2027-02-08"],
      ["Tidy up the server", null],
      ["Call Lena", null],
    ]);
    assert.strictEqual(other.dueOn, "2027-02-08");
    assert.strictEqual(following(plan, [], time).dueOn, null);
  });
});
