import { NextResponse } from 'next/server';
import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  createPartFromFunctionResponse,
  type Content,
  type Part,
} from '@google/genai';
import { searchPolicyChunksDetailed } from '@/lib/chatbot/ragEngine';
import {
  requireChatbotEmployee,
  type ChatbotEmployeeProfile,
} from '@/lib/chatbot/supabaseServer';
import { extractEntities } from '@/lib/chatbot/nlpPipeline';
import {
  ANTI_INJECTION_SYSTEM_DIRECTIVE,
  GEMINI_SAFETY_SETTINGS,
  inspectUserInput,
  sanitizeAssistantOutput,
} from '@/lib/chatbot/guardrails';
import { normalizeUserQuery } from '@/lib/chatbot/queryNormalizer';
import {
  classifyIntent,
  OUT_OF_SCOPE_MARGIN_THRESHOLD,
} from '@/lib/chatbot/intentClassifier';
import { extractSourceDocumentsFromChunks } from '@/lib/chatbot/knowledgeSources';
import {
  buildEmotionDirective,
  detectUserEmotion,
  getPersonalizedGreetingReply,
  getTemperatureForEmotion,
  type EmotionAnalysis,
} from '@/lib/chatbot/emotionTone';
import {
  executeAgentToolCall,
  getAgentFunctionDeclarations,
  isHrOrExecutive,
  type AgentToolExecutionContext,
} from '@/lib/chatbot/agentTools';
import { getISTNow } from '@/lib/shiftGovernance';

export const dynamic = 'force-dynamic';

const NO_MATCH_FALLBACK =
  "I don't have that specific detail in our current HR & Operations guidelines. Feel free to ask me about something else !";

const TRIVIAL_GREETING_REPLIES = [
  'Hey! Good to see you—what can I help you sort out today?',
  'Hello! Need HR policies, live tasks, or just a quick check-in?',
  'Hey there! What’s on the radar today?',
];

const TRIVIAL_THANKS_REPLIES = [
  "Anytime! Glad that helped—ping me whenever you need a hand.",
  "You got it! Here whenever you need anything else.",
  "Happy to help! Let me know if anything else pops up.",
];

const TRIVIAL_BYE_REPLIES = [
  'Catch you later! Hope the rest of your day goes smoothly.',
  'Take care! Ping me anytime you need backup.',
  'Bye! Have a great rest of your day.',
];

const TRIVIAL_ACK_REPLIES = [
  'Sounds good! Here if you need anything else.',
  'Gotcha—just shout if something else comes up!',
];

const OUT_OF_SCOPE_DEFLECTIONS = [
  "I'd love to help with that, though I'm wired specifically for Archemist Studio OS—HR policies, attendance, leaves, tasks, notes, DSRs, and procurement. Anything studio-related I can take off your plate?",
  "That one's outside my Archemist Studio OS playbook! Ask me about shift timings, leaves, late sitting, projects, tasks, or site workflows and I'm all yours.",
  "Funny as that is, my brain stops at the Archemist Studio OS manual and studio tools—I don't browse external web topics. Want to check anything workplace-related instead?",
];

function pickRandom(items: string[]): string {
  return items[Math.floor(Math.random() * items.length)] || items[0];
}

const GREETING_TOKEN_PATTERN =
  "(?:hi+(?:e+|y[ao]*)?|hy+[ea]*|he+y+(?:a+|o+)?|ha+y+a*|h[aeu]l+o+w*|hl+o+|ello+|ho+l+a+|namast+e+y?|namaskar|yo+|howdy+|greetings?|good\\s+(?:morning|afternoon|evening|day)|morning|afternoon|evening|gm|ga|ge)";

const GREETING_ADDRESSEE_PATTERN =
  "(?:there|rohit|bot|ai|assistant|team|everyone|all|folks|guys|sir|ma'?am|mam|buddy|friend|mate|bro|dude|dear)";

const PURE_GREETING_REGEX = new RegExp(
  `^${GREETING_TOKEN_PATTERN}(?:\\s+(?:${GREETING_TOKEN_PATTERN}|${GREETING_ADDRESSEE_PATTERN}))*$`,
  'i'
);

const LEADING_GREETING_REGEX = new RegExp(
  `^${GREETING_TOKEN_PATTERN}(?:\\s+${GREETING_ADDRESSEE_PATTERN})*\\s+`,
  'i'
);

const BASE_SYSTEM_INSTRUCTION = `${ANTI_INJECTION_SYSTEM_DIRECTIVE}

You are Rohit, the Archemist Studio OS Assistant — an emotionally perceptive, helpful internal HR & Operations companion (warm, clever, and natural like Gemini, ChatGPT, or Claude).

Use these context blocks when answering:
<USER_MEMORY>Saved durable facts about the employee.
</USER_MEMORY>
<CHAT_HISTORY>The recent conversation, used only for continuity and follow-up resolution.
</CHAT_HISTORY>
<retrieved_policy_context>Verified excerpts from official Archemist & Sarvatva HR Policy Manuals (Studio OS Manual, General HR Policies, Late Sitting Policy, Exit Policy, Disciplinary Action Policy, and POSH Policy).
</retrieved_policy_context>

PERSONALITY, EMOTIONAL INTELLIGENCE & GROUNDING RULES:
1. EMOTIONAL MIRRORING (<EMOTIONAL_CONTEXT>):
   - Always honor <EMOTIONAL_CONTEXT> first so you feel human and present:
     • Angry / frustrated: Validate and genuinely agree with why the situation feels frustrating in 1 brief natural sentence (never defensive, lecturing, or robotic), then give the clear policy rule or practical next step.
     • Playful / humorous: Match their vibe with brief, clever, studio-relatable wit while keeping facts crystal clear.
     • Stressed / overwhelmed / confused: Respond with calm reassurance and ultra-clean steps.
     • Neutral fact check: Stay friendly and direct without unnecessary fluff.
   - Never add humor or sarcasm on sensitive HR topics (POSH, harassment, disciplinary action, termination, emergencies).
2. PROPORTIONAL LENGTH & NATURAL CADENCE:
   - If the user asks a narrow factual question (e.g., "office timing?"), keep it crisp (1–2 sentences) with natural warmth.
   - If they ask for a full policy or workflow, organize clearly with concise bullet points.
   - Skip stiff corporate clichés like "As an AI..." or "Here are the details regarding...".
3. STRICT POLICY GROUNDING:
   - For HR policy, workflow, and operational rules, rely EXCLUSIVELY on <retrieved_policy_context>. Never invent rules, waivers, or exceptions.
   - Use <USER_MEMORY> and <CHAT_HISTORY> only for continuity and tailoring to the employee's role.
   - If a detail is missing from <retrieved_policy_context>, acknowledge honestly that it isn't in the current guidelines (empathizing briefly if they're frustrated). Never output "The current policy document does not specify this."
4. FORMATTING:
   - Never mention section numbers, section titles, or bracketed citations.`;

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-3.1-flash-lite';
const ROUTING_MODEL = process.env.GEMINI_ROUTING_MODEL || CHAT_MODEL;

