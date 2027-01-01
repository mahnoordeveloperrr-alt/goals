// Short cheer lines shown when she finishes a goal or ticks a habit.
// Roman Urdu, the way she writes to herself.

function pick(lines: string[]): string {
  return lines[Math.floor(Math.random() * lines.length)]
}

export function goalCheer(title: string): string {
  const name = title.length > 48 ? `${title.slice(0, 48).trim()}…` : title
  return pick([
    `Shabash! "${name}" mukammal ho gaya. Ye tumhara saboot hai ✨`,
    `Zabardast! "${name}" done. Jo tumne socha tha, wo kar dikhaya 🎉`,
    `Mubarak ho! "${name}" ab tumhari kahani ka hissa hai. Agla qadam uthao 🌟`,
    `Wah! "${name}" finish. Aaj tum apne kal se behtar ho 💪`,
  ])
}

export function habitCheer(title: string, streak = 0): string {
  if (streak >= 2) {
    return pick([
      `Shabash! ${title} done — ${streak} din ka streak chal raha hai 🔥`,
      `Wah! ${title} phir se ho gaya. ${streak} din se lagatar, isi tarah chalti raho ✨`,
    ])
  }
  return pick([
    `Shabash! ${title} ho gaya. Aaj ka pehla qadam le liya ✨`,
    `Wah! ${title} done. Chhoti aadat, badi jeet 💪`,
    `Mubarak! ${title} complete. Kal bhi isi tarah karna 🌟`,
  ])
}
