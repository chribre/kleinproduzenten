// Limits how often something may happen per key (e.g. per email address)
// within a time window: wrong passwords, "forgot password" mails.
//
// Kept in memory only: a restart resets the counters, which is fine for this.

export function attemptLimit(max: number, minutes: number) {
  const windowMs = minutes * 60 * 1000;
  const attempts = new Map<string, number[]>();

  // Attempts of this key that are still inside the window
  const recent = (key: string) => (attempts.get(key) ?? []).filter((time) => Date.now() - time < windowMs);

  return {
    isBlocked: (key: string) => recent(key).length >= max,
    count(key: string) {
      // Forget keys without recent attempts now and then, so the map stays small
      if (attempts.size > 10_000) {
        for (const old of attempts.keys()) if (recent(old).length === 0) attempts.delete(old);
      }
      attempts.set(key, [...recent(key), Date.now()]);
    },
    reset: (key: string) => attempts.delete(key),
  };
}
