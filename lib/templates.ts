import type { IndustryTemplate, StageKind, TemplateLanguage } from "./types";

export type IndustryPack = {
  label: string;
  blurb: string;
  stages: { name: string; kind: StageKind; color: string }[];
  fields: { key: string; label: string; type: "text" | "number" }[];
  templates: { name: string; language: TemplateLanguage; body: string }[];
};

const lost = "#e11d48";
const won = "#059669";

export const INDUSTRY_ORDER: IndustryTemplate[] = [
  "REAL_ESTATE",
  "MEDICAL",
  "AGENCY",
  "RETAIL",
  "EDUCATION",
  "GENERAL",
];

export const INDUSTRIES: Record<IndustryTemplate, IndustryPack> = {
  REAL_ESTATE: {
    label: "Real Estate",
    blurb: "Inquiries, viewings, offers, and token files for plots, homes, and shops.",
    stages: [
      { name: "New Inquiry", kind: "OPEN", color: "#64748b" },
      { name: "Viewing Scheduled", kind: "OPEN", color: "#0284c7" },
      { name: "Offer Made", kind: "OPEN", color: "#d97706" },
      { name: "Under Contract", kind: "OPEN", color: "#7c3aed" },
      { name: "Closed Won", kind: "WON", color: won },
      { name: "Closed Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "property_type", label: "Property Type", type: "text" },
      { key: "budget", label: "Budget", type: "number" },
      { key: "city_area", label: "City/Area", type: "text" },
      { key: "plot_size", label: "Plot Size", type: "text" },
    ],
    templates: [
      {
        name: "Viewing reminder",
        language: "en",
        body: "Hello {{name}}, this is a reminder about {{deal}}. We have {{amount}} noted. Reply to confirm your viewing time.",
      },
      {
        name: "Viewing reminder",
        language: "roman",
        body: "Assalam o Alaikum {{name}}, {{deal}} ki viewing ki yaad dehani hai. Amount {{amount}} note hai. Agar waqt theek hai to confirm reply kar dein.",
      },
      {
        name: "Offer follow-up",
        language: "en",
        body: "{{name}}, following up on {{deal}}. The current figure is {{amount}}. Reply here if you want to revise the offer or proceed.",
      },
    ],
  },
  MEDICAL: {
    label: "Medical / Dental Clinic",
    blurb: "From the first inquiry to the treatment plan and active patients.",
    stages: [
      { name: "Inquiry", kind: "OPEN", color: "#64748b" },
      { name: "Appointment Booked", kind: "OPEN", color: "#0284c7" },
      { name: "Consultation", kind: "OPEN", color: "#d97706" },
      { name: "Treatment Plan", kind: "OPEN", color: "#7c3aed" },
      { name: "Active Patient", kind: "WON", color: won },
      { name: "Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "treatment_type", label: "Treatment Type", type: "text" },
      { key: "patient_age", label: "Patient Age", type: "number" },
      { key: "preferred_doctor", label: "Preferred Doctor", type: "text" },
    ],
    templates: [
      {
        name: "Appointment reminder",
        language: "en",
        body: "Hello {{name}}, this is a reminder for {{deal}}. Reply if you need to change the appointment time.",
      },
      {
        name: "Appointment reminder",
        language: "ur",
        body: "{{name}}، السلام علیکم۔ {{deal}} کی اپائنٹمنٹ کی یاد دہانی ہے۔ اگر وقت بدلنا ہو تو جواب دے دیں۔",
      },
      {
        name: "Treatment plan",
        language: "en",
        body: "{{name}}, the plan for {{deal}} is ready to discuss. The noted amount is {{amount}}. Tell us a time that suits you.",
      },
    ],
  },
  AGENCY: {
    label: "Agency / Digital Services",
    blurb: "Discovery calls, proposals, and retainers for client work.",
    stages: [
      { name: "New Lead", kind: "OPEN", color: "#64748b" },
      { name: "Discovery Call", kind: "OPEN", color: "#0284c7" },
      { name: "Proposal Sent", kind: "OPEN", color: "#d97706" },
      { name: "Negotiation", kind: "OPEN", color: "#7c3aed" },
      { name: "Won / Retainer", kind: "WON", color: won },
      { name: "Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "service_needed", label: "Service Needed", type: "text" },
      { key: "monthly_budget", label: "Monthly Budget", type: "number" },
      { key: "website_url", label: "Website URL", type: "text" },
    ],
    templates: [
      {
        name: "Discovery follow-up",
        language: "en",
        body: "Hi {{name}}, thanks again for the time. Next step on {{deal}}: we have {{amount}} on file. Reply with any questions.",
      },
      {
        name: "Proposal nudge",
        language: "en",
        body: "Hello {{name}}, checking in on the proposal for {{deal}} ({{amount}}). Happy to adjust scope if {{company}} wants a smaller start.",
      },
      {
        name: "Retainer check-in",
        language: "en",
        body: "{{name}}, a short check-in on {{deal}}. The figure we have is {{amount}}. Reply if you want to continue, pause, or change scope.",
      },
    ],
  },
  RETAIL: {
    label: "Retail / E-Commerce",
    blurb: "Quotes, confirmed orders, delivery, and repeat buyers.",
    stages: [
      { name: "New Lead", kind: "OPEN", color: "#64748b" },
      { name: "Quote Sent", kind: "OPEN", color: "#0284c7" },
      { name: "Order Confirmed", kind: "OPEN", color: "#d97706" },
      { name: "Shipped / Delivered", kind: "WON", color: "#0f766e" },
      { name: "Repeat Buyer", kind: "WON", color: won },
      { name: "Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "product_interest", label: "Product Interest", type: "text" },
      { key: "order_quantity", label: "Order Quantity", type: "number" },
      { key: "city", label: "City", type: "text" },
    ],
    templates: [
      {
        name: "Quote follow-up",
        language: "en",
        body: "Hello {{name}}, your quote for {{deal}} is {{amount}}. Reply to confirm and we will lock the order.",
      },
      {
        name: "Order update",
        language: "en",
        body: "{{name}}, update on {{deal}}: fulfilment is in progress. Total noted: {{amount}}.",
      },
      {
        name: "Repeat order",
        language: "en",
        body: "{{name}}, thank you for the earlier order. If {{company}} wants to repeat {{deal}}, reply and we will prepare the next invoice.",
      },
    ],
  },
  EDUCATION: {
    label: "Education / Coaching",
    blurb: "Inquiries, demo classes, applications, and enrolled students.",
    stages: [
      { name: "Inquiry", kind: "OPEN", color: "#64748b" },
      { name: "Demo Class", kind: "OPEN", color: "#0284c7" },
      { name: "Application", kind: "OPEN", color: "#d97706" },
      { name: "Enrolled", kind: "WON", color: "#0f766e" },
      { name: "Alumni", kind: "WON", color: won },
      { name: "Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "course_program", label: "Course/Program", type: "text" },
      { key: "batch", label: "Batch", type: "text" },
      { key: "education_level", label: "Education Level", type: "text" },
    ],
    templates: [
      {
        name: "Demo class",
        language: "en",
        body: "Hello {{name}}, your demo class for {{deal}} is the next step. Fee noted: {{amount}}. Reply to confirm you can attend.",
      },
      {
        name: "Enrollment",
        language: "en",
        body: "{{name}}, we are holding a seat for {{deal}}. The fee on file is {{amount}}. Reply YES to complete enrollment.",
      },
      {
        name: "Follow-up",
        language: "ur",
        body: "{{name}}، {{deal}} کے بارے میں یاد دہانی ہے۔ اگر آپ داخلہ آگے بڑھانا چاہتے ہیں تو جواب دے دیں۔",
      },
    ],
  },
  GENERAL: {
    label: "General / Custom",
    blurb: "A standard sales pipeline you can rename for any business.",
    stages: [
      { name: "New Lead", kind: "OPEN", color: "#64748b" },
      { name: "Qualified", kind: "OPEN", color: "#0284c7" },
      { name: "Proposal", kind: "OPEN", color: "#d97706" },
      { name: "Negotiation", kind: "OPEN", color: "#7c3aed" },
      { name: "Won", kind: "WON", color: won },
      { name: "Lost", kind: "LOST", color: lost },
    ],
    fields: [
      { key: "interest", label: "Interest", type: "text" },
      { key: "budget", label: "Budget", type: "number" },
      { key: "city", label: "City", type: "text" },
    ],
    templates: [
      {
        name: "Introduction",
        language: "en",
        body: "Hello {{name}}, thank you for contacting us about {{deal}}. We have {{amount}} noted. How would you like to proceed?",
      },
      {
        name: "Follow-up",
        language: "en",
        body: "{{name}}, following up on {{deal}}. A short reply is enough and we will take the next step.",
      },
      {
        name: "Closing",
        language: "en",
        body: "{{name}}, we can close {{deal}} at {{amount}} whenever you are ready. Reply YES and we will send the confirmation.",
      },
    ],
  },
};
