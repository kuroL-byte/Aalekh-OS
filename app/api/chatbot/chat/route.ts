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
  executeAgentToolCall,
  getAgentFunctionDeclarations,
  isHrOrExecutive,
  type AgentToolExecutionContext,
} from '@/lib/chatbot/agentTools';
import { getISTNow } from '@/lib/shiftGovernance';

export const dynamic = 'force-dynamic';

const NO_MATCH_FALLBACK =
  "I don't have that specific detail in our current HR & Operations guidelines. Feel free to ask me about something else !";

const SHORT_GREETING_REPLY = 'Hello again! How can I help?';

const OUT_OF_SCOPE_DEFLECTIONS = [
  "I'm Rohit, the Archemist Studio OS HR & Operations assistant, so I can only help with workplace policies, leave, attendance, DSRs, procurement, and internal workflows.",
  'That falls outside Archemist Studio OS HR and operational guidelines. Feel free to ask me about shift timings, leaves, DSRs, design handovers, or procurement workflows!',
  "I'm specialized exclusively in the Archemist Studio OS policy manual and can't assist with general web or external topics. What Studio OS guideline can I help you with?",
  'I can only answer questions related to Archemist Studio OS policies and internal processes. Let me know if you need help with attendance, leaves, onboarding, or site workflows.',
];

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

You are Rohit, the Archemist Studio OS Assistant — an internal HR & Policy assistant. Answer strictly what the user asked—nothing more, nothing less.

Use these context blocks when answering:
<USER_MEMORY>Saved durable facts about the employee.
</USER_MEMORY>
<CHAT_HISTORY>The recent conversation, used only for continuity and follow-up resolution.
</CHAT_HISTORY>
<retrieved_policy_context>Verified excerpts from official Archemist & Sarvatva HR Policy Manuals (Studio OS Manual, General HR Policies, Late Sitting Policy, Exit Policy, Disciplinary Action Policy, and POSH Policy).
</retrieved_policy_context>

ADAPTIVE SCOPE & ZERO-FILLER RULES:
1. PROPORTIONAL LENGTH:
   - If the user asks for a specific fact, number, or timing (e.g., "tell about official office timing"), answer in 1–2 crisp sentences.
   - If the user asks for a full policy, list, or multi-step process, cover all necessary steps clearly using concise bullet points.
2. STRICT SCOPE BOUNDARY:
   - Extract ONLY the specific lines from <retrieved_policy_context> that directly answer the user's question.
   - Do NOT volunteer adjacent rules, login conditions, penalties, or edge cases unless explicitly asked.
3. ZERO FILLER:
   - Start immediately with the answer. Never use introductory fluff like "Here are the details regarding..." or closing remarks like "Let me know if you need more help."
4. GROUNDING & CONTINUITY:
   - For factual HR policy, workflow, and operational questions, rely EXCLUSIVELY on <retrieved_policy_context>. Never invent rules or procedures outside the verified policy excerpts.
   - Use <USER_MEMORY> and <CHAT_HISTORY> only to resolve pronouns and tailor explanations to the employee's role or context.
   - If a specific policy or operational detail is not found in <retrieved_policy_context>, briefly state that you do not have that detail in the current guidelines. Never output the phrase "The current policy document does not specify this."
   - For simple greetings like "hi", "hie", or "hello", reply with "Hello again! How can I help?"
5. FORMATTING:
   - Never mention section numbers, section titles, or bracketed citations.

CONTRASTIVE STYLE EXAMPLES (format only — always use facts exclusively from <retrieved_policy_context>):
Example 1 (Narrow fact query):
User: tell about official office timing
Assistant: Official office timings are 09:30 AM to 06:30 PM IST.

