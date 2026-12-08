/** Writes a time in seconds the way a scoreboard does, for example 1:05. Rounds up, so 0:00 means it is over. */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds - 1e-6));
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}
