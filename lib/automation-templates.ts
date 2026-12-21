import type { AutomationAction, AutomationCondition, AutomationTrigger, IndustryTemplate } from "./types";

export type StarterTemplate = {
  key: string;
  name: string;
  blurb: string;
  trigger: AutomationTrigger;
  staleHours: number;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
};

const SHARED: StarterTemplate[] = [
  {
    key: "instant-greeting",
    name: "Instant ad-lead greeting",
    blurb: "Reply as soon as a new inbound message arrives.",
    trigger: "inbox.message_received",
    staleHours: 24,
    conditions: [],
    actions: [{ type: "send_message", config: { body: "Hi {{name}}, thanks for writing. A teammate will follow up shortly." } }],
  },
  {
    key: "no-reply-24h",
    name: "24h no-reply follow-up",
    blurb: "Nudge a lead that has gone quiet for a day.",
    trigger: "lead.stale",
    staleHours: 24,
    conditions: [],
    actions: [
      { type: "send_message", config: { body: "Hi {{name}}, just checking in on {{deal}}. Reply here if you still want to continue." } },
      { type: "create_task", config: { title: "Follow up with {{name}}" } },
    ],
  },
  {
    key: "appointment-reminder",
    name: "Appointment reminder",
    blurb: "Create a reminder task when a deal moves forward.",
    trigger: "deal.stage_changed",
    staleHours: 24,
    conditions: [],
    actions: [{ type: "create_task", config: { title: "Remind {{name}} about the next appointment" } }],
  },
  {
    key: "quote-follow-up",
    name: "Quote follow-up",
    blurb: "Follow up after a quote is signed.",
    trigger: "quote.signed",
    staleHours: 24,
    conditions: [],
    actions: [{ type: "send_message", config: { body: "Thanks {{name}}, we received your signed quote for {{deal}}. We will send payment details next." } }],
  },
  {
    key: "dormant-revival",
    name: "Dormant lead revival",
    blurb: "Revive leads quiet for three days.",
    trigger: "lead.stale",
    staleHours: 72,
    conditions: [],
    actions: [{ type: "add_tag", config: { tag: "dormant" } }, { type: "create_task", config: { title: "Revive {{name}}" } }],
  },
  {
    key: "review-nudge",
    name: "Post-sale review nudge",
    blurb: "Ask for a review after a deal is won.",
    trigger: "deal.won",
    staleHours: 24,
    conditions: [],
    actions: [{ type: "send_message", config: { body: "Thank you {{name}}. If the work went well, a short review would help {{workspace}}." } }],
  },
];

const INDUSTRY_COPY: Record<IndustryTemplate, Partial<Record<string, string>>> = {
  REAL_ESTATE: {
    "instant-greeting": "Hi {{name}}, thanks for the property enquiry. We will share matching listings shortly.",
    "appointment-reminder": "Remind {{name}} about the viewing",
  },
  MEDICAL: {
    "instant-greeting": "Hello {{name}}, thanks for contacting the clinic. We will confirm the next available slot.",
    "appointment-reminder": "Remind {{name}} about the clinic visit",
  },
  AGENCY: {
    "instant-greeting": "Hi {{name}}, thanks for reaching out. We will review the brief and reply with next steps.",
  },
  RETAIL: {
    "instant-greeting": "Hi {{name}}, thanks for your message. We can confirm stock and delivery shortly.",
  },
  EDUCATION: {
    "instant-greeting": "Hello {{name}}, thanks for asking about admissions. We will share the next intake details.",
  },
  GENERAL: {},
};

export function starterTemplates(industry: IndustryTemplate): StarterTemplate[] {
  const copy = INDUSTRY_COPY[industry] || {};
  return SHARED.map((item) => {
    const override = copy[item.key];
    if (!override) return { ...item, key: `${industry.toLowerCase()}-${item.key}` };
    const actions = item.actions.map((action, index) => {
      if (index !== 0) return action;
      if (action.type === "send_message") return { ...action, config: { ...action.config, body: override } };
      if (action.type === "create_task") return { ...action, config: { ...action.config, title: override } };
      return action;
    });
    return { ...item, key: `${industry.toLowerCase()}-${item.key}`, actions };
  });
}
