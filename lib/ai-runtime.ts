import { openaiConfigured } from "./features";
import { resolveLanguage } from "./language";
import type { AiAgent, Conversation, KnowledgeItem, QualificationState, TemplateLanguage, Workspace } from "./types";

export type AgentDecision = {
  reply: string;
  language: TemplateLanguage;
  confidence: number;
  handoff: boolean;
  handoffReason: string;
  qualification: QualificationState;
  crmPatch: { need?: string; budget?: string; timeline?: string; qualified: boolean };
  action: "none" | "booking" | "payment";
  source: "openai" | "matcher";
};

function tokenize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

function scoreItem(query: string, item: KnowledgeItem) {
  const q = new Set(tokenize(query));
  if (q.size === 0) return 0;
  const hay = tokenize(`${item.title} ${item.body}`);
  if (hay.length === 0) return 0;
  let hits = 0;
  for (const token of hay) if (q.has(token)) hits += 1;
  const titleHits = tokenize(item.title).filter((token) => q.has(token)).length;
  return Math.min(1, hits / Math.max(4, q.size) + titleHits * 0.15);
}

export function matchKnowledge(query: string, items: KnowledgeItem[]) {
  const ranked = items
    .map((item) => ({ item, score: scoreItem(query, item) }))
    .sort((a, b) => b.score - a.score);
  return { best: ranked[0] ?? null, ranked: ranked.slice(0, 4) };
}

function copy(language: TemplateLanguage, en: string, ur: string, roman: string) {
  if (language === "ur") return ur;
  if (language === "roman") return roman;
  return en;
}

function nextQuestion(agent: AiAgent, state: QualificationState, language: TemplateLanguage) {
  if (!state.need) {
    return (
      agent.qualificationNeed ||
      copy(language, "What do you need help with today?", "آج آپ کو کس چیز میں مدد چاہیے؟", "Aaj aap ko kis cheez mein madad chahiye?")
    );
  }
  if (!state.budget) {
    return agent.qualificationBudget || copy(language, "What budget should we plan around?", "بجٹ کتنا رکھنا ہے؟", "Budget kitna rakhna hai?");
  }
  if (!state.timeline) {
    return agent.qualificationTimeline || copy(language, "When do you want this done?", "یہ کب تک چاہیے؟", "Yeh kab tak chahiye?");
  }
  return "";
}

function applyQualification(state: QualificationState, message: string): QualificationState {
  const next = { ...state };
  const text = message.trim();
  if (!text) return next;
  if (!next.need) next.need = text.slice(0, 240);
  else if (!next.budget) next.budget = text.slice(0, 120);
  else if (!next.timeline) next.timeline = text.slice(0, 120);
  next.step = !next.need ? "need" : !next.budget ? "budget" : !next.timeline ? "timeline" : "qualified";
  return next;
}

function bookingOrPayment(message: string): "none" | "booking" | "payment" {
  const lower = message.toLowerCase();
  if (/(book|appointment|calendar|slot|schedule|meeting|ملاقات|اپائنٹمنٹ|booking|milna)/.test(lower)) return "booking";
  if (/(pay|payment|invoice|price link|safepay|ادائیگی|payment link|pay kar)/.test(lower)) return "payment";
  return "none";
}

