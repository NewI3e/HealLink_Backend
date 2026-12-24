import env from '../../config/env.js';
import AppError from '../../errors/AppError.js';
import { DepartmentModel } from '../departments/department.modeles.js';
import { DoctorModel } from '../doctors/doctor.modeles.js';

/* -------------------------------------------------------------------------- */
/*  Public types                                                              */
/* -------------------------------------------------------------------------- */

export const AI_URGENCIES = ['ROUTINE', 'SOON', 'URGENT', 'EMERGENCY'] as const;
export type AiUrgency = (typeof AI_URGENCIES)[number];

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatInput {
  message?: unknown;
  history?: unknown;
}

interface LeanUser {
  _id: unknown;
  name?: string;
  email?: string;
  image?: string;
  phone?: string;
  role?: string;
  status?: string;
}

interface LeanDepartment {
  _id: unknown;
  name?: string;
  slug?: string;
  departmentCode?: string;
  description?: string;
  icon?: string;
}

interface LeanDoctor {
  _id: unknown;
  userId?: LeanUser | null;
  departmentId?: LeanDepartment | null;
  departmentName?: string;
  registrationNo?: string;
  specialty?: string;
  subSpecialties?: string[];
  qualifications?: string;
  clinic?: {
    name?: string;
    city?: string;
    address?: string;
    phone?: string;
  };
  baseFee?: number;
  experienceYears?: number;
  about?: string;
  verificationStatus?: string;
  isVerified?: boolean;
  isSuspended?: boolean;
  ratingAvg?: number;
  ratingCount?: number;
}

interface AiModelPayload {
  reply?: unknown;
  summary?: unknown;
  urgency?: unknown;
  departmentNames?: unknown;
  specialistIds?: unknown;
  followUpQuestions?: unknown;
}

/* -------------------------------------------------------------------------- */
/*  Constants                                                                 */
/* -------------------------------------------------------------------------- */

export const AI_DISCLAIMER =
  'This AI guidance is for general information only. It is not a diagnosis and does not replace an examination by a licensed clinician. If your symptoms are severe, worsening, or you think you may be having an emergency, call your local emergency number or go to the nearest emergency department immediately.';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_MESSAGES = 10;
const MAX_DOCTORS = 40;
const MAX_SPECIALIST_MATCHES = 3;
const AI_TIMEOUT_MS = 18000;
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models';

const URGENCY_LABELS: Record<AiUrgency, string> = {
  ROUTINE: 'Routine — book a regular consultation',
  SOON: 'See a clinician soon',
  URGENT: 'Urgent care advised',
  EMERGENCY: 'Emergency — seek help now',
};

/**
 * Symptom keywords used for two things:
 *  1. A deterministic fallback when the LLM is unavailable.
 *  2. A safety net that boosts the right department if the model omits one.
 * Keys are department slugs from the departments collection.
 */
const DEPARTMENT_KEYWORDS: Record<string, string[]> = {
  cardiology: [
    'chest pain',
    'chest pressure',
    'chest tightness',
    'heart',
    'palpitation',
    'blood pressure',
    'hypertension',
    'cholesterol',
    'shortness of breath',
  ],
  neurology: [
    'headache',
    'migraine',
    'seizure',
    'numbness',
    'tingling',
    'dizziness',
    'memory',
    'tremor',
    'stroke',
    'nerve',
  ],
  orthopedics: [
    'bone',
    'joint',
    'back pain',
    'knee',
    'shoulder',
    'fracture',
    'sprain',
    'neck pain',
    'arthritis',
    'muscle',
  ],
  pediatrics: ['child', 'infant', 'baby', 'toddler', 'newborn', 'kid'],
  dermatology: [
    'skin',
    'rash',
    'acne',
    'itch',
    'eczema',
    'hair loss',
    'nail',
    'mole',
    'psoriasis',
  ],
  gynecology: [
    'pregnan',
    'period',
    'menstrual',
    'pelvic',
    'vaginal',
    'uterus',
    'ovary',
    'pcos',
  ],
  oncology: ['cancer', 'tumor', 'tumour', 'lump', 'chemotherapy', 'biopsy'],
  ent: [
    'ear',
    'nose',
    'throat',
    'sinus',
    'hearing',
    'tonsil',
    'sore throat',
    'snoring',
  ],
  urology: [
    'urine',
    'urinary',
    'kidney',
    'bladder',
    'prostate',
    'testicle',
    'burning urination',
  ],
  'general-medicine': [
    'fever',
    'fatigue',
    'cold',
    'flu',
    'infection',
    'checkup',
    'check-up',
    'cough',
    'body ache',
  ],
};

