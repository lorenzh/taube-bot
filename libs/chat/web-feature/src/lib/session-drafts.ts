import type { ChatSessionId } from '@taube-bot/chat/contracts';
type Key = ChatSessionId | null;
const MAX_INACTIVE_DRAFTS = 20;

/** Only explicit navigation parks a draft. Accepting a first turn keeps in-flight edits. */
export class SessionDrafts {
  private readonly parked = new Map<Key, string>();
  switchTo(previous: Key, next: Key, text: string) {
    if (previous === next) return text;
    const restored = this.parked.get(next) ?? '';
    this.parked.delete(next);
    if (text) this.parked.set(previous, text);
    if (this.parked.size > MAX_INACTIVE_DRAFTS)
      this.parked.delete(this.parked.keys().next().value ?? null);
    return restored;
  }
  remove(id: ChatSessionId) {
    this.parked.delete(id);
  }
  clear() {
    this.parked.clear();
  }
}
