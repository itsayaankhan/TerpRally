import {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
} from "obscenity";

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});
const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[\p{Cf}\u034f\uFE00-\uFE0F]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
const phrases = (value = "") =>
  value
    .split("|")
    .map((item) => normalize(item).toLowerCase())
    .filter(Boolean);
const blocked = phrases(process.env.TERPRALLY_BLOCKED_PHRASES);
const allowed = new Set(phrases(process.env.TERPRALLY_ALLOWED_TEXT));

export function moderateText(input: unknown, min: number, max: number) {
  if (typeof input !== "string" || input.length > max * 8)
    return { error: "length" } as const;
  const text = normalize(input);
  const length = [...text].length;
  if (length < min || length > max) return { error: "length" } as const;
  const folded = text.toLowerCase();
  // Join only runs of individually separated letters, preserving normal word boundaries.
  const deobfuscated = text.replace(
    /(?<![\p{L}\p{N}])(?:[\p{L}][._* -]){2,}[\p{L}](?![\p{L}\p{N}])/gu,
    (letters) => letters.replace(/[^\p{L}]/gu, ""),
  );
  const tokens = ` ${folded.replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  if (
    /[\p{Cc}<>]|(.)\1{8}|(?:https?:\/\/|www\.|\b\w+\.(?:com|net|org|edu|io|gg|co|xyz|app|gov)\b)|[\w.+-]+@[\w.-]+|(?:\d[\s().+-]*){8,}/iu.test(
      text,
    ) ||
    blocked.some((phrase) =>
      tokens.includes(` ${phrase.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `),
    ) ||
    (!allowed.has(folded) &&
      (matcher.hasMatch(text) ||
        (deobfuscated !== text && matcher.hasMatch(deobfuscated))))
  )
    return { error: "moderation" } as const;
  return { text };
}

export function safeDisplayName(name: string) {
  return moderateText(name, 2, 24).text ?? "TerpRally player";
}
