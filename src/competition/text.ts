export function visibleText(value: unknown, min: number, max: number) {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  const length = [...text].length;
  if (length < min || length > max || /[\p{Cc}\p{Cf}]/u.test(text)) {
    return undefined;
  }
  return text;
}
