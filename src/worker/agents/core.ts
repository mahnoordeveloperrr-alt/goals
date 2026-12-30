// Manzil Core: the central orchestrator. Every chat turn starts here. Core
// reads the message and the shared workspace, picks the specialist agent for
// the turn, and keeps every agent on one memory, goal database and task history.
// The Interpreter and Strategist stay core agents; the other four specialists
// (research, teaching, accountability, progress analysis) plug in around them.

export type CoreRoute = 'recover' | 'teach' | 'turn'

/** Planning words keep a learning request in the planning loop. */
const PLAN_WORD = /\b(plan|planning|roadmap|schedule|milestones?|tasks?\s+(bana|banao|bana\s*do|banado|add|do)|goals?\s+(bana|banao|add|set))\b/i

const RECOVER: RegExp[] = [
  /\b(routine|habit|habits|streak|schedule|discipline|track)\b.{0,40}\b(toot|tut|break|broke|broken|kharab|khatam|chhor|chor|chhod|stop|miss|gaya|gayi|gaye)\b/i,
  /\b(sab|sbb|routine|plan|goals?|habits?|padhai|kaam)\b.{0,20}\b(chhor|chor|chhod)\s*(diya|di|dya|diya\s+hai|di\s+hai|hain)\b/i,
  /\b(i|main|mai+n)\s*(ne)?\s*(stopped|quit|gave\s*up|give\s*up)\b/i,
  /\b(back\s+on\s+track|track\s+par\s+(lao|aao|lana|wapas)|wapas\s+(track|shuru)|restart\s+kar|recover|recovery|fell\s+off|missed\s+(a\s+few|some|two|three|\d+)?\s*days?|kafi\s+din|kai\s+din|overwhelmed|overload|bohat\s+zyada|bohot\s+zyada|pressure\s+me(in)?)\b/i,
  /\b(miss|chhoot|chhut)\s+(gaya|gaye|gayi|gaey)\b/i,
]

const TEACH: RegExp[] = [
  /\b(teach(\s+me)?|sikhao|sikhado|sikha\s*do|sikhaao|samjhao|samjha\s*do|samajh\s+nahi|samajh\s+nhi|explain|quiz|test\s+(me|lo|karwao)|code\s*review|review\s+(my|mera|meri|ye|is)\s*code|exercise\s+do|practice\s+karwao)\b/i,
  /\b(seekhna\s+hai|seekhni\s+hai|sikhna\s+hai|sikhni\s+hai|learn\s+karna\s+hai|i\s+want\s+to\s+learn|how\s+(do|can)\s+i\s+(learn|get\s+good))\b/i,
]

/** A problem, confusion, comparison or life decision that needs thinking before planning. */
const DECISION: RegExp[] = [
  /\b(confus(ed|ion)?|decision|decide|which\s+(one|option|is\s+better)|compare|comparison|better\s+option|choose\s+between|trade[\s-]?off|priorit(y|ies)|main\s+question|dilemma)\b/i,
  /\b(should\s+i|what\s+should\s+i\s+(do|choose)|how\s+(do|can)\s+i\s+(choose|decide|balance|manage\s+(all|both|everything))|help\s+me\s+(decide|choose|think))\b/i,
  /\b(regular|university|college|degree|study|padhai|job|work|business|freelanc\w*|career)\b.{0,60}\b(vs\.?|versus|ya|or)\b.{0,60}\b(home|private|online|distance|regular|job|work|business|freelanc\w*|career|university|college|study|padhai)\b/i,
  /\b(kaunsa|kaunsi|konsa|konsi|kya\s+karun|kya\s+karon|kya\s+karu|kia\s+karun|kia\s+karon|kia\s+karu|kya\s+karna\s+chahiye|kya\s+choose\s+karun|kaise\s+(choose|decide|manage|balance)|mujhe\s+samajh\s+nahi|mujhy\s+samjh\s+nhi|samjh\s+nhi\s+a|confused\s+hoon|confusion\s+hai|dono\s+kaise|teeno(n)?\s+(priorit|cheez|goal)|priorit(y|ies)\s+(kaise|set|manage))\b/i,
  /\b(dono|both)\b.{0,50}\b(compare|kaise\s+manage|kaise\s+balance|kaun\s+better|kya\s+choose)\b/i,
]