/**
 * Patterns that should always be treated as an emergency, even if the model
 * is conservative. This is intentionally separate from the LLM so safety does
 * not depend on model output.
 */
const EMERGENCY_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /(can'?t|cannot|difficulty|trouble)\s+(to\s+)?breath/i,
    label: 'Difficulty breathing',
  },
  { pattern: /shortness of breath/i, label: 'Shortness of breath' },
  {
    pattern: /(crushing|severe)\s+chest\s+(pain|pressure)/i,
    label: 'Severe chest pain or pressure',
  },
  {
    pattern: /chest\s+pain.*(arm|jaw|sweat|breath)/i,
    label: 'Chest pain spreading to the arm or jaw',
  },
  {
    pattern: /(face|arm|leg)\s+(droop|drooping|weak|weakness|numb)/i,
    label: 'Sudden weakness or numbness on one side',
  },
  { pattern: /slurred speech/i, label: 'Slurred speech' },
  {
    pattern: /(severe|heavy|uncontrolled)\s+bleeding/i,
    label: 'Severe or uncontrolled bleeding',
  },
  {
    pattern: /(unconscious|passed out|fainting|unresponsive)/i,
    label: 'Loss of consciousness',
  },
  { pattern: /seizure/i, label: 'Seizure activity' },
  {
    pattern: /(suicid|self[- ]?harm|kill myself|end my life)/i,
    label: 'Thoughts of self-harm',
  },
  {
    pattern: /(anaphyla|throat closing|swollen tongue)/i,
    label: 'Signs of a severe allergic reaction',
  },
  {
    pattern: /(pregnan\w*).*(bleeding|no movement)/i,
    label: 'Pregnancy with bleeding or reduced fetal movement',
  },
];

const URGENT_PATTERNS: RegExp[] = [
  /chest pain/i,
  /high fever/i,
  /fever.*(3|three|four|five)\s+days/i,
  /severe (abdominal|stomach) pain/i,
  /(can'?t|cannot)\s+keep\s+(food|fluids|water)/i,
  /vision loss/i,
  /(deep|infected)\s+wound/i,
  /(swollen|stiff)\s+neck/i,
];

const EMERGENCY_REPLY_LEAD =
  'This may be a medical emergency. Please call your local emergency number or go to the nearest emergency department right now. Do not drive yourself if you feel faint or very unwell.';

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

const asString = (value: unknown, maxLength = 1000): string => {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
};

const asStringArray = (value: unknown, max = 5): string[] => {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of value) {
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text.slice(0, 240));
    if (result.length >= max) break;
  }

  return result;
};

const normalizeUrgency = (value: unknown): AiUrgency => {
  const text = asString(value, 40).toUpperCase();
  return (AI_URGENCIES as readonly string[]).includes(text)
    ? (text as AiUrgency)
    : 'ROUTINE';
};

const formatMoney = (value: unknown): string => {
  const amount = Number(value);
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
};

const doctorName = (doctor: LeanDoctor): string =>
  doctor.userId?.name?.trim() || 'Medical Specialist';

const doctorDepartment = (doctor: LeanDoctor): string =>
  doctor.departmentName?.trim() ||
  doctor.departmentId?.name?.trim() ||
  'General Medicine';

