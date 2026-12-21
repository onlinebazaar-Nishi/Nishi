import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
// Always display the device/browser Gmail account chooser on sign-in
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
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
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

const inFlightSyncs = new Map<string, Promise<void>>();
const syncedUids = new Set<string>();

export async function syncGoogleUserProfile(user: User, force = false): Promise<void> {
  if (!user.uid || !user.email || !user.emailVerified) return;

  if (!force && syncedUids.has(user.uid)) return;

  const existingPromise = inFlightSyncs.get(user.uid);
  if (existingPromise) {
    await existingPromise;
    return;
  }

  const task = (async () => {
    const cleanName = (user.displayName?.trim() || user.email!.split('@')[0] || 'User').slice(0, 80);
    const cleanPhoto =
      user.photoURL && /^https:\/\//i.test(user.photoURL) ? user.photoURL.slice(0, 500) : '';

    const profilePath = `users/${user.uid}`;
    const profileRef = doc(db, 'users', user.uid);

    let profileExists = false;
    try {
      const snap = await getDoc(profileRef);
      profileExists = snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }

    if (!profileExists) {
      try {
        await setDoc(profileRef, {
          uid: user.uid,
          displayName: cleanName,
          ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
          ageVerified: true,
          defaultHideNameOnPayment: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, profilePath);
      }
    } else {
      try {
        await updateDoc(profileRef, {
          displayName: cleanName,
          ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, profilePath);
      }
    }

    const privatePath = `users/${user.uid}/private/info`;
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    let privateExists = false;
    try {
      const privSnap = await getDoc(privateRef);
      privateExists = privSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, privatePath);
    }

    if (!privateExists) {
      try {
        await setDoc(privateRef, {
          uid: user.uid,
          email: user.email!.slice(0, 160),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, privatePath);
      }
    } else {
      try {
        await updateDoc(privateRef, {
          email: user.email!.slice(0, 160),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, privatePath);
      }
    }

    syncedUids.add(user.uid);
  })();

  inFlightSyncs.set(user.uid, task);
  try {
    await task;
  } finally {
    inFlightSyncs.delete(user.uid);
  }
}

export function clearSyncedUid(uid?: string): void {
  if (uid) {
    syncedUids.delete(uid);
  } else {
    syncedUids.clear();
  }
}
