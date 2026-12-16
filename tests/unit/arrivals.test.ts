import { describe, expect, test } from "bun:test";
import { awaitArrival, findArrival, takeArrival } from "../../src/ui/dnd/arrivals";

describe("arrivals", () => {
  test("a folder finds the arrival once its items show, and takes it once", () => {
    awaitArrival("/home/u/Desktop/", ["a.txt", "b.txt"], { x: 10, y: 20 }, null);
    expect(findArrival("/home/u/Desktop", (n) => n === "c.txt")).toBeNull();
    // One there already: found, so it waits hidden for the others.
    expect(findArrival("/home/u/Desktop", (n) => n === "a.txt")).not.toBeNull();
    expect(findArrival("/home/u/Other", () => true)).toBeNull();
    const arrival = findArrival("/home/u/Desktop", () => true);
    expect(arrival).toMatchObject({ dir: "/home/u/Desktop", names: ["a.txt", "b.txt"], at: { x: 10, y: 20 } });
    // Found again while its icons load; gone once taken.
    expect(findArrival("/home/u/Desktop", () => true)).toBe(arrival);
    takeArrival(arrival!);
    expect(findArrival("/home/u/Desktop", () => true)).toBeNull();
  });
});
