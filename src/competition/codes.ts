export const joinCodePattern = /^[A-HJ-NP-Z2-9]{6}$/;

export function normalizeJoinCode(value: string) {
  return value.trim().replace(/[\s-]/g, "").toUpperCase();
}

export function isJoinCode(value: string) {
  return joinCodePattern.test(value);
}
