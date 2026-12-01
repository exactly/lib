import map3 from "./map3.js";

export default function mulDivUp(a: readonly bigint[], b: readonly bigint[] | bigint, c: readonly bigint[] | bigint) {
  return map3(a, b, c, (a_, b_, c_) => {
    const numerator = a_ * b_;
    const quotient = numerator / c_;
    return numerator % c_ !== 0n && numerator < 0n === c_ < 0n ? quotient + 1n : quotient;
  });
}
