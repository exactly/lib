import fc from "fast-check";
import { describe, expect, it } from "vitest";

import mulDivUp from "../src/vector/mulDivUp.js";

describe("vector", () => {
  it("mulDivUp", () => {
    expect.hasAssertions();

    fc.assert(
      fc.property(
        fc.bigInt(-(10n ** 36n), 10n ** 36n),
        fc.bigInt(-(10n ** 18n), 10n ** 18n),
        fc.bigInt(-(10n ** 18n), 10n ** 18n).filter((c) => c !== 0n),
        (a, b, c) => {
          const [result] = mulDivUp([a], b, c);
          const scaled = c > 0n ? a * b : -a * b;
          const divisor = c > 0n ? c : -c;

          expect(result! * divisor).toBeGreaterThanOrEqual(scaled); // eslint-disable-line @typescript-eslint/no-non-null-assertion
          expect((result! - 1n) * divisor).toBeLessThan(scaled); // eslint-disable-line @typescript-eslint/no-non-null-assertion
        },
      ),
    );
  });
});