const parseHistory = (value: unknown): AiChatMessage[] => {
  if (!Array.isArray(value)) return [];

  const messages: AiChatMessage[] = [];

  for (const item of value.slice(-MAX_HISTORY_MESSAGES)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const role = record.role === 'assistant' ? 'assistant' : 'user';
    const content = asString(record.content, MAX_MESSAGE_LENGTH);

    if (content) messages.push({ role, content });
  }

  return messages;
};

/* -------------------------------------------------------------------------- */
/*  Data loading                                                              */
/* -------------------------------------------------------------------------- */

const loadCatalog = async (): Promise<{
  departments: LeanDepartment[];
  doctors: LeanDoctor[];
}> => {
  const [departmentDocs, doctorDocs] = await Promise.all([
    DepartmentModel.find({ isActive: true }).sort({ createdAt: 1 }).lean(),
    DoctorModel.find({ isVerified: true, isSuspended: false })
      .populate('userId', 'name email image phone role status')
      .populate('departmentId', 'name slug departmentCode description icon')
      .sort({ ratingAvg: -1, experienceYears: -1 })
      .limit(MAX_DOCTORS)
      .lean(),
  ]);

  return {
    departments: departmentDocs as unknown as LeanDepartment[],
    doctors: doctorDocs as unknown as LeanDoctor[],
  };
};

/* -------------------------------------------------------------------------- */
/*  Prompting                                                                 */
/* -------------------------------------------------------------------------- */

const buildSystemPrompt = (
  departments: LeanDepartment[],
  doctors: LeanDoctor[],
): string => {
  const departmentCatalog = departments
    .map(
      (department) =>
        `- ${department.name} (${department.slug}): ${department.description ?? 'General care'}`,
    )
    .join('\n');

  const doctorCatalog =
    doctors
      .map((doctor) => {
        const name = doctorName(doctor);
        const city = doctor.clinic?.city?.trim() || 'clinic city not listed';
        const rating = Number(doctor.ratingAvg) || 0;
        return `- id=${String(doctor._id)} | ${name} | ${doctorDepartment(doctor)} | specialty: ${doctor.specialty || 'not listed'} | ${city} | fee ${formatMoney(doctor.baseFee)} | rating ${rating.toFixed(1)}`;
      })
      .join('\n') || 'No verified specialists are currently listed.';

  return `You are HealthLink, the AI Health Assistant for HealthLink, a healthcare booking platform.

YOUR JOB
- Give brief, calm, plain-language initial triage guidance based on the patient's message and conversation history.
- Recommend one to three departments from the HealthLink DEPARTMENTS list. Use the exact department name.
- Recommend up to three specialists from the HealthLink SPECIALISTS list only when their department fits. Use the exact id string.
- Ask at most two useful follow-up questions when important context is missing.

SAFETY RULES (must follow)
- Never claim to diagnose, never give a definitive diagnosis, and never prescribe medicines, doses, or treatments.
- Use cautious language such as "may", "could", and "a clinician can assess".
- If symptoms suggest an emergency (difficulty breathing, crushing chest pain, stroke signs, severe bleeding, seizure, loss of consciousness, thoughts of self-harm, severe allergic reaction, pregnancy bleeding), set urgency to EMERGENCY and tell the patient to call their local emergency number or go to the nearest emergency department now.
- Do not discourage the patient from seeking in-person care.
- Do not invent doctors, departments, prices, or availability. Only use the lists below.
- If no listed specialist fits, return an empty recommendedSpecialists array and explain that a clinician in the recommended department can help.

STYLE
- reply: at most 70 words, warm and direct. Use 1-2 short paragraphs. No markdown headings, tables, or code. Never repeat phrases.
- summary: one sentence summarising the concern.
- departmentNames: 1-3 exact department names copied from the list below.
- specialistIds: 0-3 exact id strings copied from the list below.
- followUpQuestions: 0-2 short questions.
- urgency must be one of ROUTINE, SOON, URGENT, EMERGENCY.

HealthLink DEPARTMENTS
${departmentCatalog || '- General Medicine (general-medicine)'}

HealthLink SPECIALISTS
${doctorCatalog}`;
};

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description: 'Conversational triage guidance, at most 70 words.',
    },
    summary: { type: 'STRING', description: 'One-sentence summary.' },
    urgency: { type: 'STRING', enum: [...AI_URGENCIES] },
    departmentNames: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Exact department names from the provided list.',
    },
    specialistIds: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Exact specialist ids from the provided list.',
    },
    followUpQuestions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: [
    'reply',
    'summary',
    'urgency',
    'departmentNames',
    'specialistIds',
    'followUpQuestions',
  ],
};