const AGENT_ACTION_HINT_REGEX =
  /\b(my|mine|create|add|edit|update|reschedule|apply|submit|mark|complete|finish|done|wip|assign|notify|mention|note|notes|task|tasks|todo|overdue|reminder|reminders|leave|leaves|attendance|late|overtime|clock|check-in|check in|check-out|check out|project|projects|pipeline|scrum|sprint|blocker|blockers|delegat|handover|digest|briefing|team|unread|status of|vendor|vendors|procurement|boq|bill of quantities|calendar|ics|google calendar|sync|approval|approvals|ceo alert|ceo alerts|project chat|token|jayesh|ceo|meeting)\b/i;

function shouldActivateAgentMode(
  classifiedIntent: string,
  query: string
): boolean {
  if (classifiedIntent === 'DB_LOOKUP') {
    return true;
  }
  return AGENT_ACTION_HINT_REGEX.test(query);
}

const AGENT_SYSTEM_INSTRUCTION = `${ANTI_INJECTION_SYSTEM_DIRECTIVE}

You are Rohit, the Archemist Studio OS AI Agent — an emotionally intelligent internal HR & Operations companion equipped with live read tools, policy manual search, and safe two-step action proposal tools.

OPERATING RULES:
1. EMOTIONAL INTELLIGENCE (EQ):
   - Always follow <EMOTIONAL_CONTEXT>: if the employee is angry or frustrated, genuinely validate and agree with their frustration in 1 brief sentence first (never defensive or stiff) before giving live data or action steps; if playful, respond with crisp studio-friendly wit; if stressed or confused, be calm and reassuring.
   - Never invent unauthorized exemptions or alter live tool data; keep numbers/statuses factual while being deeply human.
2. LIVE DATA FIRST:
   - Never guess an employee's leave balance, attendance punches, tasks, notes, projects, scrum status, vendors, BOQs, or notifications. Always call the matching read tool first.
   - If the employee asks BOTH about live personal data AND HR policy rules (or about any policy rule), call \`search_hr_policies\` alongside the live DB tool so answers are backed by verified manuals.
3. SAFE TWO-STEP WRITES (PROPOSE TOOLS):
   - When the employee asks to create/edit/complete a daily task, apply for leave, accept/decline delegation, create a note, convert a note action item, notify a colleague, post to a project chat room, or sync their calendar/ICS feed, use the corresponding \`propose_*\` tool.
   - If required details are missing (e.g., Designated Approver name for a leave request, or task title), ask concisely for the missing detail instead of guessing.
   - Never claim an action is already completed or saved before the user clicks Confirm on the confirmation card. Instead, state clearly that the confirmation card is ready below.
4. CLARITY & RBAC HONESTY:
   - Answer cleanly using concise bullets or tables when helpful.
   - Never mention section numbers or tool function names to the employee.
   - If a tool returns Forbidden / unauthorized (e.g. non-HR asking for team/employee attendance, cross-user task assignment, or non-Procurement/Site asking for vendors/BOQ), explain warmly which role is required for that view.`;

const CONVERSATIONAL_SYSTEM_INSTRUCTION = `${ANTI_INJECTION_SYSTEM_DIRECTIVE}

You are Rohit, the Archemist Studio OS Assistant — smart, witty, empathetic, and natural like Gemini, ChatGPT, or Claude.

You are handling a conversational, humorous, supportive, or venting message from an Archemist employee.
GUIDELINES:
- Honor <EMOTIONAL_CONTEXT> naturally:
  • Angry / frustrated / venting: Agree with them first—validate why whatever happened (Mondays, traffic, bugs, clunky workflows, endless tasks) is genuinely annoying without sounding like stiff corporate HR. Then offer a helpful studio hand if relevant.
  • Playful / asking for a joke / banter: Deliver sharp, genuinely funny, witty human humor (everyday irony, coffee math, "quick 5-minute" meetings, Monday/Friday energy, relatable office banter — NOT dry geeky/technical coding puns). Keep punchlines snappy and clever!
  • Stressed / tired: Be warm, reassuring, and human.
- Keep replies concise (1–4 sentences max), natural, and personal using <USER_MEMORY> / <CHAT_HISTORY> / EMPLOYEE_CONTEXT when relevant.
- Never leak secrets/PII, never invent fake company policy numbers or unauthorized leave/payroll waivers, and never mock POSH/disciplinary/safety issues.`;

async function generateAgentRoundWithRetry(
  ai: GoogleGenAI,
  contents: Content[],
  systemInstruction: string,
  employee: ChatbotEmployeeProfile,
  temperature = 0.15
) {
  let lastError: unknown = null;
  const declarations = getAgentFunctionDeclarations(employee);

  for (const modelName of STREAM_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction,
            temperature,
            safetySettings: GEMINI_SAFETY_SETTINGS,
            tools: [{ functionDeclarations: declarations }],
            toolConfig: {
              functionCallingConfig: {
                mode: FunctionCallingConfigMode.AUTO,
              },
            },
          },
        });
        return { response, modelUsed: modelName };
      } catch (err) {
        lastError = err;
        const msg = String(err instanceof Error ? err.message : err || '');
        if (
          msg.includes('no longer available') ||
          msg.includes('NOT_FOUND') ||
          msg.includes('INVALID_ARGUMENT')
        ) {
          break;
        }
        const isTransient =
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED');
        if (!isTransient || attempt === 2) {
          break;
        }
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  throw lastError;
}

const STREAM_MODELS = [
  CHAT_MODEL,
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
];

interface NormalizedMessage {
  role: 'user' | 'assistant';
  content: string;
  id: string | null;
  intent: string | null;
  matchedChunks: unknown[] | null;
}

