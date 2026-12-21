import type { AgentLanguageMode, TemplateLanguage } from "./types";

const ROMAN_HINTS = [
  "aap",
  "kya",
  "hai",
  "nahi",
  "chahiye",
  "kitna",
  "kitni",
  "theek",
  "shukriya",
  "assalam",
  "bhai",
  "please batao",
  "price kya",
  "kab tak",
];

export function detectLanguage(text: string): TemplateLanguage {
  if (/[\u0600-\u06FF]/.test(text)) return "ur";
  const lower = text.toLowerCase();
  const hits = ROMAN_HINTS.filter((hint) => lower.includes(hint)).length;
  if (hits >= 1 && !/\b(the|and|please|hello|thanks)\b/.test(lower)) return "roman";
  if (hits >= 2) return "roman";
  return "en";
}

export function resolveLanguage(mode: AgentLanguageMode, text: string): TemplateLanguage {
  if (mode === "auto") return detectLanguage(text);
  return mode;
}

export function wantsHuman(text: string, keywords: string[]) {
  const lower = text.toLowerCase();
  const defaults = [
    "human",
    "agent",
    "person",
    "representative",
    "manager",
    "real person",
    "talk to someone",
    "speak to",
    "insan",
    "banda",
    " bande ",
    "kisi se baat",
    "agent se",
    "انسان",
    "بندہ",
    "ایجنٹ",
  ];
  return [...defaults, ...keywords].some((keyword) => keyword && lower.includes(keyword.toLowerCase()));
}
