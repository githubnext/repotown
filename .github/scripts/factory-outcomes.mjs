/**
 * @param {{ id: number, workflow_id: number, timestamp: string, outcome: string | null }[] | null} sample
 */
export function summarizeFactoryOutcomes(sample) {
  if (sample === null) return null;

  const outcomes = sample.filter(run => run.outcome !== null);
  const terminalCount = outcomes.length;
  return {
    terminal_count: terminalCount,
    sufficient_history: terminalCount >= 5,
    outcomes,
  };
}