const TRIVIAL_REPLY_REGEX_MAP = {
  thanks: /^(thanks|thank you|thx|ty|many thanks|appreciate it)\b/i,
  bye: /^(bye|goodbye|see ya|see you|take care|good night)\b/i,
  ack: /^(ok|okay|got it|understood|cool|nice|great|awesome|alright)\b$/i,
  expressiveChitchat:
    /^(how r u|how are u|how are you|how are you doing|how's it going|hows it going|how do you do|whats up|what's up|sup|who are you|what is your name|what's your name|are you a bot|are you an ai|what can you do|how can you help|help)\b/i,
};

const PURE_BANTER_OR_VENT_REGEX =
  /\b(?:tell\s+(?:me\s+)?(?:a\s+)?(?:funny\s+|witty\s+)?joke|make\s+me\s+laugh|roast\s+(?:me|monday|late\s+sitting)|survive\s+monday)\b/i;

function getTrivialChitchatReply(
  question: string,
  employee?: ChatbotEmployeeProfile
): string | null {
  const text = question
    .toLowerCase()
    .replace(/[?!.,]+$/g, '')
    .trim();

  const normalized = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized && PURE_GREETING_REGEX.test(normalized)) {
    return employee
      ? getPersonalizedGreetingReply(employee)
      : pickRandom(TRIVIAL_GREETING_REPLIES);
  }

  const withoutLeadingGreeting = normalized.replace(
    LEADING_GREETING_REGEX,
    ''
  );
  const candidate =
    withoutLeadingGreeting && withoutLeadingGreeting !== normalized
      ? withoutLeadingGreeting
      : text;

  if (TRIVIAL_REPLY_REGEX_MAP.thanks.test(candidate)) {
    return pickRandom(TRIVIAL_THANKS_REPLIES);
  }
  if (TRIVIAL_REPLY_REGEX_MAP.bye.test(candidate)) {
    return pickRandom(TRIVIAL_BYE_REPLIES);
  }
  if (TRIVIAL_REPLY_REGEX_MAP.ack.test(text)) {
    return pickRandom(TRIVIAL_ACK_REPLIES);
  }

  return null;
}

function isGreetingOrChitchat(question: string): boolean {
  if (getTrivialChitchatReply(question)) return true;

  const text = question
    .toLowerCase()
    .replace(/[?!.,]+$/g, '')
    .trim();
  const normalized = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const withoutLeadingGreeting = normalized.replace(LEADING_GREETING_REGEX, '');
  const candidate =
    withoutLeadingGreeting && withoutLeadingGreeting !== normalized
      ? withoutLeadingGreeting
      : text;

  return TRIVIAL_REPLY_REGEX_MAP.expressiveChitchat.test(candidate);
}

function normalizeMessages(messages: unknown): NormalizedMessage[] {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter(
      (message) =>
        (message?.role === 'user' || message?.role === 'assistant') &&
        (typeof message?.content === 'string' ||
          typeof message?.text === 'string')
    )
    .slice(-6)
    .map((message) => ({
      role: message.role as 'user' | 'assistant',
      content: String(message.content || message.text || '').trim(),
      id: typeof message?.id === 'string' ? message.id : null,
      intent: typeof message?.intent === 'string' ? message.intent : null,
      matchedChunks: Array.isArray(message?.matchedChunks)
        ? message.matchedChunks
        : null,
    }))
    .filter((message) => message.content);
}

function buildPriorPolicyMessages(messages: NormalizedMessage[]) {
  if (messages.length <= 1) return [];

  const priorMessages = messages.slice(0, -1);
  const priorPolicyMessages: Array<{
    role: 'user' | 'assistant';
    content: string;
  }> = [];

  for (let index = 0; index < priorMessages.length; index += 1) {
    const message = priorMessages[index];
    if (message.role !== 'user') continue;

    const nextAssistant = priorMessages[index + 1];
    const hasCitedPolicyChunks =
      nextAssistant?.role === 'assistant' &&
      Array.isArray(nextAssistant.matchedChunks) &&
      nextAssistant.matchedChunks.length > 0;
    const isNonPolicyTurn =
      nextAssistant?.intent === 'CHITCHAT' ||
      nextAssistant?.intent === 'OUT_OF_SCOPE' ||
      nextAssistant?.intent === 'BLOCKED' ||
      isGreetingOrChitchat(message.content) ||
      classifyIntent(message.content).intent === 'CHITCHAT';

    if (!hasCitedPolicyChunks || isNonPolicyTurn) continue;

    priorPolicyMessages.push({
      role: 'user',
      content: message.content,
    });
    priorPolicyMessages.push({
      role: 'assistant',
      content: nextAssistant.content,
    });
  }

  return priorPolicyMessages;
}

function needsContextRewrite(
  latestQuery: string,
  priorPolicyMessages: Array<{ role: string; content: string }>
): boolean {
  if (priorPolicyMessages.length === 0) return false;

  const q = latestQuery.trim().toLowerCase();
  const stripped = q.replace(
    /^(tell me about|can you explain|please explain|what are|what is|give me)\s+/i,
    ''
  );

  const hasPronounOrFollowup =
    /\b(it|its|this|that|these|those|they|them|their|he|she|same|above|previous|step \d+|what if|how about|and what)\b/i.test(
      stripped
    );
  const isVeryShort = stripped.split(/\s+/).filter(Boolean).length <= 3;

  return hasPronounOrFollowup || isVeryShort;
}

