// Map only the wind-up into the extra time. From W-3 onward, advance
// through the original clip at exactly the rate used to bake the keys.
export function progress(stroke, end, age, pre) {
  const base = stroke && stroke.end === end ? stroke.originalPre : pre
  if (base === pre || base <= 3 || pre <= 3) return 1 + age / Math.max(1, pre)
  const originalAge = age >= -3 ? age : -3 + ((age + 3) * (base - 3)) / (pre - 3)
  return 1 + originalAge / base
}
