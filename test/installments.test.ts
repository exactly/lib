import fc from "fast-check";
import { formatUnits, parseUnits } from "viem";
import { describe, expect, it } from "vitest";

import WAD, { SQ_WAD } from "../src/fixed-point-math/WAD.js";
import divWad from "../src/fixed-point-math/divWad.js";
import solveEffectiveRate, { ONE_YEAR } from "../src/installments/effectiveRate.js";
import splitInstallments from "../src/installments/split.js";
import { MATURITY_INTERVAL, type IRMParameters } from "../src/interest-rate-model/fixedRate.js";
import max from "../src/vector/max.js";
import mean from "../src/vector/mean.js";
import min from "../src/vector/min.js";
import mulDiv from "../src/vector/mulDiv.js";
import sum from "../src/vector/sum.js";

describe("installments", () => {
  it("split", () => {
    expect.hasAssertions();

    const decimals = 6;
    const maxPools = 13;
    const baseUnit = 10n ** BigInt(decimals);
    const totalAssets = 1_000_000n * baseUnit;
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: maxPools - 1 }),
        fc.float({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        fc.bigInt(WAD / 10_000n, (WAD * 9n) / 10n),
        fc.array(fc.bigInt(0n, WAD), { minLength: maxPools, maxLength: maxPools }),
        fc.bigInt(0n, WAD),
        fc.bigInt(0n, (WAD * 95n) / 100n),
        fc.integer({ min: 0, max: Math.floor(MATURITY_INTERVAL * 0.9) }),
        (count, firstIndex, totalAmount, uFixed, uFloating, uGlobal, timestamp) => {
          firstIndex = Math.floor(firstIndex * (maxPools - count));
          uFloating = (uFloating * uGlobal) / WAD;
          totalAmount = (totalAmount * totalAssets * (WAD - uGlobal)) / SQ_WAD;
          if (sum(uFixed) > 0n) uFixed = mulDiv(uFixed, uGlobal - uFloating, sum(uFixed));
          const firstMaturity = firstIndex * MATURITY_INTERVAL + MATURITY_INTERVAL;

          const { amounts, installments, rates, effectiveRate } = splitInstallments(
            totalAmount,
            totalAssets,
            firstMaturity,
            maxPools,
            uFixed.slice(firstIndex, firstIndex + count),
            uFloating,
            uGlobal,
            parameters,
            timestamp,
          );

          expect(amounts).toHaveLength(count);
          expect(sum(amounts)).toStrictEqual(totalAmount);
          expect(effectiveRate).toBeGreaterThanOrEqual(min(rates));
          expect(effectiveRate).toBeLessThanOrEqual(
            max(rates) + rounding(count, totalAmount, firstMaturity - timestamp),
          );

          const avg = mean(installments);
          for (const installment of installments) {
            const proportion = divWad(installment, avg);
            const error = proportion > WAD ? proportion - WAD : WAD - proportion;

            expect(error, `${formatUnits(installment, decimals)}, ${formatUnits(avg, decimals)}`).toBeLessThan(
              (1000n * WAD) / baseUnit,
            );
          }
        },
      ),
      { numRuns: process.env.NUM_RUNS ? Number(process.env.NUM_RUNS) : undefined },
    );
  });

  it("split small amounts", () => {
    expect.hasAssertions();

    const maxPools = 13;
    const totalAssets = 1_000_000n * 10n ** 6n;
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: maxPools - 1 }),
        fc.float({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
        fc.bigInt(1n, 10_000_000n),
        fc.array(fc.bigInt(0n, WAD), { minLength: maxPools, maxLength: maxPools }),
        fc.bigInt(0n, WAD),
        fc.bigInt(0n, (WAD * 95n) / 100n),
        fc.integer({ min: 0, max: Math.floor(MATURITY_INTERVAL * 0.9) }),
        (count, firstIndex, legAmount, uFixed, uFloating, uGlobal, timestamp) => {
          firstIndex = Math.floor(firstIndex * (maxPools - count));
          uFloating = (uFloating * uGlobal) / WAD;
          if (sum(uFixed) > 0n) uFixed = mulDiv(uFixed, uGlobal - uFloating, sum(uFixed));
          const totalAmount = (legAmount * BigInt(count)) / 10n + 1n;
          const firstMaturity = firstIndex * MATURITY_INTERVAL + MATURITY_INTERVAL;

          const { amounts, installments, rates, effectiveRate } = splitInstallments(
            totalAmount,
            totalAssets,
            firstMaturity,
            maxPools,
            uFixed.slice(firstIndex, firstIndex + count),
            uFloating,
            uGlobal,
            parameters,
            timestamp,
          );

          expect(amounts).toHaveLength(count);
          expect(sum(amounts)).toStrictEqual(totalAmount);
          expect(min(amounts)).toBeGreaterThanOrEqual(0n);
          expect(installments).toStrictEqual(
            amounts.map((amount, index) => {
              const fee =
                amount * ((rates[index]! * BigInt(firstMaturity + index * MATURITY_INTERVAL - timestamp)) / ONE_YEAR); // eslint-disable-line @typescript-eslint/no-non-null-assertion
              return amount + fee / WAD + (fee % WAD > 0n ? 1n : 0n);
            }),
          );
          expect(effectiveRate).toBeGreaterThanOrEqual(min(rates));
          expect(effectiveRate).toBeLessThanOrEqual(
            max(rates) + rounding(count, totalAmount, firstMaturity - timestamp),
          );
        },
      ),
      { numRuns: process.env.NUM_RUNS ? Number(process.env.NUM_RUNS) : undefined },
    );
  });

  it("split near maturity", () => {
    expect.hasAssertions();

    const decimals = 6;
    const maxPools = 13;
    const totalAssets = 1_000_000n * 10n ** BigInt(decimals);
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: maxPools - 1 }),
        fc.bigInt(1n, WAD / 2n),
        fc.bigInt(0n, (WAD * 95n) / 100n),
        fc.integer({ min: Math.floor(MATURITY_INTERVAL * 0.9), max: MATURITY_INTERVAL - 1 }),
        (count, totalAmount, uGlobal, timestamp) => {
          totalAmount = (totalAmount * totalAssets * (WAD - uGlobal)) / SQ_WAD + 1n;

          const { installments, rates, effectiveRate } = splitInstallments(
            totalAmount,
            totalAssets,
            MATURITY_INTERVAL,
            maxPools,
            Array.from({ length: count }, () => 0n),
            uGlobal / 2n,
            uGlobal,
            parameters,
            timestamp,
          );

          expect(installments).toHaveLength(count);
          expect(effectiveRate).toBeGreaterThanOrEqual(min(rates));
          expect(effectiveRate).toBeLessThanOrEqual(
            max(rates) + rounding(count, totalAmount, MATURITY_INTERVAL - timestamp),
          );
        },
      ),
      { numRuns: process.env.NUM_RUNS ? Number(process.env.NUM_RUNS) : undefined },
    );
  });

  it("split 18 decimals", () => {
    const totalAmount = 320_000n * WAD;
    const { amounts, installments, rates } = splitInstallments(
      totalAmount,
      1_000_000n * WAD,
      5 * MATURITY_INTERVAL,
      13,
      [0n, 0n, 0n],
      (WAD * 6n) / 10n,
      (WAD * 6n) / 10n,
      parameters,
      0,
    );

    expect(sum(amounts)).toBe(totalAmount);
    expect(installments).toStrictEqual(
      amounts.map((amount, index) => {
        const fee = amount * ((rates[index]! * BigInt((5 + index) * MATURITY_INTERVAL)) / ONE_YEAR); // eslint-disable-line @typescript-eslint/no-non-null-assertion
        return amount + fee / WAD + (fee % WAD > 0n ? 1n : 0n);
      }),
    );
  });

  it("effective rate of dust", () => {
    expect(solveEffectiveRate(2n, MATURITY_INTERVAL, [2n, 2n], [WAD / 30n, WAD / 30n], 1_613_826)).toBeGreaterThan(WAD);
  });

  it("split dust", () => {
    expect.hasAssertions();

    for (let count = 1; count < 13; ++count) {
      for (let totalAmount = 1; totalAmount <= count; ++totalAmount) {
        const { amounts } = splitInstallments(
          BigInt(totalAmount),
          1_000_000n * 10n ** 6n,
          MATURITY_INTERVAL,
          13,
          Array.from({ length: count }, () => WAD / 20n),
          (WAD * 4n) / 10n,
          (WAD * 6n) / 10n,
          parameters,
          0,
        );

        expect(amounts).toStrictEqual(Array.from({ length: count }, (_, index) => (index < totalAmount ? 1n : 0n)));
      }
    }
  });

  it("split without pools", () => {
    expect(() => splitInstallments(1n, 1n, MATURITY_INTERVAL, 13, [], 0n, 0n, parameters, 0)).toThrow("INVALID_INPUT");
  });

  it("iteration limits", () => {
    expect(() =>
      splitInstallments(1n, 1n, MATURITY_INTERVAL, 13, [0n, 0n], 0n, 0n, parameters, 0, { maxIterations: 0n }),
    ).toThrow("MAX_ITERATIONS_EXCEEDED");
    expect(() => solveEffectiveRate(2n, MATURITY_INTERVAL, [1n, 1n], [WAD, WAD], 0, { maxIterations: 0n })).toThrow(
      "MAX_ITERATIONS_EXCEEDED",
    );
  });

  it("effective rate without installments", () => {
    expect(() => solveEffectiveRate(1n, MATURITY_INTERVAL, [], [], 0)).toThrow("INVALID_INPUT");
    expect(() => solveEffectiveRate(1n, MATURITY_INTERVAL, [1n], [], 0)).toThrow("INVALID_INPUT");
    expect(() => solveEffectiveRate(0n, MATURITY_INTERVAL, [0n], [WAD], 0)).toThrow("INVALID_INPUT");
    expect(() => splitInstallments(0n, 1n, MATURITY_INTERVAL, 13, [0n, 0n], 0n, 0n, parameters, 0)).toThrow(
      "INVALID_INPUT",
    );
  });
});

function rounding(count: number, totalAmount: bigint, duration: number) {
  return (BigInt(count) * WAD * ONE_YEAR) / (totalAmount * BigInt(duration)) + 1n;
}

const parameters: IRMParameters = {
  minRate: parseUnits("3", 16),
  naturalRate: parseUnits("8", 16),
  maxUtilization: parseUnits("1.1", 18),
  naturalUtilization: parseUnits("0.7", 18),
  growthSpeed: parseUnits("1", 18),
  sigmoidSpeed: parseUnits("2.5", 18),
  spreadFactor: parseUnits("0.2", 18),
  maturitySpeed: parseUnits("0.5", 18),
  timePreference: parseUnits("0.01", 18),
  fixedAllocation: parseUnits("0.6", 18),
  maxRate: parseUnits("15000", 16),
};