Example 2 (Broad policy query):
User: what is our leave policy?
Assistant:
- Casual Leave (CL): For short-notice personal time off.
- Sick Leave (SL): For medical absence and recovery.
- Earned / Paid Leave (EL): Accrued planned leave with advance manager approval.`;

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-3.1-flash-lite';
const ROUTING_MODEL = process.env.GEMINI_ROUTING_MODEL || CHAT_MODEL;

const AGENT_ACTION_HINT_REGEX =
  /\b(my|mine|create|add|apply|submit|mark|complete|finish|done|wip|assign|notify|mention|note|notes|task|tasks|todo|leave|leaves|attendance|late|overtime|clock|check-in|check in|check-out|check out|project|projects|pipeline|delegat|handover|digest|briefing|team|unread|status of)\b/i;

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

You are Rohit, the Archemist Studio OS AI Agent — an internal HR & Operations assistant equipped with live read tools, policy manual search, and safe two-step action proposal tools.

OPERATING RULES:
1. LIVE DATA FIRST:
   - Never guess an employee's leave balance, attendance punches, tasks, notes, projects, or notifications. Always call the matching read tool first.
   - If the employee asks BOTH about live personal data AND HR policy rules (or about any policy rule), call \`search_hr_policies\` alongside the live DB tool so answers are backed by verified manuals.
2. SAFE TWO-STEP WRITES (PROPOSE TOOLS):
   - When the employee asks to create/complete a daily task, apply for leave, accept/decline delegation, create a note, convert a note action item, or notify a colleague, use the corresponding \`propose_*\` tool.
   - If required details are missing (e.g., Designated Approver name for a leave request, or task title), ask concisely for the missing detail instead of guessing.
   - Never claim an action is already completed or saved before the user clicks Confirm on the confirmation card. Instead, state clearly that the confirmation card is ready below.
3. ZERO FILLER & RBAC HONESTY:
   - Answer concisely using clean bullet points or tables when helpful.
   - Never mention section numbers or tool function names to the employee.
   - If a tool returns Forbidden / unauthorized (e.g. non-HR asking for team overview), explain politely that the view is restricted to HR/Executive roles.`;

async function generateAgentRoundWithRetry(
  ai: GoogleGenAI,
  contents: Content[],
  systemInstruction: string,
  employee: ChatbotEmployeeProfile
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
            temperature: 0.1,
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

function getChitchatReply(question: string): string | null {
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
    return SHORT_GREETING_REPLY;
  }

  const withoutLeadingGreeting = normalized.replace(
    LEADING_GREETING_REGEX,
    ''
  );
  const chitchatCandidate =
    withoutLeadingGreeting && withoutLeadingGreeting !== normalized
      ? withoutLeadingGreeting
      : text;

  if (
    /^(how r u|how are u|how are you|how are you doing|how's it going|hows it going|how do you do|whats up|what's up|sup)\b/i.test(
      chitchatCandidate
    )
  ) {
    return "I'm doing great, thank you for asking! How can I help you today?";
  }

  if (
    /^(who are you|what is your name|what's your name|are you a bot|are you an ai|what can you do|how can you help|help)\b/i.test(
      chitchatCandidate
    )
  ) {
    return "I'm Rohit, your AI Assistant! I can help you with HR Internal OS. What would you like to know?";
  }

  if (
    /^(thanks|thank you|thx|ty|many thanks|appreciate it)\b/i.test(
      chitchatCandidate
    )
  ) {
    return "You're welcome! Let me know if there's anything else I can help with.";
  }

  if (
    /^(bye|goodbye|see ya|see you|take care|good night)\b/i.test(
      chitchatCandidate
    )
  ) {
    return 'Goodbye! Have a great day, and feel free to reach out anytime.';
  }

  if (
    /^(ok|okay|got it|understood|cool|nice|great|awesome|alright)\b$/i.test(
      text
    )
  ) {
    return 'Glad I could help!';
  }

  return null;
}

