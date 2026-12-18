import { logActivity } from "./activity";
import { isoInZone } from "./format";
import { newId, nowIso } from "./ids";
import { hashPassword } from "./password";
import { provisionWorkspace } from "./provision";
import type {
  ContactStatus,
  Database,
  Priority,
  Role,
  TaskStatus,
  User,
} from "./types";

type PersonKey = "owner" | "a" | "b";

async function ensureUser(
  db: Database,
  input: { email: string; name: string; password: string; isSuperAdmin?: boolean },
) {
  const existing = db.users.find((user) => user.email === input.email);
  if (existing) return existing;
  const user: User = {
    id: newId(),
    email: input.email,
    name: input.name,
    passwordHash: await hashPassword(input.password),
    isSuperAdmin: Boolean(input.isSuperAdmin),
    createdAt: nowIso(),
  };
  db.users.push(user);
  return user;
}

function ensureMember(db: Database, workspaceId: string, userId: string, role: Role) {
  if (db.memberships.some((member) => member.workspaceId === workspaceId && member.userId === userId)) return;
  db.memberships.push({ id: newId(), workspaceId, userId, role, createdAt: nowIso() });
}

function hoursAgo(hours: number) {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

export async function ensureDemo(db: Database) {
  await ensureUser(db, {
    email: "admin@opencrm.app",
    name: "Platform Admin",
    password: "Admin123!",
    isSuperAdmin: true,
  });
  await seedMultan(db);
  await seedApex(db);
}

async function seedMultan(db: Database) {
  if (db.workspaces.some((workspace) => workspace.slug === "multan-prime")) return;
  const owner = await ensureUser(db, {
    email: "owner@multanprime.pk",
    name: "Hammad Raza",
    password: "Demo123!",
  });
  const ayesha = await ensureUser(db, {
    email: "ayesha@multanprime.pk",
    name: "Ayesha Siddiqui",
    password: "Demo123!",
  });
  const bilal = await ensureUser(db, {
    email: "bilal@multanprime.pk",
    name: "Bilal Qureshi",
    password: "Demo123!",
  });
  const { workspace, stages } = provisionWorkspace(db, {
    name: "Multan Prime Properties",
    slug: "multan-prime",
    industry: "REAL_ESTATE",
    currency: "PKR",
    timezone: "Asia/Karachi",
    ownerId: owner.id,
    planTier: "GROWTH",
    planStatus: "ACTIVE",
  });
  ensureMember(db, workspace.id, ayesha.id, "AGENT");
  ensureMember(db, workspace.id, bilal.id, "MANAGER");
  const who = { owner: owner.id, a: ayesha.id, b: bilal.id };
  const stageId = (name: string) => stages.find((stage) => stage.name === name)!.id;
  const tz = workspace.timezone;

  const people: {
    key: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    status: ContactStatus;
    source: string;
    tags: string[];
    assignee: PersonKey;
    custom: Record<string, string>;
    note: string;
    ageHours: number;
  }[] = [
    {
      key: "fatima",
      name: "Fatima Khalid",
      email: "fatima.khalid@gmail.com",
      phone: "923001112233",
      company: "",
      status: "LEAD",
      source: "Facebook",
      tags: ["hot", "dha"],
      assignee: "a",
      custom: { property_type: "Residential Plot", budget: "18500000", city_area: "DHA Multan", plot_size: "10 Marla" },
      note: "Asked for a Saturday viewing after Asr. Wants a quiet street in DHA Multan and can stretch the budget for a corner plot.",
      ageHours: 6,
    },
    {
      key: "usman",
      name: "Usman Ali",
      email: "usman.ali@bosantrading.pk",
      phone: "923214445566",
      company: "Bosan Trading",
      status: "ACTIVE",
      source: "Walk-in",
      tags: ["commercial"],
      assignee: "b",
      custom: { property_type: "Commercial Shop", budget: "42000000", city_area: "Bosan Road", plot_size: "4 Marla" },
      note: "Comparing two shops on Bosan Road. Asked for a written offer before he speaks with his brother in Karachi.",
      ageHours: 20,
    },
    {
      key: "sara",
      name: "Sara Iqbal",
      email: "sara.iqbal@gmail.com",
      phone: "923331112244",
      company: "",
      status: "CUSTOMER",
      source: "Referral",
      tags: ["cantt", "hot"],
      assignee: "owner",
      custom: { property_type: "House", budget: "65000000", city_area: "Multan Cantt", plot_size: "1 Kanal" },
      note: "Token discussion is underway. She wants the sale agreement in both English and Urdu.",
      ageHours: 3,
    },
    {
      key: "imran",
      name: "Imran Shah",
      email: "imran.shah@yahoo.com",
      phone: "923009876543",
      company: "",
      status: "LEAD",
      source: "WhatsApp",
      tags: ["model-town"],
      assignee: "a",
      custom: { property_type: "Residential Plot", budget: "9800000", city_area: "Model Town", plot_size: "5 Marla" },
      note: "First message came on WhatsApp. Looking for a 5 marla plot for his parents.",
      ageHours: 30,
    },
    {
      key: "nadia",
      name: "Nadia Hussain",
      email: "nadia.hussain@gmail.com",
      phone: "923455551010",
      company: "",
      status: "ACTIVE",
      source: "OLX",
      tags: ["apartment"],
      assignee: "a",
      custom: { property_type: "Apartment", budget: "12500000", city_area: "Shah Rukn-e-Alam", plot_size: "7 Marla" },
      note: "Wants a first-floor apartment near her clinic. Covered parking is non-negotiable.",
      ageHours: 14,
    },
    {
      key: "ahmed",
      name: "Ahmed Farooq",
      email: "ahmed.farooq@outlook.com",
      phone: "447700900123",
      company: "",
      status: "LEAD",
      source: "Overseas referral",
      tags: ["overseas", "bahria"],
      assignee: "b",
      custom: { property_type: "House", budget: "72000000", city_area: "Bahria Town Multan", plot_size: "1 Kanal" },
      note: "Calling from Manchester. Wants a house his parents can move into next year and prefers WhatsApp over email.",
      ageHours: 5,
    },
    {
      key: "kamran",
      name: "Kamran Yousaf",
      email: "kamran.yousaf@gmail.com",
      phone: "923331234567",
      company: "Yousaf Farms",
      status: "LEAD",
      source: "Cold call",
      tags: ["agriculture"],
      assignee: "owner",
      custom: { property_type: "Agricultural Land", budget: "30000000", city_area: "Vehari Road", plot_size: "4 Kanal" },
      note: "Asked whether the approach road stays open in the rainy season.",
      ageHours: 48,
    },
    {
      key: "hira",
      name: "Hira Noor",
      email: "hira.noor@gmail.com",
      phone: "923009998877",
      company: "",
      status: "LEAD",
      source: "Instagram",
      tags: ["wapda"],
      assignee: "a",
      custom: { property_type: "Residential Plot", budget: "15000000", city_area: "Wapda Town", plot_size: "10 Marla" },
      note: "Saw the Instagram reel. Wants photos of the park-facing side before she visits.",
      ageHours: 10,
    },
    {
      key: "rashid",
      name: "Rashid Mehmood",
      email: "rashid.mehmood@gmail.com",
      phone: "923216667788",
      company: "",
      status: "CUSTOMER",
      source: "Referral",
      tags: ["won"],
      assignee: "owner",
      custom: { property_type: "Residential Plot", budget: "14200000", city_area: "Wapda Town", plot_size: "10 Marla" },
      note: "Sale completed last month. Asked the desk to watch for a similar plot for his cousin.",
      ageHours: 240,
    },
    {
      key: "zeeshan",
      name: "Zeeshan Tariq",
      email: "zeeshan.tariq@gmail.com",
      phone: "923028887766",
      company: "",
      status: "LOST",
      source: "Facebook",
      tags: ["lost"],
      assignee: "b",
      custom: { property_type: "Residential Plot", budget: "8000000", city_area: "Shah Rukn-e-Alam", plot_size: "5 Marla" },
      note: "Budget and location did not meet. He left the door open for a smaller plot later.",
      ageHours: 120,
    },
    {
      key: "sana",
      name: "Sana Javed",
      email: "sana.javed@gmail.com",
      phone: "923457771122",
      company: "",
      status: "CUSTOMER",
      source: "Walk-in",
      tags: ["won"],
      assignee: "a",
      custom: { property_type: "Apartment", budget: "11000000", city_area: "Multan Cantt", plot_size: "1350 sq ft" },
      note: "Keys handed over. She asked for a painter recommendation in Cantt.",
      ageHours: 80,
    },
  ];

  const contactIds: Record<string, string> = {};
  for (const person of people) {
    const id = newId();
    contactIds[person.key] = id;
    const stamp = hoursAgo(person.ageHours);
    db.contacts.push({
      id,
      workspaceId: workspace.id,
      name: person.name,
      email: person.email,
      phone: person.phone,
      company: person.company,
      status: person.status,
      source: person.source,
      tags: person.tags,
      assigneeId: who[person.assignee],
      custom: person.custom,
      createdAt: stamp,
      updatedAt: stamp,
    });
    db.notes.push({
      id: newId(),
      workspaceId: workspace.id,
      contactId: id,
      authorId: who[person.assignee],
      body: person.note,
      createdAt: stamp,
    });
  }

  const deals: { key: string; title: string; contact: string; stage: string; amount: number; assignee: PersonKey }[] = [
    { key: "fatima", title: "DHA Multan 10 Marla Plot", contact: "fatima", stage: "Viewing Scheduled", amount: 18500000, assignee: "a" },
    { key: "usman", title: "Bosan Road Commercial Shop", contact: "usman", stage: "Offer Made", amount: 42000000, assignee: "b" },
    { key: "sara", title: "Cantt 1 Kanal House", contact: "sara", stage: "Under Contract", amount: 65000000, assignee: "owner" },
    { key: "imran", title: "Model Town 5 Marla", contact: "imran", stage: "New Inquiry", amount: 9800000, assignee: "a" },
    { key: "nadia", title: "Shah Rukn-e-Alam Apartment", contact: "nadia", stage: "Offer Made", amount: 12500000, assignee: "a" },
    { key: "ahmed", title: "Bahria Town 1 Kanal House", contact: "ahmed", stage: "Viewing Scheduled", amount: 72000000, assignee: "b" },
    { key: "kamran", title: "Vehari Road Agricultural Land", contact: "kamran", stage: "New Inquiry", amount: 30000000, assignee: "owner" },
    { key: "hira", title: "Wapda Town 10 Marla", contact: "hira", stage: "New Inquiry", amount: 15000000, assignee: "a" },
    { key: "rashid", title: "Wapda Town Plot", contact: "rashid", stage: "Closed Won", amount: 14200000, assignee: "owner" },
    { key: "zeeshan", title: "Shah Rukn-e-Alam Plot", contact: "zeeshan", stage: "Closed Lost", amount: 8000000, assignee: "b" },
    { key: "sana", title: "Cantt Apartment", contact: "sana", stage: "Closed Won", amount: 11000000, assignee: "a" },
  ];
  const dealIds: Record<string, string> = {};
  for (const deal of deals) {
    const id = newId();
    dealIds[deal.key] = id;
    db.deals.push({
      id,
      workspaceId: workspace.id,
      title: deal.title,
      contactId: contactIds[deal.contact],
      stageId: stageId(deal.stage),
      amount: deal.amount,
      assigneeId: who[deal.assignee],
      createdAt: hoursAgo(40),
      updatedAt: hoursAgo(4),
    });
  }

  const tasks: {
    title: string;
    due: string;
    priority: Priority;
    status: TaskStatus;
    assignee: PersonKey;
    contact: string;
  }[] = [
    { title: "Confirm Saturday viewing with Fatima Khalid", due: isoInZone(0, 16, 0, tz), priority: "HIGH", status: "OPEN", assignee: "a", contact: "fatima" },
    { title: "Send token paperwork to Sara Iqbal", due: isoInZone(0, 12, 30, tz), priority: "HIGH", status: "OPEN", assignee: "b", contact: "sara" },
    { title: "Follow up with Usman Ali on the commercial offer", due: isoInZone(-1, 11, 0, tz), priority: "MEDIUM", status: "OPEN", assignee: "owner", contact: "usman" },
    { title: "WhatsApp Ahmed Farooq during the UK evening", due: isoInZone(2, 18, 0, tz), priority: "MEDIUM", status: "OPEN", assignee: "b", contact: "ahmed" },
    { title: "Collect Nadia Hussain's CNIC copy", due: isoInZone(1, 15, 0, tz), priority: "LOW", status: "OPEN", assignee: "a", contact: "nadia" },
    { title: "File the signed papers for Rashid Mehmood", due: isoInZone(-1, 17, 0, tz), priority: "MEDIUM", status: "DONE", assignee: "owner", contact: "rashid" },
  ];
  for (const task of tasks) {
    db.tasks.push({
      id: newId(),
      workspaceId: workspace.id,
      title: task.title,
      details: "",
      dueAt: task.due,
      priority: task.priority,
      status: task.status,
      contactId: contactIds[task.contact],
      dealId: dealIds[task.contact],
      assigneeId: who[task.assignee],
      createdAt: hoursAgo(12),
    });
  }

  logActivity(db, workspace.id, "Ayesha Siddiqui logged a viewing request from Fatima Khalid for DHA Multan.");
  logActivity(db, workspace.id, "Bilal Qureshi recorded an offer on the Bosan Road shop.");
  logActivity(db, workspace.id, "Hammad Raza moved Cantt 1 Kanal House to Under Contract.");
  logActivity(db, workspace.id, "Sana Javed's Cantt apartment was marked Closed Won.");
  logActivity(db, workspace.id, "Zeeshan Tariq was marked Closed Lost after the budget did not match.");
  logActivity(db, workspace.id, "Ahmed Farooq asked for a WhatsApp update from Manchester.");
}

async function seedApex(db: Database) {
  if (db.workspaces.some((workspace) => workspace.slug === "apex-digital")) return;
  const owner = await ensureUser(db, {
    email: "owner@apexdigital.io",
    name: "Elena Vargas",
    password: "Demo123!",
  });
  const marcus = await ensureUser(db, {
    email: "marcus@apexdigital.io",
    name: "Marcus Hale",
    password: "Demo123!",
  });
  const priya = await ensureUser(db, {
    email: "priya@apexdigital.io",
    name: "Priya Shah",
    password: "Demo123!",
  });
  const { workspace, stages } = provisionWorkspace(db, {
    name: "Apex Digital Solutions",
    slug: "apex-digital",
    industry: "AGENCY",
    currency: "USD",
    timezone: "America/New_York",
    ownerId: owner.id,
    planTier: "ENTERPRISE",
    planStatus: "ACTIVE",
  });
  ensureMember(db, workspace.id, marcus.id, "MANAGER");
  ensureMember(db, workspace.id, priya.id, "AGENT");
  const who = { owner: owner.id, a: priya.id, b: marcus.id };
  const stageId = (name: string) => stages.find((stage) => stage.name === name)!.id;
  const tz = workspace.timezone;

  const people: {
    key: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    status: ContactStatus;
    source: string;
    tags: string[];
    assignee: PersonKey;
    custom: Record<string, string>;
    note: string;
    ageHours: number;
  }[] = [
    {
      key: "maya",
      name: "Maya Chen",
      email: "maya.chen@northwind.io",
      phone: "14155550110",
      company: "Northwind Analytics",
      status: "LEAD",
      source: "Website",
      tags: ["saas", "priority"],
      assignee: "a",
      custom: { service_needed: "Website redesign", monthly_budget: "8000", website_url: "https://northwind.io" },
      note: "Wants the marketing site rebuilt before a Series B announcement. Decision sits with Maya and the head of product.",
      ageHours: 8,
    },
    {
      key: "james",
      name: "James Okonkwo",
      email: "james@lagosfreight.com",
      phone: "2348012345678",
      company: "Lagos Freight Co",
      status: "ACTIVE",
      source: "LinkedIn",
      tags: ["logistics"],
      assignee: "b",
      custom: { service_needed: "CRM implementation", monthly_budget: "4500", website_url: "https://lagosfreight.com" },
      note: "Ops team still tracks leads in spreadsheets. Asked for a phased rollout that starts with the sales desk.",
      ageHours: 26,
    },
    {
      key: "sophie",
      name: "Sophie Laurent",
      email: "sophie@atelierlyon.fr",
      phone: "33142000000",
      company: "Atelier Lyon",
      status: "LEAD",
      source: "Referral",
      tags: ["brand"],
      assignee: "a",
      custom: { service_needed: "Brand and SEO", monthly_budget: "3200", website_url: "https://atelierlyon.fr" },
      note: "Referred by a Paris studio. Wants English and French landing pages, not a full rebuild.",
      ageHours: 18,
    },
    {
      key: "omar",
      name: "Omar Haddad",
      email: "omar@gulfhospitality.ae",
      phone: "971501112233",
      company: "Gulf Hospitality",
      status: "ACTIVE",
      source: "Conference",
      tags: ["dubai", "app"],
      assignee: "owner",
      custom: { service_needed: "Guest app", monthly_budget: "12000", website_url: "https://gulfhospitality.ae" },
      note: "Met at a Dubai hospitality forum. Needs a guest-request flow for two hotels before the high season.",
      ageHours: 4,
    },
    {
      key: "hannah",
      name: "Hannah Brooks",
      email: "hannah@brookseditorial.com",
      phone: "442079001234",
      company: "Brooks Editorial",
      status: "LEAD",
      source: "Email",
      tags: ["content"],
      assignee: "a",
      custom: { service_needed: "Content retainer", monthly_budget: "2400", website_url: "https://brookseditorial.com" },
      note: "Looking for a monthly content partner, not a one-off campaign. Budget is firm.",
      ageHours: 36,
    },
    {
      key: "kenji",
      name: "Kenji Sato",
      email: "kenji@sato-studio.jp",
      phone: "81312345678",
      company: "Sato Studio",
      status: "ACTIVE",
      source: "Website",
      tags: ["japan"],
      assignee: "b",
      custom: { service_needed: "Landing pages", monthly_budget: "6000", website_url: "https://sato-studio.jp" },
      note: "Needs three campaign landing pages in English. Prefers written updates over calls.",
      ageHours: 12,
    },
    {
      key: "lina",
      name: "Lina Ortega",
      email: "lina@heliopayroll.com",
      phone: "14155550199",
      company: "Helio Payroll",
      status: "CUSTOMER",
      source: "Referral",
      tags: ["won", "retainer"],
      assignee: "owner",
      custom: { service_needed: "Payroll marketing retainer", monthly_budget: "5500", website_url: "https://heliopayroll.com" },
      note: "Retainer started last quarter. Monthly reporting goes to Lina every first Monday.",
      ageHours: 200,
    },
    {
      key: "chris",
      name: "Chris Dalton",
      email: "chris@brightcart.io",
      phone: "14155550222",
      company: "BrightCart",
      status: "LOST",
      source: "Cold email",
      tags: ["lost"],
      assignee: "b",
      custom: { service_needed: "Retention project", monthly_budget: "7000", website_url: "https://brightcart.io" },
      note: "Budget freeze after a funding delay. Asked to be contacted again next quarter.",
      ageHours: 90,
    },
    {
      key: "amira",
      name: "Amira Hassan",
      email: "amira@northstarhq.com",
      phone: "14155550333",
      company: "Northstar HQ",
      status: "CUSTOMER",
      source: "Partner",
      tags: ["won"],
      assignee: "a",
      custom: { service_needed: "Onboarding site", monthly_budget: "9000", website_url: "https://northstarhq.com" },
      note: "Onboarding site shipped. Amira wants a phase-two help centre later in the year.",
      ageHours: 160,
    },
  ];

  const contactIds: Record<string, string> = {};
  for (const person of people) {
    const id = newId();
    contactIds[person.key] = id;
    const stamp = hoursAgo(person.ageHours);
    db.contacts.push({
      id,
      workspaceId: workspace.id,
      name: person.name,
      email: person.email,
      phone: person.phone,
      company: person.company,
      status: person.status,
      source: person.source,
      tags: person.tags,
      assigneeId: who[person.assignee],
      custom: person.custom,
      createdAt: stamp,
      updatedAt: stamp,
    });
    db.notes.push({
      id: newId(),
      workspaceId: workspace.id,
      contactId: id,
      authorId: who[person.assignee],
      body: person.note,
      createdAt: stamp,
    });
  }

  const deals: { key: string; title: string; stage: string; amount: number; assignee: PersonKey }[] = [
    { key: "maya", title: "Northwind website redesign", stage: "Discovery Call", amount: 8000, assignee: "a" },
    { key: "james", title: "Lagos Freight CRM", stage: "Proposal Sent", amount: 4500, assignee: "b" },
    { key: "sophie", title: "Atelier Lyon brand retainer", stage: "Negotiation", amount: 3200, assignee: "a" },
    { key: "omar", title: "Gulf Hospitality guest app", stage: "Proposal Sent", amount: 12000, assignee: "owner" },
    { key: "hannah", title: "Brooks editorial retainer", stage: "New Lead", amount: 2400, assignee: "a" },
    { key: "kenji", title: "Sato Studio landing pages", stage: "Discovery Call", amount: 6000, assignee: "b" },
    { key: "lina", title: "Helio Payroll retainer", stage: "Won / Retainer", amount: 5500, assignee: "owner" },
    { key: "chris", title: "BrightCart retention", stage: "Lost", amount: 7000, assignee: "b" },
    { key: "amira", title: "Northstar onboarding site", stage: "Won / Retainer", amount: 9000, assignee: "a" },
  ];
  const dealIds: Record<string, string> = {};
  for (const deal of deals) {
    const id = newId();
    dealIds[deal.key] = id;
    db.deals.push({
      id,
      workspaceId: workspace.id,
      title: deal.title,
      contactId: contactIds[deal.key],
      stageId: stageId(deal.stage),
      amount: deal.amount,
      assigneeId: who[deal.assignee],
      createdAt: hoursAgo(50),
      updatedAt: hoursAgo(6),
    });
  }

  const tasks: {
    title: string;
    due: string;
    priority: Priority;
    status: TaskStatus;
    assignee: PersonKey;
    contact: string;
  }[] = [
    { title: "Send Maya the discovery notes", due: isoInZone(0, 11, 0, tz), priority: "HIGH", status: "OPEN", assignee: "a", contact: "maya" },
    { title: "Chase James on the CRM proposal", due: isoInZone(-1, 15, 0, tz), priority: "HIGH", status: "OPEN", assignee: "b", contact: "james" },
    { title: "Prepare Omar's phased quote", due: isoInZone(1, 10, 0, tz), priority: "MEDIUM", status: "OPEN", assignee: "owner", contact: "omar" },
    { title: "Ask Hannah for brand samples", due: isoInZone(3, 13, 0, tz), priority: "LOW", status: "OPEN", assignee: "a", contact: "hannah" },
    { title: "Send Kenji the intro-call recap", due: isoInZone(0, 16, 30, tz), priority: "MEDIUM", status: "OPEN", assignee: "b", contact: "kenji" },
    { title: "Archive the BrightCart loss notes", due: isoInZone(-1, 12, 0, tz), priority: "LOW", status: "DONE", assignee: "b", contact: "chris" },
  ];
  for (const task of tasks) {
    db.tasks.push({
      id: newId(),
      workspaceId: workspace.id,
      title: task.title,
      details: "",
      dueAt: task.due,
      priority: task.priority,
      status: task.status,
      contactId: contactIds[task.contact],
      dealId: dealIds[task.contact],
      assigneeId: who[task.assignee],
      createdAt: hoursAgo(10),
    });
  }

  logActivity(db, workspace.id, "Priya Shah booked a discovery call with Maya Chen at Northwind.");
  logActivity(db, workspace.id, "Marcus Hale sent the Lagos Freight CRM proposal.");
  logActivity(db, workspace.id, "Elena Vargas logged the Gulf Hospitality guest-app brief.");
  logActivity(db, workspace.id, "Helio Payroll moved onto the retainer.");
  logActivity(db, workspace.id, "BrightCart was marked lost after a budget freeze.");
  logActivity(db, workspace.id, "Northstar's onboarding site was marked won.");
}
