import { fillTemplate } from "./fill";
import type { DraftTone, TemplateLanguage } from "./types";

const BUILTIN: Record<TemplateLanguage, Record<DraftTone, string>> = {
  en: {
    warm: "Hi {{name}}, this is {{sender}} from {{workspace}}. I wanted to check in personally about {{deal}}. We still have {{amount}} noted at the {{stage}} step. If a short WhatsApp call is easier, tell me a time that suits you.",
    professional:
      "Hello {{name}}, {{sender}} here from {{workspace}}. Sharing a concise update on {{deal}}, currently at {{stage}}. The amount on file is {{amount}}. Reply with a convenient time and we will take the next step.",
    reminder:
      "Hello {{name}}, a gentle reminder from {{workspace}} about {{deal}}. It is at {{stage}}, with {{amount}} noted. A short reply today is enough for us to keep this moving.",
    closing:
      "{{name}}, we are ready to close {{deal}} at {{amount}}. If you are happy to proceed, reply YES and {{workspace}} will send the next step today. — {{sender}}",
  },
  ur: {
    warm: "السلام علیکم {{name}}، میں {{sender}} ہوں، {{workspace}} سے۔ {{deal}} کے بارے میں خود پوچھنا چاہتا تھا۔ یہ ابھی {{stage}} پر ہے اور رقم {{amount}} نوٹ ہے۔ اگر کال آسان ہو تو وقت بتا دیں۔",
    professional:
      "{{name}}، السلام علیکم۔ {{workspace}} کی جانب سے {{deal}} کی موجودہ صورتحال {{stage}} ہے۔ درج رقم {{amount}} ہے۔ براہ کرم جواب میں وہ وقت لکھ دیں جو آپ کے لیے مناسب ہو۔",
    reminder:
      "{{name}}، یہ {{workspace}} کی طرف سے {{deal}} کی نرم یاد دہانی ہے۔ یہ ابھی {{stage}} پر ہے اور رقم {{amount}} ہے۔ آج ایک مختصر جواب کافی ہوگا۔",
    closing:
      "{{name}}، {{deal}} کو {{amount}} پر آگے بڑھانے کا وقت ہے۔ اگر آپ متفق ہیں تو YES لکھ کر جواب دے دیں، {{workspace}} آج ہی اگلا قدم بھیج دے گا۔",
  },
  roman: {
    warm: "Assalam o Alaikum {{name}}, main {{sender}} hoon {{workspace}} se. {{deal}} ke bare mein aapse khud check karna tha. Abhi stage {{stage}} hai aur amount {{amount}} note hai. Agar ek chhoti si call asaan ho to waqt bata dein.",
    professional:
      "{{name}}, assalam o alaikum. {{workspace}} se {{deal}} ki update: abhi stage {{stage}} hai aur amount {{amount}} hai. Jo waqt aap ke liye theek ho woh reply kar dein.",
    reminder:
      "{{name}}, yeh {{workspace}} ki taraf se {{deal}} ki narmi se yaad dehani hai. Abhi yeh {{stage}} par hai, amount {{amount}}. Aaj ek chhota sa reply kaafi hai.",
    closing:
      "{{name}}, {{deal}} ko {{amount}} par close karne ka yeh sahi waqt hai. Agar aap mutafiq hain to YES reply kar dein, {{workspace}} agla qadam aaj hi bhej dega.",
  },
};

export async function draftMessage(input: {
  language: TemplateLanguage;
  tone: DraftTone;
  vars: Record<string, string>;
  context: string;
}) {
  const key = process.env.OPENAI_API_KEY;
  if (key) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.7,
          messages: [
            {
              role: "system",
              content:
                "You write short WhatsApp follow-ups for a CRM used in Pakistan and abroad. Return only the message, 2 to 5 sentences, with no markdown and no quotation marks. Do not invent discounts, dates, or promises that are not in the facts.",
            },
            {
              role: "user",
              content: `Language: ${input.language === "ur" ? "Urdu in Arabic script" : input.language === "roman" ? "Roman Urdu" : "English"}.
Tone: ${input.tone}.
Facts:
${input.context}`,
            },
          ],
        }),
      });
      clearTimeout(timer);
      if (response.ok) {
        const data = (await response.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { message: text, source: "openai" as const };
      }
    } catch {
      // Built-in copy keeps the drafter usable with no key and when the API is down.
    }
  }
  return {
    message: fillTemplate(BUILTIN[input.language][input.tone], input.vars),
    source: "builtin" as const,
  };
}
