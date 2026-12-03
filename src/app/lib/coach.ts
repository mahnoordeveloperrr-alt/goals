// A tiny event for "start a new conversation": the Coach page owns its thread
// state (so a stream survives navigation), and the sidebar asks it to reset.

type Listener = () => void
const listeners = new Set<Listener>()

export function startNewConversation() {
  for (const listener of listeners) listener()
}

export function onNewConversation(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