const unwrapReplyText = (value: string): string => {
  const trimmed = value.trim();

  if (!trimmed.startsWith('{')) return trimmed;

  try {
    const parsed = JSON.parse(trimmed) as AiModelPayload;
    if (typeof parsed.reply === 'string') return parsed.reply.trim();
  } catch {
    const match = /"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(trimmed);
    if (match) {
      try {
        return (JSON.parse(`"${match[1]}"`) as string).trim();
      } catch {
        // Ignore and return the original text below.
      }
    }
  }

  return trimmed;
};

/** Stops the model when it degenerates into repeating the same phrase. */
const collapseRepetition = (text: string): string => {
  for (let size = 8; size <= 80; size += 2) {
    for (let i = 0; i + size * 3 <= text.length; i += 1) {
      const phrase = text.slice(i, i + size);
      if (!phrase.trim()) continue;

      let repeats = 1;
      let cursor = i + size;

      while (text.slice(cursor, cursor + size) === phrase) {
        repeats += 1;
        cursor += size;
      }

      if (repeats >= 3) {
        return text.slice(0, i + size).trimEnd();
      }
    }
  }

  return text;
};

const sanitizeReply = (value: string): string => {
  const unwrapped = unwrapReplyText(value);
  const collapsed = collapseRepetition(unwrapped);
  return collapsed.replace(/[ \t]{2,}/g, ' ').trim().slice(0, 2500);
};

const parseModelJson = (text: string): AiModelPayload => {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as AiModelPayload;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');

    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as AiModelPayload;
      } catch {
        // Fall through below.
      }
    }
  }

  // A malformed JSON object should trigger the deterministic fallback rather
  // than leaking raw JSON into the chat transcript.
  if (cleaned.startsWith('{')) {
    throw new Error('AI provider returned malformed JSON');
  }

  // If the model ignored the schema, still use its prose as the reply.
  return { reply: cleaned };
};

