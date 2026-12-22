import { GoogleAuthProvider } from "firebase/auth";
import { Firestore } from "firebase/firestore";
import { app as mainApp, auth as mainAuth, db as mainDb, firebaseConfig as mainFirebaseConfig } from "../../services/firebase";

/**
 * Shared Firebase configuration backed by the main app project (records-2eedd, database "(default)").
 * Using the unified app instance prevents cross-project Firestore permission errors when saving exams.
 */
export const firebaseConfig = mainFirebaseConfig;
export const app = mainApp;
export const auth = mainAuth;
export const db: Firestore = mainDb;

// Google Sign-In Provider
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: "select_account",
});

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(errInfo.error);
}
