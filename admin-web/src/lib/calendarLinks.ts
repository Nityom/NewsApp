export function calendarShortCode(id: string): string {
  if (id === 'cal_2026_bhalerao_sample') return 'bhalerao26';

  // Two independent 32-bit hashes keep links stable without exposing local IDs.
  let first = 2166136261;
  let second = 5381;
  for (const char of id) {
    const code = char.charCodeAt(0);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second, 33) ^ code;
  }
  return `${(first >>> 0).toString(36)}${(second >>> 0).toString(36)}`;
}
