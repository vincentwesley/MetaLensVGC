// Count wording: "1 plan", "2 plans". Pure, shared by the tools and their tests.
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