// A command to build or change something in the workspace, in English or Roman
// Urdu. A pasted list under such a command often contains words like "priorit"
// or "compare" inside the goal text; those are content, not the request.
const WORK_NOUN = /\b(goals?|tasks?|plans?|planning|milestones?|habits?|routine|roadmap|schedule|steps?|checklist|strategy)\b/i
const BUILD_VERB =
  /\b(bana\w*|bna\w*|bna\s*do|bana\s*do|kro|karo|kardo|krdo|kar\s*do|kar\s*de|create\w*|make|add|likho|likh\s*do|rakh\w*|daal\w*|dal\w*|place|put|set\s*karo|ready\s*karo|plan\s*karo|schedule\s*karo|update\s*karo|bharo|change\s*karo|badlo|edit\s*karo|build|generate|prepare|design|formulate)\b/i
const NOUN_THEN_VERB =
  /\b(goals?|tasks?|plans?|planning|milestones?|habits?|routine|roadmap|schedule|steps?|checklist|strategy)\b[\s\S]{0,60}?\b(bana\w*|bna\w*|bna\s*do|bana\s*do|kro|karo|kardo|krdo|kar\s*do|kar\s*de|create\w*|make|add|likho|likh\s*do|rakh\w*|daal\w*|dal\w*|place|put|set\s*karo|ready\s*karo|plan\s*karo|schedule\s*karo|update\s*karo|bharo|change\s*karo|badlo|edit\s*karo|build|generate|prepare|design|formulate)\b/i
const VERB_THEN_NOUN =
  /\b(bana\w*|bna\w*|bna\s*do|bana\s*do|create\w*|make|add|likho|likh\s*do|rakh\w*|daal\w*|dal\w*|place|put|set\s*karo|ready\s*karo|plan\s*karo|schedule\s*karo|update\s*karo|bharo|change\s*karo|badlo|edit\s*karo|build|generate|prepare|design|formulate)\b[\s\S]{0,50}?\b(goals?|tasks?|plans?|milestones?|habits?|routine|roadmap|steps?|checklist|strategy)\b/i
// Questions that only ask for advice, even when they name a plan or goal.
const ADVICE_QUESTION = /\b(should\s+i|should\s+we|do\s+i\s+need|is\s+it\s+better|which\s+(plan|goal|task|one)|what\s+should|how\s+should\s+i|kya\s+mujhe|kya\s+main|kya\s+mai|kaunsa|kaunsi|konsa|konsi)\b/i

/** True when the person is telling the assistant to create or change work, not asking for advice. */
export function isCreateCommand(text: string): boolean {
  const clean = text.trim()
  if (clean.length < 4) return false
  if (!WORK_NOUN.test(clean) || !BUILD_VERB.test(clean)) return false
  if (/\b(kitn\w*|how\s+many|ginti|count)\b/i.test(clean) && /\bgoals?\b/i.test(clean)) return false
  if (ADVICE_QUESTION.test(clean)) return false
  return NOUN_THEN_VERB.test(clean) || VERB_THEN_NOUN.test(clean)
}

/** True when the message is a decision, comparison or confusion, not an execution command. */
export function looksLikeDecision(text: string): boolean {
  const clean = text.trim()
  if (clean.length < 8) return false
  if (isCreateCommand(clean)) return false
  return DECISION.some((pattern) => pattern.test(clean))
}

/** Pick the specialist that should own this turn. */
export function coreRoute(text: string): CoreRoute {
  const clean = text.trim()
  if (clean.length < 4) return 'turn'
  if (isCreateCommand(clean)) return 'turn'
  if (RECOVER.some((pattern) => pattern.test(clean))) return 'recover'
  if (!PLAN_WORD.test(clean) && !isCreateCommand(clean) && TEACH.some((pattern) => pattern.test(clean))) return 'teach'
  return 'turn'
}
