/**
 * Multi-tenant workspace & identity context for Records platform.
 *
 * Super Admin (mr.mohamed.hesham93@gmail.com) keeps his existing root Firestore
 * collections untouched. Every other approved teacher/admin operates strictly
 * inside `workspaces/{normalizedEmail}/{collectionName}`.
 */

export const SUPER_ADMIN_EMAIL = 'mr.mohamed.hesham93@gmail.com';
export const SUPER_ADMIN_EMAILS = [
  'mr.mohamed.hesham93@gmail.com',
  'mohammedhesham872@gmail.com',
];

export type UserRole = 'super_admin' | 'admin' | 'teacher';

export interface PlatformUserProfile {
  email: string;
  displayName: string;
  photoURL?: string;
  subject?: string;
  role: UserRole;
  active: boolean;
  notes?: string;
  uid?: string;
  createdAt?: string;
  updatedAt?: string;
  lastLoginAt?: string;
}

export function normalizeEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isSuperAdminEmail(email?: string | null): boolean {
  const clean = normalizeEmail(email);
  return SUPER_ADMIN_EMAILS.includes(clean);
}

interface WorkspaceState {
  ownerEmail: string;
  ownerName: string;
  ownerPhotoURL: string;
  ownerSubject: string;
  readOnly: boolean;
  isImpersonating: boolean;
}

let currentState: WorkspaceState = {
  ownerEmail: '',
  ownerName: '',
  ownerPhotoURL: '',
  ownerSubject: '',
  readOnly: false,
  isImpersonating: false,
};

const listeners = new Set<(state: WorkspaceState) => void>();

function emit(): void {
  const snapshot = { ...currentState };
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore listener error
    }
  });
}

export function subscribeWorkspaceContext(cb: (state: WorkspaceState) => void): () => void {
  listeners.add(cb);
  cb({ ...currentState });
  return () => {
    listeners.delete(cb);
  };
}

export function getWorkspaceState(): WorkspaceState {
  return { ...currentState };
}

export function getActiveWorkspaceEmail(): string {
  return currentState.ownerEmail;
}

export function isActiveWorkspaceSuperAdminRoot(): boolean {
  return currentState.ownerEmail === SUPER_ADMIN_EMAIL;
}

export function isActiveWorkspaceReadOnly(): boolean {
  return currentState.readOnly;
}

export function assertWorkspaceWritable(actionLabel?: string): void {
  if (currentState.readOnly) {
    throw new Error(
      actionLabel
        ? `وضع الاطلاع فقط — لا يمكنك تنفيذ (${actionLabel}) في صفحة هذا المدرس.`
        : 'وضع الاطلاع فقط — حساب المشرف يتيح استعراض صفحات المدرسين دون التعديل.'
    );
  }
}

export function setActiveWorkspace(next: {
  ownerEmail: string;
  ownerName?: string;
  ownerPhotoURL?: string;
  ownerSubject?: string;
  readOnly?: boolean;
  isImpersonating?: boolean;
}): void {
  const cleanEmail = normalizeEmail(next.ownerEmail);
  currentState = {
    ownerEmail: cleanEmail,
    ownerName: next.ownerName || '',
    ownerPhotoURL: next.ownerPhotoURL || '',
    ownerSubject: next.ownerSubject || '',
    readOnly: Boolean(next.readOnly),
    isImpersonating: Boolean(next.isImpersonating),
  };
  emit();
}

export function updateActiveWorkspaceMeta(patch: {
  ownerName?: string;
  ownerPhotoURL?: string;
  ownerSubject?: string;
}): void {
  currentState = {
    ...currentState,
    ...(patch.ownerName !== undefined ? { ownerName: patch.ownerName } : {}),
    ...(patch.ownerPhotoURL !== undefined ? { ownerPhotoURL: patch.ownerPhotoURL } : {}),
    ...(patch.ownerSubject !== undefined ? { ownerSubject: patch.ownerSubject } : {}),
  };
  emit();
}

export function resetActiveWorkspace(): void {
  currentState = {
    ownerEmail: '',
    ownerName: '',
    ownerPhotoURL: '',
    ownerSubject: '',
    readOnly: false,
    isImpersonating: false,
  };
  emit();
}

/**
 * Namespaces localStorage cache keys per workspace so different teachers
 * (or Super Admin inspecting a teacher's page) never see each other's cached records.
 */
export function wsCacheKey(baseKey: string): string {
  const email = currentState.ownerEmail;
  if (!email) {
    return `${baseKey}__ws__none`;
  }
  if (email === SUPER_ADMIN_EMAIL) {
    // Preserve Super Admin's existing localStorage cache keys
    return baseKey;
  }
  return `${baseKey}__ws__${email}`;
}

/**
 * Clears all cached records belonging to a specific workspace key (optional helper on sign-out).
 */
export function isRootWorkspaceActive(): boolean {
  return currentState.ownerEmail === SUPER_ADMIN_EMAIL;
}
