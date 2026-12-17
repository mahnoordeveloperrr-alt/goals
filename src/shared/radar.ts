// World Radar: the monitoring categories and alert levels shared by the Worker
// and the app. Only developments that can affect this person's goals, earning,
// career or plans deserve an alert.

export const RADAR_CATEGORIES = [
  { key: 'ai_tech', label: 'AI & Technology', detects: 'AI developments, automation, outdated skills, new technology risks' },
  { key: 'economy', label: 'Economy & Finance', detects: 'Inflation, economic instability, important financial changes' },
  { key: 'career', label: 'Career & Jobs', detects: 'Industry changes, job market decline, changing skill requirements' },
  { key: 'business', label: 'Business & SaaS', detects: 'Market shifts, new competitors, platform policy changes' },
  { key: 'education', label: 'Education', detects: 'Admission deadlines, scholarship changes, eligibility requirements' },
  { key: 'cybersecurity', label: 'Cybersecurity', detects: 'Scams, data breaches, security vulnerabilities' },
  { key: 'world', label: 'World Affairs', detects: 'Wars, sanctions, geopolitical tensions and their relevant impacts' },
  { key: 'health', label: 'Health & Environment', detects: 'Relevant public health alerts and environmental risks' },
  { key: 'law', label: 'Law & Regulations', detects: 'Changes in Pakistan and relevant international regulations' },
] as const

export type RadarCategory = (typeof RADAR_CATEGORIES)[number]['key']
export const RADAR_CATEGORY_KEYS = RADAR_CATEGORIES.map((category) => category.key) as RadarCategory[]
export const RADAR_CATEGORY_META = Object.fromEntries(
  RADAR_CATEGORIES.map((category) => [category.key, category]),
) as Record<RadarCategory, (typeof RADAR_CATEGORIES)[number]>

export const RADAR_LEVELS = {
  act_now: { label: 'Act now', hint: 'Immediate attention required.' },
  prepare: { label: 'Prepare', hint: 'Could become a risk in the future.' },
  monitor: { label: 'Monitor', hint: 'No action needed yet, but keep watching.' },
} as const

export type RadarLevel = keyof typeof RADAR_LEVELS
export const RADAR_LEVEL_KEYS = Object.keys(RADAR_LEVELS) as RadarLevel[]

export const RADAR_DISCLAIMER =
  'Manzil checks only the public sources it can fetch for your goals and location. It cannot detect every risk, and it cannot prevent every loss. Each alert shows its sources, dates (or "not stated") and confidence. Verify important facts yourself before acting.'
