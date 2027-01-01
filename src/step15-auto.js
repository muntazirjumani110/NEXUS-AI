/** Step 15: local adult-volunteer demonstration only. No liveness, no calibration.
 * This helper checks repeated strict matching evidence; it cannot authenticate a real pupil.
 */
export const AUTO_DISTANCE_LIMIT = 0.23;  // Stricter than manual candidate 0.30; NOT a statistical probability.
export const AUTO_MIN_SAMPLES = 2;
export const AUTO_STREAK_TARGET = 2;
export const AUTO_STREAK_WINDOW_MS = 12000;
export const AUTO_MIN_SCAN_SEPARATION_MS = 900;

export function nextAutoEvidence(previous, result, studentId, now = Date.now()) {
  const blank = { studentId: null, count: 0, seenAt: 0 };
  if (!studentId || result?.status !== 'candidate_for_staff_review')
    return { ...blank, state: 'review', reason: 'Unknown or ambiguous face' };
  const distance = Number(result.distance);
  const sampleCount = Number(result.sample_count);
  if (result.distance == null || result.sample_count == null ||
      !Number.isFinite(distance) || distance < 0 || distance > AUTO_DISTANCE_LIMIT ||
      !Number.isInteger(sampleCount) || sampleCount < AUTO_MIN_SAMPLES)
    return { ...blank, state: 'review', reason: 'Weak match or not enough enrollment samples' };
  const gap = now - Number(previous?.seenAt || 0);
  const same = previous?.studentId === studentId && gap >= 0 && gap <= AUTO_STREAK_WINDOW_MS;
  // Accidental duplicate callbacks don't count as independent camera observations.
  if (same && gap < AUTO_MIN_SCAN_SEPARATION_MS)
    return { ...previous, state: 'checking' };
  const count = same ? Math.min(AUTO_STREAK_TARGET, previous.count + 1) : 1;
  return { studentId, count, seenAt: now, state: count >= AUTO_STREAK_TARGET ? 'ready' : 'checking' };
}
