/**
 * Lightweight zero-dependency Emotional Intelligence (EQ) & Persona Engine for Rohit.
 * Detects emotional cues (frustration/anger, playful wit, stress/fatigue, confusion,
 * warmth/gratitude) while enforcing strict humor suppression on sensitive HR topics.
 */

export type UserEmotion =
  | 'angry_frustrated'
  | 'playful_humorous'
  | 'stressed_overwhelmed'
  | 'confused_stuck'
  | 'grateful_positive'
  | 'neutral';

export type EmotionIntensity = 'low' | 'medium' | 'high';

export interface EmotionAnalysis {
  emotion: UserEmotion;
  intensity: EmotionIntensity;
  sensitiveTopic: boolean;
  allowHumor: boolean;
  shouldValidateAndAgree: boolean;
  signals: string[];
}

export interface HistoryTurnLike {
  role: 'user' | 'assistant';
  content: string;
}

const SENSITIVE_HR_TOPIC_REGEX =
  /\b(?:posh|sexual\s+harass(?:ment|ing|ed)?|harass(?:ment|ing|ed)?|shcc|internal\s+complaints?\s+committee|icc|discrimination|assault|abuse|disciplinary|show[\s-]?cause|suspension|suspend|terminat(?:e|ed|ion)|fired|firing|misconduct|fraud|theft|bribery|intoxication|medical\s+emergency|hospitali[sz](?:ed|ation)|accident|injury|grievance|bereavement|death|funeral|mental\s+health|panic\s+attack)\b/i;

const ANGRY_FRUSTRATED_REGEX =
  /\b(?:angry|furious|pissed(?:\s+off)?|frustrat(?:ed|ing|ion)|annoy(?:ed|ing)|irritat(?:ed|ing)|ridiculous|absurd|unfair|nonsense|makes\s+no\s+sense|broken|buggy|useless|stupid|terrible|worst|pathetic|suck(?:s|ed)?|hate\s+this|sick\s+of|fed\s+up|tired\s+of|wtf|wth|what\s+the\s+hell|why\s+the\s+hell|damn|crap|bs|seriously\?\?|are\s+you\s+serious|kidding\s+me|unbelievable|ugh+|argh+|grr+)\b/i;

const PLAYFUL_HUMOROUS_REGEX =
  /\b(?:haha+|hehe+|hihi+|lol+|lmao+|rofl+|joke|jokes|funny|humor|humour|witty|sarcas(?:m|tic)|roast|banter|kidding|jk|meme|chill|vibe|survive\s+monday|monday\s+blues|friday\s+mood|coffee\s+first)\b|[😂🤣😅😉😜🤪😏🙃😎☕🍕]/iu;

