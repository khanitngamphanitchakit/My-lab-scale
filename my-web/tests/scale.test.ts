import { describe, expect, it } from "vitest";
import { scaleMarks } from "@/app/admin/scale-model";
import { workflow } from "@/app/admin/repairs/model";

describe("stage scale", () => {
  it("has one mark per stage", () => {
    const marks = scaleMarks(0, 0);
    expect(marks).toHaveLength(8);
    expect(marks.map(m => m.title)).toEqual(workflow.map(s => s.title));
  });

  it("marks done, current and todo", () => {
    expect(scaleMarks(3, 0).map(m => m.state)).toEqual(["done", "done", "done", "current", "todo", "todo", "todo", "todo"]);
  });

  it("ticks follow the stage limits", () => {
    const marks = scaleMarks(0, 0);
    expect(marks[1].ticks).toBe(3);
    expect(marks[3].ticks).toBe(5);
    expect(marks[7].ticks).toBe(0);
  });

  it("caps ticks at 10", () => {
    expect(scaleMarks(0, 0)[6].ticks).toBe(10);
  });

  it("counts late days on the current stage only", () => {
    expect(scaleMarks(3, 7)[3].lateTicks).toBe(2);
    expect(scaleMarks(3, 3)[3].lateTicks).toBe(0);
    expect(scaleMarks(3, 7)[2].lateTicks).toBe(0);
  });

  it("caps late ticks at 10", () => {
    expect(scaleMarks(3, 50)[3].lateTicks).toBe(10);
  });

  it("clamps the stage", () => {
    expect(scaleMarks(-1, 0)[0].state).toBe("current");
    expect(scaleMarks(99, 0)[7].state).toBe("current");
  });

  it("treats a stage that is not a number as the first stage", () => {
    const marks = scaleMarks(Number.NaN, Number.NaN);
    expect(marks[0].state).toBe("current");
    expect(marks.every(mark => mark.lateTicks === 0)).toBe(true);
  });
});
