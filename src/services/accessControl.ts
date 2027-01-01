import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  addDoc,
} from 'firebase/firestore';
import {
  db,
  auth,
  saveTeacherSettings,
  saveTeacherSession,
  getStoredTeacherSession,
} from './firebase';
import {
  SUPER_ADMIN_EMAIL,
  normalizeEmail,
  isSuperAdminEmail,
  updateActiveWorkspaceMeta,
  getWorkspaceState,
} from './workspaceContext';
import type { AllowedUserRecord, ActivityLogEntry, PlatformRole } from '../types';

const ALLOWED_USERS_COL = 'allowedUsers';
const ACTIVITY_LOGS_COL = 'activityLogs';

/**
 * Compress an uploaded profile image/logo into a crisp small square JPEG data URL
 * so it persists cleanly in Firestore documents (< 80 KB) and renders fast everywhere.
 */
export async function compressProfileImage(file: File, maxSize = 256): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذرت قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('تعذر تحميل الصورة المختارة.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ratio = Math.min(1, maxSize / Math.max(img.width, img.height));
          const targetW = Math.max(1, Math.round(img.width * ratio));
          const targetH = Math.max(1, Math.round(img.height * ratio));
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('تعذر تجهيز الصورة.'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const out = canvas.toDataURL('image/jpeg', 0.84);
          resolve(out);
        } catch {
          reject(new Error('تعذر ضغط الصورة المختارة.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Record an activity log entry for teachers & admins ONLY.
 * Super Admin's activity is strictly NEVER logged or exposed to anyone.
 */
export async function logUserActivity(params: {
  action: string;
  details: string;
  targetWorkspace?: string;
}): Promise<void> {
  try {
    const stored = getStoredTeacherSession();
    const email = normalizeEmail(auth.currentUser?.email || stored?.email);
    if (!email || isSuperAdminEmail(email)) {
      // Strictly never record Super Admin's activity
      return;
    }
    const role: 'teacher' | 'admin' =
      stored?.role === 'admin' ? 'admin' : 'teacher';
    const name = stored?.displayName || auth.currentUser?.displayName || email;

    await addDoc(collection(db, ACTIVITY_LOGS_COL), {
      actorEmail: email,
      actorName: name.slice(0, 120),
      actorRole: role,
      action: params.action.slice(0, 80),
      details: params.details.slice(0, 400),
      ...(params.targetWorkspace
        ? { targetWorkspace: normalizeEmail(params.targetWorkspace) }
        : {}),
      timestamp: new Date().toISOString(),
    });
  } catch {
    // Non-blocking audit log
  }
}

/**
 * Subscribe to the allowed users directory.
 * - Super Admin sees ALL teachers & admins (Super Admin himself is never in allowedUsers).
 * - Admin sees ONLY users where role == 'teacher' (enforced both in query AND Firestore rules!).
 */
export function subscribeAllowedUsers(
  viewerRole: PlatformRole,
  onUpdate: (users: AllowedUserRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (viewerRole === 'teacher') {
    onUpdate([]);
    return () => {};
  }

  const colRef = collection(db, ALLOWED_USERS_COL);
  const q =
    viewerRole === 'super_admin'
      ? colRef
      : query(colRef, where('role', '==', 'teacher'));

  return onSnapshot(
    q,
    (snap) => {
      const items: AllowedUserRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        const email = normalizeEmail(d?.email || docSnap.id);
        // Absolute safeguard: never expose Super Admin in directory
        if (!email || isSuperAdminEmail(email)) return;
        // Admins strictly see teachers only
        if (viewerRole === 'admin' && d?.role !== 'teacher') return;
        items.push({
          email,
          displayName: String(d?.displayName || email.split('@')[0]),
          photoURL: d?.photoURL ? String(d.photoURL) : '',
          subject: d?.subject ? String(d.subject) : '',
          role: d?.role === 'admin' ? 'admin' : 'teacher',
          active: d?.active !== false,
          notes: d?.notes ? String(d.notes) : '',
          uid: d?.uid ? String(d.uid) : undefined,
          createdAt: String(d?.createdAt || ''),
          updatedAt: String(d?.updatedAt || ''),
          lastLoginAt: d?.lastLoginAt ? String(d.lastLoginAt) : undefined,
        });
      });

      items.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      onUpdate(items);
    },
    (err) => {
      console.warn('Allowed users subscription notice:', err.message);
      onError?.(err);
    }
  );
}

export async function getAllowedUsersList(viewerRole: PlatformRole): Promise<AllowedUserRecord[]> {
  if (viewerRole === 'teacher') return [];
  const colRef = collection(db, ALLOWED_USERS_COL);
  const q =
    viewerRole === 'super_admin'
      ? colRef
      : query(colRef, where('role', '==', 'teacher'));
  const snap = await getDocs(q);
  const items: AllowedUserRecord[] = [];
  snap.forEach((docSnap) => {
    const d = docSnap.data() as any;
    const email = normalizeEmail(d?.email || docSnap.id);
    if (!email || isSuperAdminEmail(email)) return;
    if (viewerRole === 'admin' && d?.role !== 'teacher') return;
    items.push({
      email,
      displayName: String(d?.displayName || email.split('@')[0]),
      photoURL: d?.photoURL ? String(d.photoURL) : '',
      subject: d?.subject ? String(d.subject) : '',
      role: d?.role === 'admin' ? 'admin' : 'teacher',
      active: d?.active !== false,
      notes: d?.notes ? String(d.notes) : '',
      uid: d?.uid ? String(d.uid) : undefined,
      createdAt: String(d?.createdAt || ''),
      updatedAt: String(d?.updatedAt || ''),
      lastLoginAt: d?.lastLoginAt ? String(d.lastLoginAt) : undefined,
    });
  });
  return items;
}

/**
 * Super Admin ONLY: Add a new approved teacher or admin Gmail account.
 */
export async function addAllowedUser(input: {
  email: string;
  displayName: string;
  role: 'teacher' | 'admin';
  subject?: string;
  notes?: string;
}): Promise<AllowedUserRecord> {
  const cleanEmail = normalizeEmail(input.email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('يرجى إدخال بريد إلكتروني (Gmail) صحيح.');
  }
  if (isSuperAdminEmail(cleanEmail)) {
    throw new Error('لا يمكن إضافة حساب السوبر أدمن إلى قائمة المستخدمين.');
  }
  const now = new Date().toISOString();
  const record: AllowedUserRecord = {
    email: cleanEmail,
    displayName: (input.displayName || '').trim() || cleanEmail.split('@')[0],
    role: input.role === 'admin' ? 'admin' : 'teacher',
    active: true,
    subject: (input.subject || '').trim(),
    notes: (input.notes || '').trim(),
    photoURL: '',
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(doc(db, ALLOWED_USERS_COL, cleanEmail), record);
  return record;
}

/**
 * Super Admin ONLY: Update role, active status, display name, subject, or notes for an approved user.
 */
export async function updateAllowedUser(
  targetEmail: string,
  patch: Partial<Pick<AllowedUserRecord, 'displayName' | 'role' | 'active' | 'subject' | 'notes' | 'photoURL'>>
): Promise<void> {
  const cleanEmail = normalizeEmail(targetEmail);
  if (!cleanEmail || isSuperAdminEmail(cleanEmail)) {
    throw new Error('غير مسموح بتعديل حساب السوبر أدمن.');
  }
  const safePatch: Record<string, any> = {
    updatedAt: new Date().toISOString(),
  };
  if (patch.displayName !== undefined) safePatch.displayName = patch.displayName.trim();
  if (patch.role !== undefined) safePatch.role = patch.role === 'admin' ? 'admin' : 'teacher';
  if (patch.active !== undefined) safePatch.active = Boolean(patch.active);
  if (patch.subject !== undefined) safePatch.subject = patch.subject.trim();
  if (patch.notes !== undefined) safePatch.notes = patch.notes.trim();
  if (patch.photoURL !== undefined) safePatch.photoURL = patch.photoURL;

  await updateDoc(doc(db, ALLOWED_USERS_COL, cleanEmail), safePatch);
}

/**
 * Super Admin ONLY: Remove a user from the allowlist (their workspace data remains archived or can be cleared separately).
 */
export async function deleteAllowedUser(targetEmail: string): Promise<void> {
  const cleanEmail = normalizeEmail(targetEmail);
  if (!cleanEmail || isSuperAdminEmail(cleanEmail)) {
    throw new Error('لا يمكن حذف حساب السوبر أدمن.');
  }
  await deleteDoc(doc(db, ALLOWED_USERS_COL, cleanEmail));
}

/**
 * Update the currently logged-in user's own profile (display name, photo/logo, default subject).
 * - Teachers/Admins: updates `allowedUsers/{myEmail}` AND their active workspace `settings/teacher`.
 * - Super Admin: updates ONLY his private workspace `settings/teacher` (never touches `allowedUsers`).
 */
export async function updateOwnUserProfile(input: {
  displayName: string;
  photoURL?: string;
  subject?: string;
}): Promise<void> {
  const stored = getStoredTeacherSession();
  const myEmail = normalizeEmail(auth.currentUser?.email || stored?.email);
  if (!myEmail) {
    throw new Error('يجب تسجيل الدخول أولاً.');
  }

  const cleanName = input.displayName.trim();
  if (!cleanName) {
    throw new Error('يرجى إدخال الاسم.');
  }
  const cleanPhoto = input.photoURL !== undefined ? input.photoURL : stored?.photoURL || '';
  const cleanSubject = input.subject !== undefined ? input.subject.trim() : stored?.subject || '';

  // Update non-super-admin profile in allowedUsers directory
  if (!isSuperAdminEmail(myEmail)) {
    await updateDoc(doc(db, ALLOWED_USERS_COL, myEmail), {
      displayName: cleanName.slice(0, 100),
      photoURL: cleanPhoto,
      subject: cleanSubject.slice(0, 80),
      updatedAt: new Date().toISOString(),
    });
  } else {
    try {
      localStorage.setItem(
        `records_sa_profile_${myEmail}`,
        JSON.stringify({
          displayName: cleanName,
          photoURL: cleanPhoto,
          subject: cleanSubject,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  // Update local session cache immediately
  saveTeacherSession({
    uid: auth.currentUser?.uid || stored?.uid || myEmail,
    email: myEmail,
    displayName: cleanName,
    photoURL: cleanPhoto || null,
    role: isSuperAdminEmail(myEmail) ? 'super_admin' : stored?.role || 'teacher',
    subject: cleanSubject,
  });

  // If currently inside own workspace, also sync teacherName, customLogoUrl & defaultSubject in settings
  const ws = getWorkspaceState();
  if ((ws.ownerEmail === myEmail || (isSuperAdminEmail(myEmail) && isSuperAdminEmail(ws.ownerEmail))) && !ws.readOnly) {
    updateActiveWorkspaceMeta({
      ownerName: cleanName,
      ownerPhotoURL: cleanPhoto,
      ownerSubject: cleanSubject,
    });
    await saveTeacherSettings({
      teacherName: cleanName,
      customLogoUrl: cleanPhoto,
      ...(cleanSubject ? { defaultSubject: cleanSubject } : {}),
    });
  }

  if (!isSuperAdminEmail(myEmail)) {
    void logUserActivity({
      action: 'profile_updated',
      details: `قام بتحديث بيانات الملف الشخصي (${cleanName})`,
    });
  }
}

/**
 * Super Admin ONLY: Subscribe to teachers & admins activity logs.
 * Super Admin's own activity is strictly excluded.
 */
export function subscribeActivityLogs(
  viewerRole: PlatformRole,
  onUpdate: (logs: ActivityLogEntry[]) => void
): () => void {
  if (viewerRole !== 'super_admin') {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, ACTIVITY_LOGS_COL),
    orderBy('timestamp', 'desc'),
    limit(150)
  );

  return onSnapshot(
    q,
    (snap) => {
      const entries: ActivityLogEntry[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        const actorEmail = normalizeEmail(d?.actorEmail);
        if (!actorEmail || isSuperAdminEmail(actorEmail)) return;
        entries.push({
          id: docSnap.id,
          actorEmail,
          actorName: String(d?.actorName || actorEmail),
          actorRole: d?.actorRole === 'admin' ? 'admin' : 'teacher',
          action: String(d?.action || ''),
          details: String(d?.details || ''),
          targetWorkspace: d?.targetWorkspace ? String(d.targetWorkspace) : undefined,
          timestamp: String(d?.timestamp || ''),
        });
      });
      onUpdate(entries);
    },
    (err) => {
      console.warn('Activity logs listener notice:', err.message);
    }
  );
}

/**
 * Fetch a single user's profile from Firestore (used when switching workspaces).
 */
export async function fetchAllowedUserByEmail(email: string): Promise<AllowedUserRecord | null> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || isSuperAdminEmail(cleanEmail)) return null;
  const snap = await getDoc(doc(db, ALLOWED_USERS_COL, cleanEmail));
  if (!snap.exists()) return null;
  const d = snap.data() as any;
  return {
    email: cleanEmail,
    displayName: String(d?.displayName || cleanEmail.split('@')[0]),
    photoURL: d?.photoURL ? String(d.photoURL) : '',
    subject: d?.subject ? String(d.subject) : '',
    role: d?.role === 'admin' ? 'admin' : 'teacher',
    active: d?.active !== false,
    notes: d?.notes ? String(d.notes) : '',
    uid: d?.uid ? String(d.uid) : undefined,
    createdAt: String(d?.createdAt || ''),
    updatedAt: String(d?.updatedAt || ''),
    lastLoginAt: d?.lastLoginAt ? String(d.lastLoginAt) : undefined,
  };
}
