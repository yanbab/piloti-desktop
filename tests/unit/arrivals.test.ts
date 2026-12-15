import { describe, expect, test } from "bun:test";
import { awaitArrival, takeArrival } from "../../src/ui/dnd/arrivals";

describe("arrivals", () => {
  test("a folder takes the arrival once all its items show, once", () => {
    awaitArrival("/home/u/Desktop/", ["a.txt", "b.txt"], { x: 10, y: 20 }, null);
    expect(takeArrival("/home/u/Desktop", (n) => n === "a.txt")).toBeNull();
    expect(takeArrival("/home/u/Other", () => true)).toBeNull();
    const arrival = takeArrival("/home/u/Desktop", () => true);
    expect(arrival).toMatchObject({ dir: "/home/u/Desktop", names: ["a.txt", "b.txt"], at: { x: 10, y: 20 } });
    expect(takeArrival("/home/u/Desktop", () => true)).toBeNull();
  });
});