function matcherReply(input: {
  agent: AiAgent;
  workspace: Workspace;
  conversation: Conversation;
  message: string;
  knowledge: KnowledgeItem[];
  bookingUrl: string;
  paymentHint: string;
}): AgentDecision {
  const language = resolveLanguage(input.agent.languageMode, input.message);
  const action = bookingOrPayment(input.message);
  const matched = matchKnowledge(input.message, input.knowledge);
  const previousStep = input.conversation.qualification.step;
  const qualification = applyQualification(input.conversation.qualification, input.message);
  const question = nextQuestion(input.agent, qualification, language);
  const confidence = matched.best ? Math.max(0.2, matched.best.score) : qualification.step === "qualified" ? 0.45 : 0.35;
  const grounded = matched.best && matched.best.score >= 0.12 ? matched.best.item : null;
  const answeringQualification = previousStep !== "qualified";

  if (action === "booking" && input.bookingUrl) {
    return {
      reply: copy(
        language,
        `You can pick a time here: ${input.bookingUrl}`,
        `آپ یہاں وقت منتخب کر سکتے ہیں: ${input.bookingUrl}`,
        `Aap yahan waqt choose kar sakte hain: ${input.bookingUrl}`,
      ),
      language,
      confidence: 0.8,
      handoff: false,
      handoffReason: "",
      qualification,
      crmPatch: { qualified: qualification.step === "qualified", need: qualification.need, budget: qualification.budget, timeline: qualification.timeline },
      action,
      source: "matcher",
    };
  }
  if (action === "payment" && input.paymentHint) {
    return {
      reply: copy(
        language,
        `Here is a payment link: ${input.paymentHint}`,
        `ادائیگی کا لنک یہ ہے: ${input.paymentHint}`,
        `Payment link yeh hai: ${input.paymentHint}`,
      ),
      language,
      confidence: 0.8,
      handoff: false,
      handoffReason: "",
      qualification,
      crmPatch: { qualified: qualification.step === "qualified", need: qualification.need, budget: qualification.budget, timeline: qualification.timeline },
      action,
      source: "matcher",
    };
  }

  const greeting = copy(
    language,
    `Hello, I am ${input.agent.name} from ${input.workspace.name}.`,
    `السلام علیکم، میں ${input.agent.name} ہوں، ${input.workspace.name} سے۔`,
    `Assalam o Alaikum, main ${input.agent.name} hoon ${input.workspace.name} se.`,
  );
  const fact = grounded
    ? grounded.body.slice(0, 420)
    : copy(
        language,
        "I can answer from this business's approved information. Tell me what you need.",
        "میں اس کاروبار کی منظور شدہ معلومات سے جواب دے سکتا ہوں۔ بتائیں آپ کو کیا چاہیے۔",
        "Main is business ki approved maloomat se jawab de sakta hoon. Batayein aap ko kya chahiye.",
      );
  const follow = question
    ? question
    : copy(language, "I have noted your need, budget, and timeline. A teammate can take the next step.", "آپ کی ضرورت، بجٹ اور وقت نوٹ ہو گیا ہے۔ ٹیم اگلا قدم لے سکتی ہے۔", "Aap ki zaroorat, budget aur timeline note ho gayi hai. Team agla qadam le sakti hai.");

  const low = !answeringQualification && confidence < input.agent.confidenceThreshold && !grounded;
  return {
    reply: `${greeting} ${fact} ${follow}`.trim(),
    language,
    confidence,
    handoff: low,
    handoffReason: low ? "low_confidence" : "",
    qualification,
    crmPatch: {
      qualified: qualification.step === "qualified",
      need: qualification.need,
      budget: qualification.budget,
      timeline: qualification.timeline,
    },
    action: "none",
    source: "matcher",
  };
}

