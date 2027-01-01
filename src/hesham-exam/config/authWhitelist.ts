import {
  isSuperAdminEmail,
  normalizeEmail,
} from "../../services/workspaceContext";

/**
 * Dynamic authorization check backed by the main platform session
 * (Super Admin + Firestore `allowedUsers` allowlist).
 */
export function isEmailWhitelisted(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false;
  const clean = normalizeEmail(email);
  if (isSuperAdminEmail(clean)) return true;
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem("mmh_verified_teacher_session");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return (
      Boolean(parsed?.isVerifiedTeacher) &&
      normalizeEmail(parsed?.email) === clean
    );
  } catch {
    return false;
  }
}
