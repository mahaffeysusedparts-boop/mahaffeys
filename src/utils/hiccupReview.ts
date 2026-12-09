export type NotedHiccupAction = 'RESOLVED' | 'ESCALATED';

/**
 * The note dialog must keep the button the operator pressed.
 * An open issue that is escalated must not be marked resolved,
 * and an acknowledged issue that is resolved must not be escalated.
 */
export function hiccupStatusAfterNote(_currentStatus: string, chosen: NotedHiccupAction): NotedHiccupAction {
  return chosen;
}