async function openaiDecision(input: {
  agent: AiAgent;
  workspace: Workspace;
  conversation: Conversation;
  message: string;
  knowledge: KnowledgeItem[];
  history: string[];
  bookingUrl: string;
  paymentHint: string;
}): Promise<AgentDecision | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const language = resolveLanguage(input.agent.languageMode, input.message);
  const facts = input.knowledge
    .slice(0, 20)
    .map((item) => `- [${item.kind}] ${item.title}: ${item.body.slice(0, 800)}`)
    .join("\n");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You are ${input.agent.name}, a ${input.agent.tone} sales and support agent for ${input.workspace.name}. Answer only from the approved facts. If the facts do not cover the question, say you will connect a teammate. Return JSON with keys reply, confidence (0-1), handoff (boolean), need, budget, timeline, action (none|booking|payment). Language: ${language}. Booking URL: ${input.bookingUrl || "none"}. Payment hint: ${input.paymentHint || "none"}.`,
          },
          {
            role: "user",
            content: `Approved facts:\n${facts || "(none yet)"}\n\nQualification so far: ${JSON.stringify(input.conversation.qualification)}\nRecent thread:\n${input.history.join("\n")}\nCustomer: ${input.message}`,
          },
        ],
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      reply?: string;
      confidence?: number;
      handoff?: boolean;
      need?: string;
      budget?: string;
      timeline?: string;
      action?: "none" | "booking" | "payment";
    };
    const qualification: QualificationState = {
      need: (parsed.need || input.conversation.qualification.need || "").slice(0, 240),
      budget: (parsed.budget || input.conversation.qualification.budget || "").slice(0, 120),
      timeline: (parsed.timeline || input.conversation.qualification.timeline || "").slice(0, 120),
      step: "need",
    };
    qualification.step = !qualification.need ? "need" : !qualification.budget ? "budget" : !qualification.timeline ? "timeline" : "qualified";
    const confidence = typeof parsed.confidence === "number" ? parsed.confidence : 0.5;
    return {
      reply: (parsed.reply || "").trim() || matcherReply(input).reply,
      language,
      confidence,
      handoff: Boolean(parsed.handoff) || confidence < input.agent.confidenceThreshold,
      handoffReason: parsed.handoff ? "model_handoff" : confidence < input.agent.confidenceThreshold ? "low_confidence" : "",
      qualification,
      crmPatch: {
        need: qualification.need,
        budget: qualification.budget,
        timeline: qualification.timeline,
        qualified: qualification.step === "qualified",
      },
      action: parsed.action === "booking" || parsed.action === "payment" ? parsed.action : "none",
      source: "openai",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function decideAgentReply(input: {
  agent: AiAgent;
  workspace: Workspace;
  conversation: Conversation;
  message: string;
  knowledge: KnowledgeItem[];
  history: string[];
  bookingUrl: string;
  paymentHint: string;
}): Promise<AgentDecision> {
  if (openaiConfigured()) {
    const remote = await openaiDecision(input);
    if (remote) return remote;
  }
  return matcherReply(input);
}

export async function suggestCopilotReply(input: {
  workspaceName: string;
  contactName: string;
  thread: string;
  knowledge: KnowledgeItem[];
}) {
  const facts = input.knowledge
    .slice(0, 8)
    .map((item) => `${item.title}: ${item.body.slice(0, 240)}`)
    .join("\n");
  if (openaiConfigured()) {
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.4,
          messages: [
            {
              role: "system",
              content: "Write one short reply a sales rep can send. Use only the facts given. No markdown.",
            },
            {
              role: "user",
              content: `Workspace: ${input.workspaceName}\nContact: ${input.contactName}\nFacts:\n${facts || "(none)"}\nThread:\n${input.thread}`,
            },
          ],
        }),
      });
      if (response.ok) {
        const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { message: text, source: "openai" as const };
      }
    } catch {
      // Fall through to the knowledge matcher.
    }
  }
  const matched = matchKnowledge(input.thread, input.knowledge);
  const fact = matched.best?.item.body.slice(0, 280) || "Thanks for writing. I will check this and reply shortly.";
  return {
    message: `Hi ${input.contactName}, ${fact}`,
    source: "matcher" as const,
  };
}

export async function transcribeAudio(input: { url?: string; bytes?: ArrayBuffer; mimeType?: string; filename?: string }) {
  if (!openaiConfigured()) {
    return {
      transcript: "",
      summary: "",
      notice: "Voice-note transcription needs OPENAI_API_KEY. The audio was saved on the thread without a transcript.",
    };
  }
  try {
    let bytes = input.bytes;
    let mime = input.mimeType || "audio/ogg";
    if (!bytes && input.url) {
      const response = await fetch(input.url);
      if (!response.ok) throw new Error("download failed");
      bytes = await response.arrayBuffer();
      mime = response.headers.get("content-type") || mime;
    }
    if (!bytes) {
      return { transcript: "", summary: "", notice: "No audio file was attached to transcribe." };
    }
    const form = new FormData();
    form.set("model", "whisper-1");
    form.set("file", new Blob([bytes], { type: mime }), input.filename || "voice-note.ogg");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: form,
    });
    if (!response.ok) {
      return { transcript: "", summary: "", notice: "Whisper could not transcribe this voice note." };
    }
    const data = (await response.json()) as { text?: string };
    const transcript = (data.text || "").trim();
    return {
      transcript,
      summary: transcript ? transcript.slice(0, 180) : "",
      notice: transcript ? "" : "The voice note was empty after transcription.",
    };
  } catch {
    return { transcript: "", summary: "", notice: "Voice-note transcription failed. The audio is still on the thread." };
  }
}
