import { describe, expect, it } from "vitest";
import { money, railroadCount, shortMoney } from "./format.ts";

describe("format", () => {
  it("formats money", () => {
    expect(money(20000)).toBe("$20,000");
    expect(shortMoney(20000)).toBe("$20k");
    expect(shortMoney(12500)).toBe("$12.5k");
    expect(shortMoney(500)).toBe("$500");
  });

  it("counts railroads", () => {
    expect(railroadCount(1)).toBe("1 railroad");
    expect(railroadCount(0)).toBe("0 railroads");
  });
});