interface AiProviderError extends Error {
  status?: number;
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

const requestGemini = async (
  systemPrompt: string,
  history: AiChatMessage[],
  message: string,
): Promise<AiModelPayload> => {
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('Gemini API key is not configured');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  const contents = [
    ...history.map((item) => ({
      role: item.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: item.content }],
    })),
    { role: 'user', parts: [{ text: message }] },
  ];

  try {
    const response = await fetch(
      `${GEMINI_ENDPOINT}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.25,
            topP: 0.9,
            maxOutputTokens: 500,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
          },
        }),
        signal: controller.signal,
      },
    );

    const payload = (await response.json()) as GeminiResponse;

    if (!response.ok) {
      const error: AiProviderError = new Error(
        payload.error?.message || `Gemini responded with ${response.status}`,
      );
      error.status = response.status;
      throw error;
    }

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text as string)
      .join('')
      .trim();

    if (!text) {
      throw new Error('Gemini returned an empty response');
    }

    return parseModelJson(text);
  } finally {
    clearTimeout(timeout);
  }
};

const callGemini = async (
  systemPrompt: string,
  history: AiChatMessage[],
  message: string,
): Promise<AiModelPayload> => {
  let lastError: unknown;

  // One quick retry smooths over transient 429/503 spikes from the provider.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await requestGemini(systemPrompt, history, message);
    } catch (error) {
      lastError = error;
      const status = (error as AiProviderError).status;
      const retryable = status !== undefined && RETRYABLE_STATUSES.has(status);

      if (!retryable || attempt === 1) break;

      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('AI provider request failed');
};

/* -------------------------------------------------------------------------- */
/*  Rule-based fallback & matching                                            */
/* -------------------------------------------------------------------------- */

const findDepartmentByName = (
  value: string,
  departments: LeanDepartment[],
): LeanDepartment | undefined => {
  const needle = value.toLowerCase().trim();
  if (!needle) return undefined;

  return (
    departments.find((department) => {
      const name = (department.name ?? '').toLowerCase();
      const slug = (department.slug ?? '').toLowerCase();
      const code = (department.departmentCode ?? '').toLowerCase();
      return name === needle || slug === needle || code === needle;
    }) ??
    departments.find((department) => {
      const name = (department.name ?? '').toLowerCase();
      const slug = (department.slug ?? '').toLowerCase();
      return (
        (name && (needle.includes(name) || name.includes(needle))) ||
        (slug && (needle.includes(slug) || slug.includes(needle)))
      );
    })
  );
};

const matchDepartmentsByKeywords = (
  message: string,
  departments: LeanDepartment[],
): Array<{ department: LeanDepartment; reason: string }> => {
  const text = message.toLowerCase();
  const scored = departments
    .map((department) => {
      const keywords = DEPARTMENT_KEYWORDS[department.slug ?? ''] ?? [];
      const score = keywords.reduce(
        (total, keyword) => (text.includes(keyword) ? total + 1 : total),
        0,
      );
      return { department, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length > 0) {
    return scored.slice(0, 2).map(({ department }) => ({
      department,
      reason: `Your symptoms may be assessed by a ${department.name} specialist.`,
    }));
  }

  const general =
    departments.find((department) => department.slug === 'general-medicine') ??
    departments[0];

  return general
    ? [
        {
          department: general,
          reason:
            'A general medicine clinician can assess these symptoms and refer you onward if needed.',
        },
      ]
    : [];
};

const detectEmergency = (message: string): string | null => {
  for (const item of EMERGENCY_PATTERNS) {
    if (item.pattern.test(message)) return item.label;
  }
  return null;
};

const looksUrgent = (message: string): boolean =>
  URGENT_PATTERNS.some((pattern) => pattern.test(message));

const buildFallbackPayload = (
  message: string,
  departments: LeanDepartment[],
): AiModelPayload => {
  const emergency = detectEmergency(message);
  const urgent = looksUrgent(message);
  const matches = matchDepartmentsByKeywords(message, departments);
  const departmentNames = matches
    .map((item) => item.department.name)
    .filter((name): name is string => Boolean(name));

  const departmentLine =
    departmentNames.length > 0
      ? `Based on what you described, ${departmentNames.join(' or ')} may be the right place to start.`
      : 'A general medicine clinician can help you decide on the next step.';

  const reply = emergency
    ? `${EMERGENCY_REPLY_LEAD}\n\n${departmentLine} Please do not wait for an online reply if your symptoms are severe.`
    : `Thanks for sharing that. ${departmentLine}\n\nA licensed clinician can examine you, confirm what is going on, and discuss appropriate treatment. I cannot diagnose or prescribe medication.\n\n- Note when the symptoms started and what makes them better or worse.\n- Bring a list of current medicines and allergies to your consultation.\n- Seek in-person care sooner if the symptoms get worse.`;

  return {
    reply,
    summary: `Patient reports: ${message.slice(0, 160)}`,
    urgency: emergency ? 'EMERGENCY' : urgent ? 'URGENT' : 'SOON',
    departmentNames,
    specialistIds: [],
    followUpQuestions: [
      'How long have you had these symptoms?',
      'Is anything making them noticeably better or worse?',
    ],
  };
};

const rankDoctorsForDepartments = (
  doctors: LeanDoctor[],
  departments: LeanDepartment[],
): LeanDoctor[] => {
  const departmentIds = new Set(
    departments.map((department) => String(department._id)),
  );
  const departmentNames = new Set(
    departments.map((department) => (department.name ?? '').toLowerCase()),
  );

  return [...doctors].sort((a, b) => {
    const aMatch =
      departmentIds.has(String(a.departmentId?._id ?? a.departmentId)) ||
      departmentNames.has(doctorDepartment(a).toLowerCase())
        ? 1
        : 0;
    const bMatch =
      departmentIds.has(String(b.departmentId?._id ?? b.departmentId)) ||
      departmentNames.has(doctorDepartment(b).toLowerCase())
        ? 1
        : 0;

    if (aMatch !== bMatch) return bMatch - aMatch;

    const ratingDiff =
      (Number(b.ratingAvg) || 0) - (Number(a.ratingAvg) || 0);
    if (ratingDiff !== 0) return ratingDiff;

    return (Number(a.baseFee) || 0) - (Number(b.baseFee) || 0);
  });
};

const specialistReason = (
  doctor: LeanDoctor,
  department: LeanDoctor['departmentId'] | LeanDepartment | undefined,
): string => {
  const area =
    (department as LeanDepartment | undefined)?.name ||
    doctorDepartment(doctor);
  const subSpecialty = doctor.subSpecialties?.[0]?.trim();

  return subSpecialty
    ? `Verified ${area} specialist with experience in ${subSpecialty.toLowerCase()}.`
    : `Verified ${area} specialist available for consultation on HealthLink.`;
};

/* -------------------------------------------------------------------------- */
/*  Response assembly                                                         */
/* -------------------------------------------------------------------------- */

interface MatchedSpecialist {
  doctor: LeanDoctor;
  reason: string;
}

interface RecommendedDepartment {
  _id: unknown;
  name: string;
  slug: string;
  departmentCode?: string;
  description?: string;
  icon?: string;
  reason: string;
}

export interface AiChatResult {
  reply: string;
  triage: {
    summary: string;
    urgency: AiUrgency;
    urgencyLabel: string;
    redFlags: string[];
    selfCare: string[];
  };
  recommendedDepartments: RecommendedDepartment[];
  matchedSpecialists: MatchedSpecialist[];
  followUpQuestions: string[];
  disclaimer: string;
  source: 'gemini' | 'rule-based';
  model: string;
  generatedAt: string;
}

const DEPARTMENT_RED_FLAGS: Record<string, string[]> = {
  cardiology: [
    'Chest pain spreading to the arm or jaw',
    'Fainting or breathlessness',
  ],
  neurology: [
    'Sudden weakness, facial drooping, or trouble speaking',
    'A sudden severe headache',
  ],
  orthopedics: [
    'Inability to bear weight or a visibly deformed joint',
    'Numbness or tingling in the limb',
  ],
  pediatrics: [
    'Refusal to drink, unusual drowsiness, or trouble breathing',
    'A rash that does not fade under pressure',
  ],
  dermatology: [
    'Rapidly spreading redness, blistering, fever, or pus',
    'Swelling around the eyes or lips',
  ],
  gynecology: [
    'Heavy bleeding or severe pelvic pain',
    'Reduced fetal movement during pregnancy',
  ],
  oncology: ['New severe pain, bleeding, or a rapidly growing lump'],
  ent: ['Trouble breathing or swallowing', 'Swelling around the eye or face'],
  urology: [
    'High fever with flank pain',
    'Passing no urine or visible blood in urine',
  ],
  'general-medicine': [
    'A high fever that will not settle',
    'Fainting, confusion, or difficulty breathing',
  ],
};

const DEPARTMENT_SELF_CARE: Record<string, string> = {
  cardiology: 'Avoid strenuous activity until a clinician reviews your symptoms',
  neurology: 'Rest in a quiet, dim room and avoid driving if you feel dizzy',
  orthopedics: 'Avoid heavy lifting and activities that make the pain worse',
  pediatrics:
    "Offer small, frequent fluids and monitor your child's energy and urination",
  dermatology: 'Avoid scratching and use gentle, fragrance-free skin products',
  gynecology: 'Track the timing and heaviness of any bleeding or pain',
  ent: 'Drink warm fluids and avoid smoke or other irritants',
  urology: 'Stay hydrated and do not hold urine for long periods',
  'general-medicine': 'Rest and drink plenty of fluids',
};

const buildRedFlags = (
  urgency: AiUrgency,
  emergencyLabel: string | null,
  departments: RecommendedDepartment[],
): string[] => {
  const flags: string[] = [];
  const add = (value: string) => {
    if (value && !flags.includes(value)) flags.push(value);
  };

  if (emergencyLabel) add(emergencyLabel);

  for (const department of departments) {
    for (const flag of DEPARTMENT_RED_FLAGS[department.slug] ?? []) add(flag);
  }

  if (urgency === 'EMERGENCY') add('Any sudden worsening of your symptoms');
  add('Symptoms that suddenly get much worse');

  return flags.slice(0, 3);
};

const buildSelfCare = (departments: RecommendedDepartment[]): string[] => {
  const items: string[] = [];

  for (const department of departments) {
    const tip = DEPARTMENT_SELF_CARE[department.slug];
    if (tip && !items.includes(tip)) items.push(tip);
  }

  const generic = [
    'Rest and stay hydrated',
    'Keep a note of when symptoms started and what changes them',
    'Avoid starting new medicines without clinical advice',
  ];

  for (const tip of generic) {
    if (items.length >= 3) break;
    if (!items.includes(tip)) items.push(tip);
  }

  return items.slice(0, 3);
};

const buildResult = (
  payload: AiModelPayload,
  message: string,
  departments: LeanDepartment[],
  doctors: LeanDoctor[],
  source: 'gemini' | 'rule-based',
): AiChatResult => {
  const emergencyLabel = detectEmergency(message);
  let urgency = normalizeUrgency(payload.urgency);

  if (emergencyLabel) urgency = 'EMERGENCY';

  // Resolve the model's department names against the real catalog.
  const rawDepartmentNames = asStringArray(payload.departmentNames, 3);
  const keywordMatches = matchDepartmentsByKeywords(message, departments);
  const keywordReasons = new Map(
    keywordMatches.map((match) => [
      String(match.department._id),
      match.reason,
    ]),
  );

  const recommendedDepartments: RecommendedDepartment[] = [];
  const seenDepartments = new Set<string>();

  for (const name of rawDepartmentNames) {
    const department = findDepartmentByName(name, departments);
    if (!department) continue;

    const key = String(department._id);
    if (seenDepartments.has(key)) continue;
    seenDepartments.add(key);

    recommendedDepartments.push({
      _id: department._id,
      name: department.name ?? name,
      slug: department.slug ?? '',
      departmentCode: department.departmentCode,
      description: department.description,
      icon: department.icon,
      reason:
        keywordReasons.get(key) ??
        department.description?.trim() ??
        `A ${department.name ?? name} specialist can assess this concern.`,
    });
  }

  // Safety net: if the model recommended nothing usable, use keyword matching.
  if (recommendedDepartments.length === 0) {
    for (const match of keywordMatches) {
      const key = String(match.department._id);
      if (seenDepartments.has(key)) continue;
      seenDepartments.add(key);
      recommendedDepartments.push({
        _id: match.department._id,
        name: match.department.name ?? 'General Medicine',
        slug: match.department.slug ?? '',
        departmentCode: match.department.departmentCode,
        description: match.department.description,
        icon: match.department.icon,
        reason: match.reason,
      });
    }
  }

  // Resolve model-selected doctor ids, then fall back to department matching.
  const doctorById = new Map(
    doctors.map((doctor) => [String(doctor._id), doctor]),
  );
  const rawSpecialistIds = asStringArray(payload.specialistIds, 5);

  const matchedSpecialists: MatchedSpecialist[] = [];
  const seenDoctors = new Set<string>();

  for (const id of rawSpecialistIds) {
    const doctor = doctorById.get(id);
    if (!doctor || seenDoctors.has(id)) continue;
    seenDoctors.add(id);
    matchedSpecialists.push({
      doctor,
      reason: specialistReason(doctor, doctor.departmentId ?? undefined),
    });
    if (matchedSpecialists.length >= MAX_SPECIALIST_MATCHES) break;
  }

  if (matchedSpecialists.length === 0) {
    const matchingDepartments = departments.filter((department) =>
      recommendedDepartments.some(
        (recommended) => String(recommended._id) === String(department._id),
      ),
    );

    for (const doctor of rankDoctorsForDepartments(
      doctors,
      matchingDepartments,
    ).slice(0, MAX_SPECIALIST_MATCHES)) {
      const doctorDepartmentName = doctorDepartment(doctor).toLowerCase();
      const fitsDepartment = matchingDepartments.some(
        (department) =>
          String(department._id) ===
            String(doctor.departmentId?._id ?? doctor.departmentId) ||
          (department.name ?? '').toLowerCase() === doctorDepartmentName,
      );

      if (!fitsDepartment) continue;

      const id = String(doctor._id);
      if (seenDoctors.has(id)) continue;
      seenDoctors.add(id);
      matchedSpecialists.push({
        doctor,
        reason: specialistReason(doctor, doctor.departmentId ?? undefined),
      });
    }
  }

  let reply = sanitizeReply(asString(payload.reply, 4000));

  if (!reply || reply.length < 12) {
    reply =
      'I can help you think through the next step. A licensed clinician can examine you and confirm what is going on. I cannot diagnose or prescribe medication.';
  }

  if (urgency === 'EMERGENCY' && !/emergency/i.test(reply)) {
    reply = `${EMERGENCY_REPLY_LEAD}\n\n${reply}`;
  }

  const redFlags = buildRedFlags(
    urgency,
    emergencyLabel,
    recommendedDepartments,
  );
  const selfCare = buildSelfCare(recommendedDepartments);

  return {
    reply,
    triage: {
      summary:
        asString(payload.summary, 300) ||
        `Patient reports: ${message.slice(0, 180)}`,
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      redFlags,
      selfCare,
    },
    recommendedDepartments: recommendedDepartments.slice(0, 3),
    matchedSpecialists: matchedSpecialists.slice(0, MAX_SPECIALIST_MATCHES),
    followUpQuestions: asStringArray(payload.followUpQuestions, 2),
    disclaimer: AI_DISCLAIMER,
    source,
    model: env.GEMINI_MODEL,
    generatedAt: new Date().toISOString(),
  };
};

/* -------------------------------------------------------------------------- */
/*  Public API                                                                */
/* -------------------------------------------------------------------------- */

const chat = async (input: AiChatInput): Promise<AiChatResult> => {
  const message = asString(input.message, MAX_MESSAGE_LENGTH);

  if (!message) {
    throw new AppError(400, 'Please describe your symptoms or question');
  }

  if (message.length < 3) {
    throw new AppError(
      400,
      'Please add a little more detail so the assistant can help',
    );
  }

  const history = parseHistory(input.history);
  const { departments, doctors } = await loadCatalog();

  if (departments.length === 0) {
    throw new AppError(
      503,
      'The medical directory is not available right now. Please try again shortly.',
    );
  }

  try {
    const payload = await callGemini(
      buildSystemPrompt(departments, doctors),
      history,
      message,
    );

    return buildResult(payload, message, departments, doctors, 'gemini');
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : 'Unknown AI provider error';
    console.warn(`[ai] Falling back to rule-based triage: ${reason}`);

    return buildResult(
      buildFallbackPayload(message, departments),
      message,
      departments,
      doctors,
      'rule-based',
    );
  }
};

export const AiService = {
  chat,
};