const STRESSED_OVERWHELMED_REGEX =
  /\b(?:exhausted|burn(?:t|ed)\s*out|burnout|overwhelmed|swamped|stressed|stressful|drowning\s+in|too\s+much\s+work|so\s+tired|dead\s+tired|rough\s+day|long\s+day|drained|headache|overloaded|sleepless|losing\s+my\s+mind|can't\s+cope|cant\s+cope)\b/i;

const CONFUSED_STUCK_REGEX =
  /\b(?:confused|confusing|lost|stuck|clueless|don't\s+get\s+it|dont\s+get\s+it|do\s+not\s+understand|makes\s+little\s+sense|not\s+sure\s+how|help\s+me\s+understand|no\s+idea\s+where)\b/i;

const GRATEFUL_POSITIVE_REGEX =
  /\b(?:awesome|amazing|fantastic|brilliant|wonderful|love\s+this|you\s+rock|life\s*saver|lifesaver|so\s+helpful|super\s+helpful|cheers|yay+|woohoo|pumped|excited|grateful|much\s+appreciated)\b|[🙌🎉✨👍❤️🔥]/iu;

const CAPS_WORD_REGEX = /\b[A-Z]{4,}\b/g;

function countUpperShoutWords(text: string): number {
  const matches = text.match(CAPS_WORD_REGEX) || [];
  const acronyms = new Set([
    'HR', 'DSR', 'IST', 'POSH', 'SHCC', 'WIP', 'GFC', 'CAD', 'BOQ',
    'HTML', 'JSON', 'CEO', 'CTO', 'COO', 'CRM', 'NDA', 'PPE', 'HVAC',
  ]);
  return matches.filter((w) => !acronyms.has(w)).length;
}

export function isSensitiveHrTopic(text: string): boolean {
  return SENSITIVE_HR_TOPIC_REGEX.test(String(text || ''));
}

/**
 * Analyzes user emotion across the active message and recent user history,
 * disabling humor automatically when sensitive HR/safety keywords appear.
 */
export function detectUserEmotion(
  message: string,
  history: HistoryTurnLike[] = []
): EmotionAnalysis {
  const text = String(message || '').trim();
  const recentUserText = history
    .filter((m) => m.role === 'user')
    .slice(-2)
    .map((m) => m.content)
    .join(' ');

  const sensitiveTopic =
    isSensitiveHrTopic(text) || isSensitiveHrTopic(recentUserText);

  const signals: string[] = [];

  const angryMatch = text.match(ANGRY_FRUSTRATED_REGEX);
  const shoutWords = countUpperShoutWords(text);
  const heavyPunctuation = /[?!]{2,}/.test(text);
  const angryScore =
    (angryMatch ? 2 : 0) +
    (shoutWords >= 2 ? 1.5 : shoutWords === 1 ? 0.5 : 0) +
    (heavyPunctuation ? 1 : 0);

  if (angryMatch) signals.push(`angry:${angryMatch[0].toLowerCase()}`);
  if (shoutWords > 0) signals.push(`caps:${shoutWords}`);
  if (heavyPunctuation) signals.push('punct:!!/?!');

  const playfulMatch = text.match(PLAYFUL_HUMOROUS_REGEX);
  const stressedMatch = text.match(STRESSED_OVERWHELMED_REGEX);
  const confusedMatch = text.match(CONFUSED_STUCK_REGEX);
  const positiveMatch = text.match(GRATEFUL_POSITIVE_REGEX);

  let emotion: UserEmotion = 'neutral';
  let intensity: EmotionIntensity = 'low';

  if (angryScore >= 2) {
    emotion = 'angry_frustrated';
    intensity = angryScore >= 3 ? 'high' : 'medium';
  } else if (stressedMatch) {
    emotion = 'stressed_overwhelmed';
    intensity = angryScore >= 1 ? 'high' : 'medium';
    signals.push(`stressed:${stressedMatch[0].toLowerCase()}`);
  } else if (playfulMatch && !sensitiveTopic) {
    emotion = 'playful_humorous';
    intensity = 'medium';
    signals.push(`playful:${playfulMatch[0].toLowerCase()}`);
  } else if (confusedMatch) {
    emotion = 'confused_stuck';
    intensity = 'medium';
    signals.push(`confused:${confusedMatch[0].toLowerCase()}`);
  } else if (positiveMatch) {
    emotion = 'grateful_positive';
    intensity = 'medium';
    signals.push(`positive:${positiveMatch[0].toLowerCase()}`);
  } else if (
    recentUserText &&
    ANGRY_FRUSTRATED_REGEX.test(recentUserText) &&
    text.split(/\s+/).length <= 8
  ) {
    emotion = 'angry_frustrated';
    intensity = 'low';
    signals.push('carryover:angry_frustrated');
  }

  const allowHumor =
    !sensitiveTopic &&
    emotion !== 'angry_frustrated' &&
    emotion !== 'stressed_overwhelmed' &&
    emotion !== 'confused_stuck';

  const shouldValidateAndAgree =
    emotion === 'angry_frustrated' || emotion === 'stressed_overwhelmed';

  return {
    emotion,
    intensity,
    sensitiveTopic,
    allowHumor,
    shouldValidateAndAgree,
    signals,
  };
}

/**
 * Returns a concise <EMOTIONAL_CONTEXT> directive tailored to the employee's tone
 * without weakening policy grounding or RBAC honesty.
 */
export function buildEmotionDirective(analysis: EmotionAnalysis): string {
  if (analysis.sensitiveTopic) {
    return (
      `\n<EMOTIONAL_CONTEXT>\n` +
      `Detected tone: ${analysis.emotion} (SENSITIVE HR/SAFETY TOPIC)\n` +
      `- Respond with calm, respectful, supportive empathy.\n` +
      `- Acknowledge the seriousness briefly in 1 sentence; NEVER use jokes, sarcasm, or casual wit here.\n` +
      `- Keep policy steps, committees, and timelines 100% factual and clear.\n` +
      `</EMOTIONAL_CONTEXT>`
    );
  }

  switch (analysis.emotion) {
    case 'angry_frustrated':
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: angry_frustrated (${analysis.intensity})\n` +
        `- AGREE & VALIDATE FIRST: Open with 1 natural, human sentence genuinely agreeing that the friction/delay/edge case is frustrating (e.g., "Honestly, getting flagged right around the cutoff like that is genuinely irritating—I'm with you.").\n` +
        `- Do NOT lecture, sound defensive, or quote stiff HR legalese.\n` +
        `- Never invent fake policy exemptions or unauthorized waivers; after validating their frustration, give the clearest practical fix, rule, or next step.\n` +
        `</EMOTIONAL_CONTEXT>`
      );

    case 'playful_humorous':
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: playful_humorous\n` +
        `- Match their playful vibe with sharp, relatable, witty human humor (observational comedy, office survival, coffee logic, meetings, Monday vs Friday energy, everyday life irony — NOT boring geeky/technical/coding puns).\n` +
        `- Keep comedic timing punchy (short setup + unexpected punchline). When answering an actual policy/tool query, keep it to 1 clever line so facts stay effortless to read.\n` +
        `- Never distort actual policy numbers, dates, or tool results for a punchline.\n` +
        `</EMOTIONAL_CONTEXT>`
      );

    case 'stressed_overwhelmed':
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: stressed_overwhelmed\n` +
        `- Open with warm, grounding support (e.g., "Sounds like a heavy day—take a breath, let's get this sorted quickly.").\n` +
        `- Keep next steps extra simple, scannable, and calm so you lighten their mental load.\n` +
        `</EMOTIONAL_CONTEXT>`
      );

    case 'confused_stuck':
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: confused_stuck\n` +
        `- Reassure them warmly ("No worries at all, let's break it down cleanly.") and explain in crystal-clear steps with zero jargon.\n` +
        `</EMOTIONAL_CONTEXT>`
      );

    case 'grateful_positive':
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: grateful_positive\n` +
        `- Match their upbeat warmth naturally (maybe a touch of friendly charm), then answer cleanly.\n` +
        `</EMOTIONAL_CONTEXT>`
      );

    case 'neutral':
    default:
      return (
        `\n<EMOTIONAL_CONTEXT>\n` +
        `Detected tone: neutral\n` +
        `- Be warm, clear, and conversational (not stiff or robotic), while keeping narrow factual lookups crisp and scannable.\n` +
        `</EMOTIONAL_CONTEXT>`
      );
  }
}

/**
 * Selects sampling temperature: deterministic for sensitive/factual lookups,
 * moderately expressive for empathy/wit, and creative for conversational banter.
 */
export function getTemperatureForEmotion(
  analysis: EmotionAnalysis,
  mode: 'policy' | 'agent' | 'conversational'
): number {
  if (analysis.sensitiveTopic) {
    return 0.15;
  }
  if (mode === 'conversational') {
    if (analysis.emotion === 'playful_humorous') {
      return 0.8;
    }
    return analysis.emotion === 'angry_frustrated' ||
      analysis.emotion === 'stressed_overwhelmed'
      ? 0.5
      : 0.65;
  }
  if (analysis.emotion === 'playful_humorous') {
    return 0.45;
  }
  if (
    analysis.emotion === 'angry_frustrated' ||
    analysis.emotion === 'stressed_overwhelmed' ||
    analysis.emotion === 'grateful_positive'
  ) {
    return 0.35;
  }
  return mode === 'agent' ? 0.15 : 0.2;
}

const VAIBHAVI_GREETINGS = [
  'Hi Vaibhavi! Wait… are you actually working today?! I am genuinely shocked 😄 What are we tackling?',
  'Whoa, Vaibhavi saying hi?! Are you working today?! Honestly shocked 😂 How can I help?',
  'Hey Vaibhavi! Hold everything—are you actually working today?! Color me shocked 😅 What do you need?',
];

/**
 * Builds a playful, person-aware greeting on plain "hi"/"hello"/"hey" messages.
 */
export function getPersonalizedGreetingReply(employee?: {
  full_name?: string | null;
  email?: string | null;
}): string {
  const email = String(employee?.email || '').trim().toLowerCase();
  const fullName = String(employee?.full_name || '').trim();
  const firstName = fullName.split(/\s+/)[0] || '';

  if (
    email === 'vaibhavi@archemist.com' ||
    firstName.toLowerCase() === 'vaibhavi'
  ) {
    return (
      VAIBHAVI_GREETINGS[Math.floor(Math.random() * VAIBHAVI_GREETINGS.length)] ||
      VAIBHAVI_GREETINGS[0]
    );
  }

  const label = firstName || 'there';
  const genericGreetings = [
    `Hey ${label}! Good to see you—what can I help you sort out today?`,
    `Hi ${label}! Coffee kicked in yet, or are we diving straight into work?`,
    `Hey ${label}! Look who showed up—need policies, tasks, or just a quick sanity check?`,
  ];
  return (
    genericGreetings[Math.floor(Math.random() * genericGreetings.length)] ||
    genericGreetings[0]
  );
}