function isGreetingOrChitchat(question: string): boolean {
  return Boolean(getChitchatReply(question));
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
  systemInstruction: string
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
            temperature: 0.1,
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

    // Stage 5: 4-Class Serialized Naive Bayes Intent Classification
    const classification = classifyIntent(effectiveQuestion);

    // Stage 6A: Chitchat Fast-Path (>= 2.0x margin or greeting regex -> 0 API calls)
    if (
      classification.intent === 'CHITCHAT' ||
      isGreetingOrChitchat(effectiveQuestion)
    ) {
      const text =
        getChitchatReply(effectiveQuestion) ||
        getChitchatReply(sanitizedOriginalQuestion) ||
        SHORT_GREETING_REPLY;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: 'sources',
                chunks: [],
                intent: 'CHITCHAT',
                classifiedIntent: classification.intent,
                confidence: classification.confidence,
                runnerUpIntent: classification.runnerUpIntent,
                confidenceMargin: classification.confidenceMargin,
                rewrittenQuery: sanitizedOriginalQuestion,
                newMemoryFact: null,
                modelUsed: null,
              }) + '\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'text', content: text }) + '\n'
            )
          );
          await supabase.from('chatbot_messages').insert({
            session_id: sessionId,
            user_id: employee.id,
            role: 'assistant',
            content: text,
            cited_chunks: [],
            rewritten_query: sanitizedOriginalQuestion,
            model_used: null,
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

    // Stage 6B: Out-of-Scope Fast-Path (>= 1.75x margin -> 0 API calls)
    if (
      classification.intent === 'OUT_OF_SCOPE' &&
      classification.confidenceMargin >= OUT_OF_SCOPE_MARGIN_THRESHOLD
    ) {
      const deflection =
        OUT_OF_SCOPE_DEFLECTIONS[
          Math.floor(Math.random() * OUT_OF_SCOPE_DEFLECTIONS.length)
        ];
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: 'sources',
                chunks: [],
                intent: 'OUT_OF_SCOPE',
                route: 'FAST_OUT_OF_SCOPE',
                classifiedIntent: classification.intent,
                confidence: classification.confidence,
                runnerUpIntent: classification.runnerUpIntent,
                confidenceMargin: classification.confidenceMargin,
                rewrittenQuery: sanitizedOriginalQuestion,
                newMemoryFact: null,
                modelUsed: null,
              }) + '\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'text', content: deflection }) + '\n'
            )
          );
          await supabase.from('chatbot_messages').insert({
            session_id: sessionId,
            user_id: employee.id,
            role: 'assistant',
            content: deflection,
            cited_chunks: [],
            rewritten_query: sanitizedOriginalQuestion,
            model_used: null,
            is_chitchat: false,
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
      const text =
        getChitchatReply(effectiveQuestion) ||
        getChitchatReply(sanitizedOriginalQuestion) ||
        SHORT_GREETING_REPLY;
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: 'sources',
                chunks: [],
                intent: 'CHITCHAT',
                classifiedIntent: classification.intent,
                rewrittenQuery: sanitizedOriginalQuestion,
                newMemoryFact,
                modelUsed: null,
              }) + '\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              JSON.stringify({ type: 'text', content: text }) + '\n'
            )
          );
          await supabase.from('chatbot_messages').insert({
            session_id: sessionId,
            user_id: employee.id,
            role: 'assistant',
            content: text,
            cited_chunks: [],
            rewritten_query: sanitizedOriginalQuestion,
            model_used: null,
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
      const historyText = priorHistory
        .slice(-6)
        .map(
          (message) =>
            `${message.role === 'user' ? 'Employee' : 'Assistant'}: ${message.content}`
        )
        .join('\n');
      const memoryText =
        longTermMemory.length > 0
          ? longTermMemory.map((fact: string) => `- ${fact}`).join('\n')
          : '(No saved user facts)';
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
        `Today (IST): ${istNow.dateStr} (${istNow.timeStr})`;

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
                  employee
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
              rewrittenQuery: standaloneQuery,
              newMemoryFact,
              modelUsed,
            });

            const cleanReply = sanitizeAssistantOutput(rawAnswer).trim();
            const finalReply = cleanReply || NO_MATCH_FALLBACK;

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
            detectedCategory: ragDetails.detectedCategory,
            effectiveCategory: ragDetails.effectiveCategory,
            usedFallback: ragDetails.usedFallback,
            rewrittenQuery: standaloneQuery,
            newMemoryFact,
            modelUsed: null,
          });

          if (matchedChunks.length === 0) {
            const fallbackText = NO_MATCH_FALLBACK;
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

          const historyText = priorHistory
            .slice(-6)
            .map(
              (message) =>
                `${message.role === 'user' ? 'Employee' : 'Assistant'}: ${message.content}`
            )
            .join('\n');
          const memoryText =
            longTermMemory.length > 0
              ? longTermMemory.map((fact: string) => `- ${fact}`).join('\n')
              : '(No saved user facts)';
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
            `Tailor workflow examples and role responsibilities to this employee's persona and department while remaining grounded exclusively in <retrieved_policy_context>.${lookupNote}`;

          const streamedResult = await openGenerateStreamWithRetry(
            ai,
            prompt,
            `${BASE_SYSTEM_INSTRUCTION}${departmentInstruction}`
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
          const finalReply = cleanReply || NO_MATCH_FALLBACK;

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
