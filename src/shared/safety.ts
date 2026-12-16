// What Manzil may do alone, and what always waits for her approval. The same
// rule is given to every agent, so planning stays autonomous while money,
// accounts, publishing and other sensitive actions stay in her hands.

export const AUTONOMOUS_ACTIONS = [
  'Research and read public sources',
  'Break goals into steps and build plans',
  'Analyse progress and repeated problems',
  'Suggest schedule changes and priorities',
  'Teach skills and give practice',
  'Write reviews, reminders and reports',
]

export const APPROVAL_ACTIONS = [
  'Payments, purchases and money transfers',
  'Account, password or profile changes',
  'Public publishing or posting anything',
  'Sending messages, emails or applications',
  'Deleting data or cancelling anything',
  'Personal, legal, financial or health decisions',
]

export const SAFETY_RULE = `SAFETY AND PERMISSIONS: You may research public sources, analyse, plan, suggest schedules, teach and remind on your own. You must NEVER perform, promise or claim to perform payments, purchases, transfers, account or password changes, public publishing or posting, sending messages or emails, deleting data, or binding personal, legal, financial or health decisions. Those actions need the person's explicit approval: describe the exact action you recommend and wait. Never ask for or reveal passwords, card numbers, API keys or other private credentials. Never say an action was done when it was only suggested.`
