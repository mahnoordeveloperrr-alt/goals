// Weekly routine: the user's own weekly schedule, grouped by phase and day.
// days[0] = Monday ... days[6] = Sunday.

export interface RoutinePhase {
  key: string
  label: string
  color: string
  days: string[][]
}

export const ROUTINE: RoutinePhase[] = [
  {
    key: 'deen',
    label: 'Phase 01 - DEEN',
    color: '#00b4d8',
    days: [
      ['zikar', 'pyar', 'life purpose find karna h', 'life of prophet'],
      ['zikar', 'pyar', 'basic iman', 'life of prophet'],
      ['zikar', 'pyar', 'basic iman', 'pillars of islam'],
      ['zikar', 'pyar', 'quran', '10 surah'],
      ['zikar', 'pyar', 'quran', '10 surah'],
      ['zikar', 'pyar', 'quran', '25 dua'],
      ['zikar', 'pyar', 'quran', '25 dua'],
    ],
  },
  {
    key: 'personality',
    label: 'Phase 02 - PERSONALITY',
    color: '#f72585',
    days: [
      ['independing thinking', 'disiplain and consistency', 'affrimation'],
      ['independing thinking', 'disiplain and consistency', 'affrimation'],
      ['independing thinking', 'disiplain and consistency', 'affrimation'],
      ['Self-awareness', 'body language', 'affrimation'],
      ['Self-awareness', 'body language', 'affrimation'],
      ['Self-awareness', 'body language', 'affrimation'],
      ['Self-awareness', 'body language', 'affrimation'],
    ],
  },
  {
    key: 'skills',
    label: 'Phase 03 - SKILLS',
    color: '#ffb703',
    days: [
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
      ['ai mastry', 'buying mobile', 'math expert', 'tinnes', 'fighting', 'reading books'],
    ],
  },
  {
    key: 'career',
    label: 'Phase 04 - CAREER',
    color: '#70e000',
    days: [
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
      ['uni addmition', 'chroom extention', 'fluent English'],
    ],
  },
  {
    key: 'health',
    label: 'Phase 05 - HEALTH',
    color: '#003e1f',
    days: [
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'nailcare', 'shower', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'eyecare', 'mental care, Rest & recovery', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'nailcare', 'shower', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'eyecare', 'oral care', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'nailcare', 'shower', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'eyecare', 'mental care, Rest & recovery', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
      ['perfect body,hegiht,posture, mobility', 'sleep', 'hydration', 'nailcare', 'shower', 'hairstyling', 'walk steps', 'workout', 'eat healthy'],
    ],
  },
  {
    key: 'grooming',
    label: 'Phase 06 - GROOMING',
    color: '#c1121f',
    days: [
      ['persnal grooming', 'haicare', 'skincare'],
      ['persnal grooming', 'skincare'],
      ['persnal grooming', 'bodycare', 'skincare'],
      ['persnal grooming', 'fragrance', 'skincare'],
      ['persnal grooming', 'skincare'],
      ['persnal grooming', 'skincare'],
      ['persnal grooming', 'heigncare', 'skincare'],
    ],
  },
]

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export const WEEKDAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const