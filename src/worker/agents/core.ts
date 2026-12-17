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
  /\b(kaunsa|kaunsi|konsa|konsi|kya\s+karun|kya\s+karna\s+chahiye|kya\s+choose\s+karun|kaise\s+(choose|decide|manage|balance)|mujhe\s+samajh\s+nahi|confused\s+hoon|confusion\s+hai|dono\s+kaise|teeno(n)?\s+(priorit|cheez|goal)|priorit(y|ies)\s+(kaise|set|manage))\b/i,
  /\b(dono|both)\b.{0,50}\b(compare|kaise\s+manage|kaise\s+balance|kaun\s+better|kya\s+choose)\b/i,
]

const PLAN_COMMAND = /\b(plan\s+(bana|banao|bana\s*do|banado|do)|task\s*(s)?\s+(bana|banao|add|do)|schedule\s+(kar|karo|do)|roadmap\s+(bana|banao)|goal\s+(bana|banao|add))\b/i

/** True when the message is a decision, comparison or confusion, not an execution command. */
export function looksLikeDecision(text: string): boolean {
  const clean = text.trim()
  if (clean.length < 8) return false
  if (PLAN_COMMAND.test(clean)) return false
  return DECISION.some((pattern) => pattern.test(clean))
}

/** Pick the specialist that should own this turn. */
export function coreRoute(text: string): CoreRoute {
  const clean = text.trim()
  if (clean.length < 4) return 'turn'
  if (RECOVER.some((pattern) => pattern.test(clean))) return 'recover'
  if (!PLAN_WORD.test(clean) && TEACH.some((pattern) => pattern.test(clean))) return 'teach'
  return 'turn'
}
