/** The backend's password policy: 8-72 characters, a letter and a number, letters, numbers and @$!%*#?& only. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8 || pw.length > 72) return "Use 8 to 72 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use at least one letter and one number.";
  if (!/^[A-Za-z\d@$!%*#?&]+$/.test(pw)) return "Use only letters, numbers and @$!%*#?&.";
  return null;
}
