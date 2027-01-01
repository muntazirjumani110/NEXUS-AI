/** Signup demographic fields (demo only). Keep DOB private and never infer gender from photo. */
export const GENDER_OPTIONS = Object.freeze(['Male', 'Female', 'Other', 'Prefer not to say']);

// DOB must be an actual YYYY-MM-DD date, not in the future or before 1900.
// Demo validation happens in-browser; a production API must validate again server-side.
export function validDateOfBirth(value, today = new Date().toLocaleDateString('en-CA')) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const actual = new Date(Date.UTC(year, month - 1, day));
  return actual.getUTCFullYear() === year && actual.getUTCMonth() + 1 === month &&
    actual.getUTCDate() === day && value <= today;
}