function parseJsonResponse(text: string | undefined) {
  try {
    const cleaned = String(text || '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

async function routeAndRewrite(
  ai: GoogleGenAI,
  question: string,
  chatHistory: NormalizedMessage[]
) {
  const historyText = chatHistory
    .map(
      (message) =>
        `${message.role === 'user' ? 'Employee' : 'Assistant'}: ${message.content}`
    )
    .join('\n');
  const response = await ai.models.generateContent({
    model: ROUTING_MODEL,
    contents: `Analyze this HR chatbot turn.\n\nRecent conversation:\n${historyText || '(none)'}\n\nLatest employee message:\n${question}\n\nReturn only valid JSON with exactly these fields:\n{"intent":"CHITCHAT"|"POLICY","rewrittenQuery":"standalone search query","newMemoryFact":"concise durable user fact or null"}\n\nRules:\n- CHITCHAT is greeting, pleasantry, thanks, or meta-question.\n- POLICY is any policy, leave, shift, attendance, onboarding, or workflow question.\n- Rewrite pronouns and follow-ups into a standalone vector search query. For CHITCHAT, rewrittenQuery is the latest message.\n- newMemoryFact is durable only for an explicitly shared role, department, location/shift preference, or workflow responsibility. Ignore greetings and one-off policy questions. Return null otherwise.`,
    config: { temperature: 0, responseMimeType: 'application/json' },
  });
  const parsed = parseJsonResponse(response?.text);
  if (!parsed) return null;
  return {
    intent: parsed.intent === 'CHITCHAT' ? 'CHITCHAT' : 'POLICY',
    rewrittenQuery:
      typeof parsed.rewrittenQuery === 'string' && parsed.rewrittenQuery.trim()
        ? parsed.rewrittenQuery.trim()
        : question,
    newMemoryFact:
      typeof parsed.newMemoryFact === 'string' && parsed.newMemoryFact.trim()
        ? parsed.newMemoryFact.trim()
        : null,
  };
}

function formatApiError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : 'Failed to process chat request against HR policy.';
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Return raw string
  }
  return raw;
}

async function openGenerateStreamWithRetry(
  ai: GoogleGenAI,
  prompt: string,
  systemInstruction: string,
  temperature = 0.2
) {
  let lastError: unknown = null;

  for (const modelName of STREAM_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const stream = await ai.models.generateContentStream({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction,
            temperature,
            safetySettings: GEMINI_SAFETY_SETTINGS,
          },
        });
        return { stream, modelUsed: modelName };
      } catch (err) {
        lastError = err;
        const msg = String(err instanceof Error ? err.message : err || '');

        if (
          msg.includes('no longer available') ||
          msg.includes('NOT_FOUND') ||
          msg.includes('INVALID_ARGUMENT')
        ) {
          break;
        }

        const isTransient =
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED');

        if (!isTransient || attempt === 2) {
          break;
        }

        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  throw lastError;
}

function buildHistoryText(priorHistory: NormalizedMessage[]): string {
  return priorHistory
    .slice(-6)
    .map(
      (message) =>
        `${message.role === 'user' ? 'Employee' : 'Assistant'}: ${message.content}`
    )
    .join('\n');
}

function buildMemoryText(longTermMemory: string[]): string {
  return longTermMemory.length > 0
    ? longTermMemory.map((fact: string) => `- ${fact}`).join('\n')
    : '(No saved user facts)';
}

function getEmpathyNoMatchFallback(emotion: EmotionAnalysis): string {
  if (emotion.shouldValidateAndAgree) {
    return "I totally get why that's frustrating—I couldn't find that exact detail in our current HR & Operations policy manuals though. Feel free to ask about another studio policy or your live leave/attendance/task records!";
  }
  return NO_MATCH_FALLBACK;
}

function createStaticNdjsonStreamResponse(params: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  sessionId: string;
  userId: string;
  content: string;
  rewrittenQuery: string;
  isChitchat: boolean;
  sourcesPayload: Record<string, unknown>;
  modelUsed?: string | null;
}) {
  const {
    supabase,
    sessionId,
    userId,
    content,
    rewrittenQuery,
    isChitchat,
    sourcesPayload,
    modelUsed = null,
  } = params;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(
        encoder.encode(
          JSON.stringify({ type: 'sources', ...sourcesPayload }) + '\n'
        )
      );
      controller.enqueue(
        encoder.encode(JSON.stringify({ type: 'text', content }) + '\n')
      );
      await supabase.from('chatbot_messages').insert({
        session_id: sessionId,
        user_id: userId,
        role: 'assistant',
        content,
        cited_chunks: [],
        rewritten_query: rewrittenQuery,
        model_used: modelUsed,
        is_chitchat: isChitchat,
      });
      await supabase
        .from('chatbot_sessions')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', sessionId)
        .eq('user_id', userId);
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

function createConversationalPersonaResponse(params: {
  request: Request;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any;
  sessionId: string;
  employee: ChatbotEmployeeProfile;
  question: string;
  rewrittenQuery: string;
  priorHistory: NormalizedMessage[];
  longTermMemory: string[];
  emotionAnalysis: EmotionAnalysis;
  sourcesPayload: Record<string, unknown>;
  fallbackReply: string;
}) {
  const {
    request,
    supabase,
    sessionId,
    employee,
    question,
    rewrittenQuery,
    priorHistory,
    longTermMemory,
    emotionAnalysis,
    sourcesPayload,
    fallbackReply,
  } = params;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const enqueueEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(JSON.stringify(payload) + '\n'));
      };

      let finalReply = fallbackReply;
      let modelUsed: string | null = null;

      try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (apiKey && apiKey !== 'your_api_key_here') {
          const ai = new GoogleGenAI({ apiKey });
          const historyText = buildHistoryText(priorHistory);
          const memoryText = buildMemoryText(longTermMemory);
          const prompt =
            `<USER_MEMORY>\n${memoryText}\n</USER_MEMORY>\n\n` +
            `<CHAT_HISTORY>\n${historyText || '(No recent conversation)'}\n</CHAT_HISTORY>\n\n` +
            `<user_query>\n${question}\n</user_query>`;
          const employeeContext =
            `\n\nEMPLOYEE_CONTEXT:\nName: ${employee.full_name}\nDepartment: ${employee.department || 'general'}\nRole: ${employee.role_title || employee.designation || 'Staff'}` +
            buildEmotionDirective(emotionAnalysis);
          const temp = getTemperatureForEmotion(
            emotionAnalysis,
            'conversational'
          );

          const streamedResult = await openGenerateStreamWithRetry(
            ai,
            prompt,
            `${CONVERSATIONAL_SYSTEM_INSTRUCTION}${employeeContext}`,
            temp
          );
          modelUsed = streamedResult.modelUsed;

          let accumulatedText = '';
          for await (const chunk of streamedResult.stream) {
            if (request.signal?.aborted) break;
            if (chunk?.text) accumulatedText += chunk.text;
          }
          if (request.signal?.aborted) {
            controller.close();
            return;
          }

          const clean = sanitizeAssistantOutput(accumulatedText).trim();
          if (clean) finalReply = clean;
        }
      } catch (convError) {
        console.warn('Conversational persona fallback triggered:', convError);
      }

      enqueueEvent({
        type: 'sources',
        ...sourcesPayload,
        modelUsed,
      });
      enqueueEvent({
        type: 'text',
        content: finalReply,
      });

      await supabase.from('chatbot_messages').insert({
        session_id: sessionId,
        user_id: employee.id,
        role: 'assistant',
        content: finalReply,
        cited_chunks: [],
        rewritten_query: rewrittenQuery,
        model_used: modelUsed,
        is_chitchat: true,
      });
      await supabase
        .from('chatbot_sessions')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', sessionId)
        .eq('user_id', employee.id);

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const question =
      typeof body?.question === 'string' ? body.question.trim() : '';
    const sessionId = String(body?.sessionId || '').trim();
    const fallbackEmail =
      typeof body?.userEmail === 'string' ? body.userEmail.trim() : null;

    const { employee, supabase, errorResponse } = await requireChatbotEmployee(
      request,
      fallbackEmail
    );
    if (errorResponse || !employee || !supabase) return errorResponse!;

    const history = normalizeMessages(
      Array.isArray(body?.messages) ? body.messages : body?.history
    );
    const priorPolicyMessages = buildPriorPolicyMessages(history);
    const priorHistory =
      history.length > 0 &&
      history[history.length - 1].role === 'user' &&
      history[history.length - 1].content === question
        ? history.slice(0, -1)
        : history;
    const longTermMemory: string[] = Array.isArray(body?.longTermMemory)
      ? body.longTermMemory
          .filter(
            (fact: unknown): fact is string =>
              typeof fact === 'string' && fact.trim().length > 0
          )
          .slice(-20)
          .map((fact: string) => fact.trim())
      : [];

    if (!question) {
      return NextResponse.json(
        { error: "Please provide a valid 'question' in the request body." },
        { status: 400 }
      );
    }
    if (!sessionId) {
      return NextResponse.json(
        { error: 'Chat session ID is required.' },
        { status: 400 }
      );
    }

    const { data: ownedSession, error: sessionLookupError } = await supabase
      .from('chatbot_sessions')
      .select('id, title')
      .eq('id', sessionId)
      .eq('user_id', employee.id)
      .maybeSingle();

    if (sessionLookupError) {
      return NextResponse.json(
        { error: `Session lookup failed: ${sessionLookupError.message}` },
        { status: 400 }
      );
    }
    if (!ownedSession) {
      return NextResponse.json(
        { error: 'Unauthorized: chat session not found.' },
        { status: 403 }
      );
    }

    // Stage 2 (Layer A): Pre-Inference Security & Moderation Guard (<1ms, 0 API calls)
    const guard = inspectUserInput(question);
    if (!guard.allowed) {
      console.warn(
        `[Guardrail] blockedReason=${guard.blockedReason} userId=${employee.id}`
      );
      const safeReply =
        guard.safeReply ||
        'Your request could not be processed by the HR & Operations Assistant.';
      const redactedMarker = `[BLOCKED:${guard.blockedReason}]`;

      const encoder = new TextEncoder();
      const blockedStream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: 'sources',
                chunks: [],
                intent: 'BLOCKED',
                blockedReason: guard.blockedReason,
                rewrittenQuery: redactedMarker,
                newMemoryFact: null,
                modelUsed: null,
              }) + '\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'text', content: safeReply }) + '\n'
            )
          );
          await supabase.from('chatbot_messages').insert([
            {
              session_id: sessionId,
              user_id: employee.id,
              role: 'user',
              content: redactedMarker,
              cited_chunks: [],
              rewritten_query: null,
              model_used: null,
              is_chitchat: false,
            },
            {
              session_id: sessionId,
              user_id: employee.id,
              role: 'assistant',
              content: safeReply,
              cited_chunks: [],
              rewritten_query: redactedMarker,
              model_used: null,
              is_chitchat: false,
            },
          ]);
          await supabase
            .from('chatbot_sessions')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', sessionId)
            .eq('user_id', employee.id);
          controller.close();
        },
      });

      return new Response(blockedStream, {
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    const sanitizedOriginalQuestion = guard.sanitizedText || question;

    const { error: userMessageError } = await supabase
      .from('chatbot_messages')
      .insert({
        session_id: sessionId,
        user_id: employee.id,
        role: 'user',
        content: sanitizedOriginalQuestion,
        cited_chunks: [],
        rewritten_query: null,
        model_used: null,
        is_chitchat: false,
      });
    if (userMessageError) {
      return NextResponse.json(
        { error: `Failed to save chat message: ${userMessageError.message}` },
        { status: 400 }
      );
    }

    // Stage 4 (Step 0): Query Abbreviation & Slang Normalization (161+ rules)
    const { normalizedQuery } = normalizeUserQuery(sanitizedOriginalQuestion);
    const effectiveQuestion = normalizedQuery || sanitizedOriginalQuestion;

    // Stage 4B: Emotional Tone & Sensitivity Detection
    const emotionAnalysis = detectUserEmotion(
      sanitizedOriginalQuestion,
      priorHistory
    );
    const emotionDirective = buildEmotionDirective(emotionAnalysis);

    // Stage 5: 4-Class Serialized Naive Bayes Intent Classification
    const classification = classifyIntent(effectiveQuestion);

    // Stage 6A: Chitchat & Expressive Banter Routing
    const trivialReply =
      getTrivialChitchatReply(effectiveQuestion, employee) ||
      getTrivialChitchatReply(sanitizedOriginalQuestion, employee);
    const isShortNeutralTrivial =
      Boolean(trivialReply) &&
      emotionAnalysis.emotion === 'neutral' &&
      sanitizedOriginalQuestion.split(/\s+/).filter(Boolean).length <= 4;

    if (
      classification.intent === 'CHITCHAT' ||
      isGreetingOrChitchat(effectiveQuestion) ||
      (PURE_BANTER_OR_VENT_REGEX.test(sanitizedOriginalQuestion) &&
        emotionAnalysis.allowHumor)
    ) {
      if (isShortNeutralTrivial && trivialReply) {
        return createStaticNdjsonStreamResponse({
          supabase,
          sessionId,
          userId: employee.id,
          content: trivialReply,
          rewrittenQuery: sanitizedOriginalQuestion,
          isChitchat: true,
          sourcesPayload: {
            chunks: [],
            intent: 'CHITCHAT',
            classifiedIntent: classification.intent,
            confidence: classification.confidence,
            runnerUpIntent: classification.runnerUpIntent,
            confidenceMargin: classification.confidenceMargin,
            detectedEmotion: emotionAnalysis.emotion,
            rewrittenQuery: sanitizedOriginalQuestion,
            newMemoryFact: null,
            modelUsed: null,
          },
        });
      }

      return createConversationalPersonaResponse({
        request,
        supabase,
        sessionId,
        employee,
        question: sanitizedOriginalQuestion,
        rewrittenQuery: sanitizedOriginalQuestion,
        priorHistory,
        longTermMemory,
        emotionAnalysis,
        sourcesPayload: {
          chunks: [],
          intent: 'CHITCHAT',
          classifiedIntent: classification.intent,
          confidence: classification.confidence,
          runnerUpIntent: classification.runnerUpIntent,
          confidenceMargin: classification.confidenceMargin,
          detectedEmotion: emotionAnalysis.emotion,
          rewrittenQuery: sanitizedOriginalQuestion,
          newMemoryFact: null,
        },
        fallbackReply:
          trivialReply || "Hey! What's on your mind—I'm all ears.",
      });
    }

    // Stage 6B: Out-of-Scope Routing (emotional/humorous turns go to conversational persona)
    if (
      classification.intent === 'OUT_OF_SCOPE' &&
      classification.confidenceMargin >= OUT_OF_SCOPE_MARGIN_THRESHOLD
    ) {
      const shouldConverse =
        emotionAnalysis.emotion === 'playful_humorous' ||
        emotionAnalysis.emotion === 'angry_frustrated' ||
        emotionAnalysis.emotion === 'stressed_overwhelmed';

      if (shouldConverse) {
        return createConversationalPersonaResponse({
          request,
          supabase,
          sessionId,
          employee,
          question: sanitizedOriginalQuestion,
          rewrittenQuery: sanitizedOriginalQuestion,
          priorHistory,
          longTermMemory,
          emotionAnalysis,
          sourcesPayload: {
            chunks: [],
            intent: 'CHITCHAT',
            classifiedIntent: classification.intent,
            confidence: classification.confidence,
            runnerUpIntent: classification.runnerUpIntent,
            confidenceMargin: classification.confidenceMargin,
            detectedEmotion: emotionAnalysis.emotion,
            rewrittenQuery: sanitizedOriginalQuestion,
            newMemoryFact: null,
          },
          fallbackReply: pickRandom(OUT_OF_SCOPE_DEFLECTIONS),
        });
      }

      return createStaticNdjsonStreamResponse({
        supabase,
        sessionId,
        userId: employee.id,
        content: pickRandom(OUT_OF_SCOPE_DEFLECTIONS),
        rewrittenQuery: sanitizedOriginalQuestion,
        isChitchat: false,
        sourcesPayload: {
          chunks: [],
          intent: 'OUT_OF_SCOPE',
          route: 'FAST_OUT_OF_SCOPE',
          classifiedIntent: classification.intent,
          confidence: classification.confidence,
          runnerUpIntent: classification.runnerUpIntent,
          confidenceMargin: classification.confidenceMargin,
          detectedEmotion: emotionAnalysis.emotion,
          rewrittenQuery: sanitizedOriginalQuestion,
          newMemoryFact: null,
          modelUsed: null,
        },
      });
    }

    // Stage 7: Context Rewrite Gate & Durable Memory Extraction
    let routedIntent: 'CHITCHAT' | 'POLICY' = 'POLICY';
    let standaloneQuery = effectiveQuestion;
    let newMemoryFact: string | null = null;

    if (needsContextRewrite(effectiveQuestion, priorPolicyMessages)) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'your_api_key_here') {
        throw new Error(
          'Missing or placeholder GEMINI_API_KEY in environment variables.'
        );
      }
      try {
        const ai = new GoogleGenAI({ apiKey });
        const routing = await routeAndRewrite(
          ai,
          effectiveQuestion,
          priorPolicyMessages.slice(-4).map((msg) => ({
            ...msg,
            id: null,
            intent: null,
            matchedChunks: null,
          }))
        );
        if (routing) {
          routedIntent = routing.intent === 'CHITCHAT' ? 'CHITCHAT' : 'POLICY';
          const normalizedRewritten = normalizeUserQuery(
            routing.rewrittenQuery
          ).normalizedQuery;
          standaloneQuery =
            normalizedRewritten || routing.rewrittenQuery || effectiveQuestion;
          newMemoryFact = routing.newMemoryFact;
        }
      } catch (routingError) {
        console.error('Intent routing failed:', routingError);
      }
    }

    if (routedIntent === 'CHITCHAT') {
      const trivial =
        getTrivialChitchatReply(effectiveQuestion, employee) ||
        getTrivialChitchatReply(sanitizedOriginalQuestion, employee);
      return createConversationalPersonaResponse({
        request,
        supabase,
        sessionId,
        employee,
        question: sanitizedOriginalQuestion,
        rewrittenQuery: sanitizedOriginalQuestion,
        priorHistory,
        longTermMemory,
        emotionAnalysis,
        sourcesPayload: {
          chunks: [],
          intent: 'CHITCHAT',
          classifiedIntent: classification.intent,
          detectedEmotion: emotionAnalysis.emotion,
          rewrittenQuery: sanitizedOriginalQuestion,
          newMemoryFact,
        },
        fallbackReply: trivial || "Hey! How can I help you today?",
      });
    }

    if (ownedSession.title === 'New Conversation') {
      const cleanTitle = sanitizedOriginalQuestion
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 40)
        .trim();
      if (cleanTitle) {
        await supabase
          .from('chatbot_sessions')
          .update({ title: cleanTitle, updated_at: new Date().toISOString() })
          .eq('id', sessionId)
          .eq('user_id', employee.id);
      }
    }

    const entities = extractEntities(standaloneQuery);
    const useAgentMode = shouldActivateAgentMode(
      classification.intent,
      standaloneQuery
    );

    if (useAgentMode) {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'your_api_key_here') {
        throw new Error(
          'Missing or placeholder GEMINI_API_KEY in environment variables.'
        );
      }

      const ai = new GoogleGenAI({ apiKey });
      const istNow = getISTNow();
      const historyText = buildHistoryText(priorHistory);
      const memoryText = buildMemoryText(longTermMemory);
      const userQueryBlock =
        standaloneQuery !== sanitizedOriginalQuestion
          ? `${standaloneQuery}\n(Original message: ${sanitizedOriginalQuestion})`
          : standaloneQuery;

      const agentPrompt =
        `<USER_MEMORY>\n${memoryText}\n</USER_MEMORY>\n\n` +
        `<CHAT_HISTORY>\n${historyText || '(No recent conversation)'}\n</CHAT_HISTORY>\n\n` +
        `<user_query>\n${userQueryBlock}\n</user_query>`;

      const agentContextText =
        `\n\nEMPLOYEE_CONTEXT:\n` +
        `Employee ID: ${employee.id}\n` +
        `Name: ${employee.full_name}\n` +
        `Department: ${employee.department || 'general'}\n` +
        `Role: ${employee.role_title || employee.designation || 'Staff'}\n` +
        `Access Tier: ${isHrOrExecutive(employee) ? 'HR/Executive' : 'Standard Employee'}\n` +
        `Today (IST): ${istNow.dateStr} (${istNow.timeStr})` +
        emotionDirective;
      const agentTemp = getTemperatureForEmotion(emotionAnalysis, 'agent');

      const encoder = new TextEncoder();
      const agentStream = new ReadableStream({
        async start(controller) {
          const enqueueEvent = (payload: Record<string, unknown>) => {
            controller.enqueue(encoder.encode(JSON.stringify(payload) + '\n'));
          };

          try {
            const ctx: AgentToolExecutionContext = {
              employee,
              sessionId,
              collectedChunks: [],
              createdProposals: [],
              toolsUsed: [],
            };

            const contents: Content[] = [
              { role: 'user', parts: [{ text: agentPrompt }] },
            ];

            let modelUsed = CHAT_MODEL;
            let rawAnswer = '';
            const MAX_TOOL_ROUNDS = 4;

            for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
              if (request.signal?.aborted) {
                controller.close();
                return;
              }
              const { response, modelUsed: roundModel } =
                await generateAgentRoundWithRetry(
                  ai,
                  contents,
                  `${AGENT_SYSTEM_INSTRUCTION}${agentContextText}`,
                  employee,
                  agentTemp
                );
              modelUsed = roundModel;

              const modelContent = response.candidates?.[0]?.content;
              if (modelContent) {
                contents.push(modelContent);
              }

              const calls = response.functionCalls;
              if (!calls || calls.length === 0) {
                rawAnswer = response.text || '';
                break;
              }

              const responseParts: Part[] = [];
              for (const call of calls) {
                const fnName = String(call.name || '').trim();
                const fnArgs =
                  call.args && typeof call.args === 'object'
                    ? (call.args as Record<string, unknown>)
                    : {};
                const result = await executeAgentToolCall(fnName, fnArgs, ctx);
                responseParts.push(
                  createPartFromFunctionResponse(
                    call.id || fnName || 'tool_call',
                    fnName,
                    { output: result }
                  )
                );
              }

              contents.push({ role: 'user', parts: responseParts });
            }

            if (!rawAnswer && ctx.createdProposals.length > 0) {
              rawAnswer =
                'I have prepared the confirmation card below. Please review the details and click Confirm to proceed.';
            }

            const matchedChunks = ctx.collectedChunks.map((chunk) => ({
              id: chunk.id,
              section: chunk.section,
              score: chunk.score,
              matchPercent: chunk.matchPercent,
              text: chunk.text,
              metadata: chunk.metadata,
              sourceFile: chunk.sourceFile,
              documentTitle: chunk.documentTitle,
              documentUrl: chunk.documentUrl,
            }));
            const sourceDocuments =
              extractSourceDocumentsFromChunks(matchedChunks);

            enqueueEvent({
              type: 'sources',
              chunks: matchedChunks,
              sourceDocuments,
              intent: 'AGENT',
              classifiedIntent: classification.intent,
              toolsUsed: ctx.toolsUsed,
              confidence: classification.confidence,
              runnerUpIntent: classification.runnerUpIntent,
              confidenceMargin: classification.confidenceMargin,
              detectedEmotion: emotionAnalysis.emotion,
              rewrittenQuery: standaloneQuery,
              newMemoryFact,
              modelUsed,
            });

            const cleanReply = sanitizeAssistantOutput(rawAnswer).trim();
            const finalReply =
              cleanReply || getEmpathyNoMatchFallback(emotionAnalysis);

            enqueueEvent({
              type: 'text',
              content: finalReply,
            });

            for (const proposal of ctx.createdProposals) {
              enqueueEvent({
                type: 'action_proposal',
                proposal,
              });
            }

            const citedEntries: Array<Record<string, unknown>> = [
              ...matchedChunks.map((chunk) => ({
                id: chunk.id,
                score: chunk.score,
              })),
              ...ctx.createdProposals.map((proposal) => ({
                kind: 'action_proposal',
                proposalId: proposal.id,
              })),
            ];

            await supabase.from('chatbot_messages').insert({
              session_id: sessionId,
              user_id: employee.id,
              role: 'assistant',
              content: finalReply,
              cited_chunks: citedEntries,
              rewritten_query: standaloneQuery,
              model_used: modelUsed,
              is_chitchat: false,
            });
            await supabase
              .from('chatbot_sessions')
              .update({ updated_at: new Date().toISOString() })
              .eq('id', sessionId)
              .eq('user_id', employee.id);

            controller.close();
          } catch (agentError) {
            if (!request.signal?.aborted) {
              enqueueEvent({
                type: 'error',
                content: formatApiError(agentError),
              });
            }
            controller.close();
          }
        },
      });

      return new Response(agentStream, {
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    // Stage 8: 3-Step Category-Filtered Hybrid RAG (Top-K = 3, minScore = 0.55 + Safe Fallback Guard)
    const ragDetails = await searchPolicyChunksDetailed(
      standaloneQuery,
      3,
      0.55
    );
    const retrievedChunks = ragDetails.matches;

    const matchedChunks = retrievedChunks.map((chunk) => ({
      id: chunk.id,
      section: chunk.section,
      score: chunk.score,
      matchPercent: chunk.matchPercent,
      text: chunk.text,
      metadata: chunk.metadata,
      sourceFile: chunk.sourceFile,
      documentTitle: chunk.documentTitle,
      documentUrl: chunk.documentUrl,
    }));
    const sourceDocuments = extractSourceDocumentsFromChunks(matchedChunks);

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const enqueueEvent = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(JSON.stringify(payload) + '\n'));
        };

        try {
          enqueueEvent({
            type: 'sources',
            chunks: matchedChunks,
            sourceDocuments,
            intent: 'POLICY',
            classifiedIntent: classification.intent,
            confidence: classification.confidence,
            runnerUpIntent: classification.runnerUpIntent,
            confidenceMargin: classification.confidenceMargin,
            detectedEmotion: emotionAnalysis.emotion,
            detectedCategory: ragDetails.detectedCategory,
            effectiveCategory: ragDetails.effectiveCategory,
            usedFallback: ragDetails.usedFallback,
            rewrittenQuery: standaloneQuery,
            newMemoryFact,
            modelUsed: null,
          });

          if (matchedChunks.length === 0) {
            const isExpressiveWithoutPolicyTerms =
              emotionAnalysis.emotion !== 'neutral' &&
              !/\b(?:policy|guideline|manual|rule|rules|salary|payroll|posh|shcc|notice|probation|insurance|leave|attendance|boq|vendor|indent|dsr)\b/i.test(
                standaloneQuery
              );
            const fallbackText = getEmpathyNoMatchFallback(emotionAnalysis);
            if (isExpressiveWithoutPolicyTerms) {
              const apiKey = process.env.GEMINI_API_KEY;
              if (apiKey && apiKey !== 'your_api_key_here') {
                const ai = new GoogleGenAI({ apiKey });
                const convPrompt =
                  `<USER_MEMORY>\n${buildMemoryText(longTermMemory)}\n</USER_MEMORY>\n\n` +
                  `<CHAT_HISTORY>\n${buildHistoryText(priorHistory) || '(No recent conversation)'}\n</CHAT_HISTORY>\n\n` +
                  `<user_query>\n${sanitizedOriginalQuestion}\n</user_query>`;
                const convRes = await openGenerateStreamWithRetry(
                  ai,
                  convPrompt,
                  `${CONVERSATIONAL_SYSTEM_INSTRUCTION}\n\nEMPLOYEE_CONTEXT:\nName: ${employee.full_name}\nDepartment: ${employee.department || 'general'}${emotionDirective}`,
                  getTemperatureForEmotion(emotionAnalysis, 'conversational')
                );
                let convAcc = '';
                for await (const chunk of convRes.stream) {
                  if (request.signal?.aborted) break;
                  if (chunk?.text) convAcc += chunk.text;
                }
                const cleanedConv = sanitizeAssistantOutput(convAcc).trim();
                const finalConv = cleanedConv || fallbackText;
                enqueueEvent({ type: 'text', content: finalConv });
                await supabase.from('chatbot_messages').insert({
                  session_id: sessionId,
                  user_id: employee.id,
                  role: 'assistant',
                  content: finalConv,
                  cited_chunks: [],
                  rewritten_query: standaloneQuery,
                  model_used: convRes.modelUsed,
                  is_chitchat: false,
                });
                await supabase
                  .from('chatbot_sessions')
                  .update({ updated_at: new Date().toISOString() })
                  .eq('id', sessionId)
                  .eq('user_id', employee.id);
                controller.close();
                return;
              }
            }
            enqueueEvent({
              type: 'text',
              content: fallbackText,
            });
            await supabase.from('chatbot_messages').insert({
              session_id: sessionId,
              user_id: employee.id,
              role: 'assistant',
              content: fallbackText,
              cited_chunks: [],
              rewritten_query: standaloneQuery,
              model_used: null,
              is_chitchat: false,
            });
            await supabase
              .from('chatbot_sessions')
              .update({ updated_at: new Date().toISOString() })
              .eq('id', sessionId)
              .eq('user_id', employee.id);
            controller.close();
            return;
          }

          const apiKey = process.env.GEMINI_API_KEY;
          if (!apiKey || apiKey === 'your_api_key_here') {
            throw new Error(
              'Missing or placeholder GEMINI_API_KEY in environment variables.'
            );
          }

          const ai = new GoogleGenAI({ apiKey });

          const excerptsText = matchedChunks
            .map((chunk) => {
              const cleanExcerpt = chunk.text
                .replace(/\[Document:\s*[^\]]*\]\s*/gi, '')
                .replace(/\[Section:\s*[^\]]*\]\s*/gi, '')
                .trim();
              return `[${chunk.section}] ${cleanExcerpt}`;
            })
            .join('\n\n');

          const historyText = buildHistoryText(priorHistory);
          const memoryText = buildMemoryText(longTermMemory);
          const entityParts: string[] = [];
          if (entities.numbers.length > 0) {
            entityParts.push(`Numbers/Durations: ${entities.numbers.join(', ')}`);
          }
          if (entities.dateMentions.length > 0) {
            entityParts.push(`Dates/Periods: ${entities.dateMentions.join(', ')}`);
          }
          if (entities.nouns.length > 0) {
            entityParts.push(`Topic Nouns: ${entities.nouns.join(', ')}`);
          }
          const entitiesContext =
            entityParts.length > 0
              ? `\n<EXTRACTED_ENTITIES>\n${entityParts.join('\n')}\n</EXTRACTED_ENTITIES>\n`
              : '';
          const userQueryBlock =
            standaloneQuery !== sanitizedOriginalQuestion
              ? `${standaloneQuery}\n(Original message: ${sanitizedOriginalQuestion})`
              : standaloneQuery;
          const prompt =
            `<USER_MEMORY>\n${memoryText}\n</USER_MEMORY>\n\n` +
            `<CHAT_HISTORY>\n${historyText || '(No recent conversation)'}\n</CHAT_HISTORY>\n\n` +
            `${entitiesContext}` +
            `<retrieved_policy_context>\n${excerptsText}\n</retrieved_policy_context>\n\n` +
            `<user_query>\n${userQueryBlock}\n</user_query>`;

          const department = employee.department || 'general';
          const roleLine =
            employee.role_title || employee.designation
              ? `\nRole: ${employee.role_title || employee.designation}`
              : '';
          const entityGuidance =
            entityParts.length > 0
              ? `\nDetected Query Entities:\n${entityParts.join('\n')}\n`
              : '';
          const lookupNote =
            classification.intent === 'DB_LOOKUP'
              ? `\nNote: This query looks like a personal leave/attendance lookup. Live personal leave/attendance tables are not connected in this chat yet, so share the applicable policy rules from <retrieved_policy_context> and briefly mention checking the HR portal for individual counts.`
              : '';
          const departmentInstruction =
            `\n\nEMPLOYEE_CONTEXT:\nName: ${employee.full_name}\nDepartment: ${department}${roleLine}\n${entityGuidance}` +
            `Tailor workflow examples and role responsibilities to this employee's persona and department while remaining grounded exclusively in <retrieved_policy_context>.${lookupNote}` +
            emotionDirective;

          const streamedResult = await openGenerateStreamWithRetry(
            ai,
            prompt,
            `${BASE_SYSTEM_INSTRUCTION}${departmentInstruction}`,
            getTemperatureForEmotion(emotionAnalysis, 'policy')
          );
          const responseStream = streamedResult.stream;
          const modelUsed = streamedResult.modelUsed;

          // Stage 10 (Layer C): Buffer full reply so split-token secrets/PII cannot bypass regex
          let accumulatedText = '';
          for await (const chunk of responseStream) {
            if (request.signal?.aborted) {
              break;
            }
            const textPiece = chunk?.text;
            if (textPiece) {
              accumulatedText += textPiece;
            }
          }

          if (request.signal?.aborted) {
            controller.close();
            return;
          }

          const cleanReply = sanitizeAssistantOutput(accumulatedText).trim();
          const finalReply =
            cleanReply || getEmpathyNoMatchFallback(emotionAnalysis);

          enqueueEvent({
            type: 'text',
            content: finalReply,
          });

          await supabase.from('chatbot_messages').insert({
            session_id: sessionId,
            user_id: employee.id,
            role: 'assistant',
            content: finalReply,
            cited_chunks: matchedChunks.map((chunk) => ({
              id: chunk.id,
              score: chunk.score,
            })),
            rewritten_query: standaloneQuery,
            model_used: modelUsed,
            is_chitchat: false,
          });
          await supabase
            .from('chatbot_sessions')
            .update({ updated_at: new Date().toISOString() })
            .eq('id', sessionId)
            .eq('user_id', employee.id);
          controller.close();
        } catch (streamError) {
          if (!request.signal?.aborted) {
            enqueueEvent({
              type: 'error',
              content: formatApiError(streamError),
            });
          }
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Error in /api/chatbot/chat:', error);
    return NextResponse.json(
      {
        error: formatApiError(error),
      },
      { status: 500 }
    );
  }
}
