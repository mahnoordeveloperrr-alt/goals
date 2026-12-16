import type { PhaseKey } from './types'

/**
 * The six phases of her life, in her order. Each phase is a container: goals,
 * milestones, habits and their tasks all sit under one of these, and the daily
 * tick is only the record that she did one small thing in it today.
 */
export type PhaseMeta = {
  key: PhaseKey
  label: string
  /** What Manzil is responsible for in this phase. */
  focus: string
  /** Short line under the phase name on Today. */
  hint: string
}

export const PHASE_META: Record<PhaseKey, PhaseMeta> = {
  deen: {
    key: 'deen',
    label: 'Deen',
    focus: 'Islamic learning, knowledge and personal religious goals',
    hint: 'Islamic learning, knowledge, personal religious goals',
  },
  career: {
    key: 'career',
    label: 'Career',
    focus: 'Education, earning, business and professional growth',
    hint: 'education, earning, business, professional growth',
  },
  personality: {
    key: 'personality',
    label: 'Personality',
    focus: 'Confidence, communication and discipline',
    hint: 'confidence, communication, discipline',
  },
  skills: {
    key: 'skills',
    label: 'Skills',
    focus: 'Technical and non-technical skill mastery',
    hint: 'technical and non-technical skill mastery',
  },
  health: {
    key: 'health',
    label: 'Health',
    focus: 'Fitness, nutrition and healthy habits',
    hint: 'fitness, nutrition, healthy habits',
  },
  grooming: {
    key: 'grooming',
    label: 'Grooming',
    focus: 'Skincare, personal care and presentation',
    hint: 'skincare, personal care, presentation',
  },
}

export const PHASE_KEYS = ['deen', 'career', 'personality', 'skills', 'health', 'grooming'] as const

export const isPhaseKey = (value: unknown): value is PhaseKey =>
  typeof value === 'string' && (PHASE_KEYS as readonly string[]).includes(value)

export const phaseOrEmpty = (value: unknown): PhaseKey | '' => (isPhaseKey(value) ? value : '')

type PhaseText = { title?: string; description?: string; category?: string; steps?: string[] }

const SIGNALS: { key: PhaseKey; pattern: RegExp }[] = [
  {
    key: 'deen',
    pattern:
      /\b(deen|islam|islamic|islamiat|namaz|prayar|pray|prayer|prayers|salah|quran|qur'an|surah|ayat|dua|duas|hadith|hadiths|prophet|muhammad|pbuh|iman|farz|wajib|sunnat|sunna|zakat|roza|ramadan|ramzan|allah|zikr|tasfeer|tafsir|tarbiyat|umra|umrah|hajj|madrasa|madrassa|character)\b/i,
  },
  {
    key: 'grooming',
    pattern:
      /\b(grooming|skin|skincare|skin care|hair|haircare|hair care|nail|nails|oral|tooth|teeth|dental|eye care|body care|hygiene|hgine|fragrance|perfume|makeup|make-up|beauty|dress|dressing|wardrobe|style|styling|presentation|posture|shower|bath|self[ -]?care|laser|wax|threading|facial|moisturi[sz]er|sunscreen)\b/i,
  },
  {
    key: 'health',
    pattern:
      /\b(health|mental health|fitness|fit|gym|workout|work out|exercise|exercising|running|run|jog|walk|steps|sleep|rest|recovery|diet|nutrition|food|eat|eating|weight|weights|strength|cardio|height|mobility|yoga|stretch|stretching|water|hydrate|hydration|drink|medical|doctor|checkup|immunity|energy|hospital)\b/i,
  },
  {
    key: 'personality',
    pattern:
      /\b(confiden\w*|communication|communicate|coummunication|speaking|public speaking|english|fluent|discipline|consisten\w*|self respect|self-esteem|boundar\w*|boundries|body language|leadership|emotional intelligence|self awareness|self-awareness|mindset|affirm\w*|affrimation|focus|foucs|khush|attitude|patience|social skills|networking|assertive\w*)\b/i,
  },
  {
    key: 'career',
    pattern:
      /\b(career|job|jobs|work|working|earn|earning|income|salary|money|business|startup|company|freelanc\w*|client|clients|professional|profession|interview|resume|cv|portfolio|degree|bachlor|bachelor|master'?s|university|universtry|college|admission|addmission|education|study|studies|exam|css|pms|pcs|lecturer|teacher|teaching|apply|application|promotion|market\w*|sell|selling|sale|sales|shop|store|e-?commerce|invest\w*|saving|savings|finance|financial|budget|buy|purchase|house|gold|iphone|s24|car|cars|extention|extension|apps? build(?:ing)?)\b/i,
  },
  {
    key: 'skills',
    pattern:
      /\b(skill|skills|learn|learning|mastery|master|expert|technical|non-?technical|programming|coding|code|python|javascript|react|web|app|apps|robot|robotics|ai|artificial intelligence|tool|tools|math|maths|mathematics|phycology|psychology|human behaviour|behavior|problem solving|critical thinking|decision making|observation|first aid|self defence|self defense|fighting|tennis|football|cricket|basketball|long jump|high jump|shooting|riding|bike|bicycle|horse|swimming|skating|racing|chess|guitar|piano|music|drawing|painting|design|designing|photo\w*|video editing|editing|writing|write|publish|kitab|book|books|reading|read|padh\w*|languages?|arabic|turkish|spanish|french|german|typing)\b/i,
  },
]

/**
 * Which phase owns a goal or habit when the person has not picked one. It reads
 * only the words already recorded — title, description, plan steps, category —
 * and never invents a new fact. An explicit phase always wins over this.
 */
export function inferPhase(input: PhaseText): PhaseKey {
  const text = [input.title ?? '', input.description ?? '', ...(input.steps ?? [])].join(' ').replace(/\s+/g, ' ')
  for (const signal of SIGNALS) {
    if (signal.pattern.test(text)) return signal.key
  }
  switch ((input.category ?? '').toLowerCase()) {
    case 'career':
    case 'finance':
    case 'business':
      return 'career'
    case 'health':
      return 'health'
    case 'learning':
    case 'creative':
      return 'skills'
    default:
      return 'personality'
  }
}
