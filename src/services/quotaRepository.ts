import { User } from 'firebase/auth';
import {
  Unsubscribe,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import { BLUEPRINT_LIMITS, QuotaTrack, TRACK_ORDER, TrackId } from '../types/quota';
import { createDefaultTracks, sanitizeQuotaTrack } from '../utils/quotaLogic';
import { debugLog } from '../utils/debugLog';

function sanitizeDisplayName(user: User): string {
  const raw = (user.displayName || user.email?.split('@')[0] || 'Google-Konto').trim();
  return raw.slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) || 'Google-Konto';
}

function sanitizeEmail(user: User): string {
  const raw = (user.email || 'user@example.com').trim();
  return raw.slice(0, BLUEPRINT_LIMITS.EMAIL_MAX);
}

/**
 * Ensures the signed-in user's profile and all 4 quota track documents exist in Firestore.
 * Uses a single atomic batch write when initializing a new account so Master Gate
 * `existsAfter(/users/{uid})` rules pass cleanly.
 */
export async function ensureUserWorkspace(
  user: User,
  seedTracks?: Record<TrackId, QuotaTrack>,
): Promise<{ browserAlertsEnabled: boolean }> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const quotasPath = `users/${uid}/quotas`;
  const startedAt = performance.now();

  debugLog.log('debug', 'firestore', 'Prüfe Benutzer-Workspace in Firestore', {
    userPath,
    quotasPath,
    emailVerified: user.emailVerified,
  });

  let userSnap;
  try {
    userSnap = await getDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  let existingQuotasSnap;
  try {
    const q = query(collection(db, quotasPath), where('ownerId', '==', uid), limit(10));
    existingQuotasSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, quotasPath);
  }

  const existingIds = new Set(existingQuotasSnap.docs.map((d) => d.id));
  const defaults = seedTracks ?? createDefaultTracks(Date.now());
  const missingIds = TRACK_ORDER.filter((id) => !existingIds.has(id));

  const browserAlertsEnabled = userSnap.exists()
    ? Boolean(userSnap.data().browserAlertsEnabled)
    : false;

  if (!userSnap.exists() || missingIds.length > 0) {
    const batch = writeBatch(db);
    const now = Date.now();

    if (!userSnap.exists()) {
      batch.set(doc(db, 'users', uid), {
        ownerId: uid,
        displayName: sanitizeDisplayName(user),
        email: sanitizeEmail(user),
        browserAlertsEnabled: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const trackId of missingIds) {
      const sanitized = sanitizeQuotaTrack(defaults[trackId], now);
      batch.set(doc(db, 'users', uid, 'quotas', trackId), {
        ownerId: uid,
        trackId: sanitized.trackId,
        planLabel: sanitized.planLabel,
        remaining5h: sanitized.remaining5h,
        warnThreshold5h: sanitized.warnThreshold5h,
        alertEnabled5h: sanitized.alertEnabled5h,
        resetAt5h: sanitized.resetAt5h,
        remaining7d: sanitized.remaining7d,
        warnThreshold7d: sanitized.warnThreshold7d,
        alertEnabled7d: sanitized.alertEnabled7d,
        resetAt7d: sanitized.resetAt7d,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      debugLog.log('info', 'firestore', 'Workspace initialisiert (Batch-Write)', {
        createdProfile: !userSnap.exists(),
        createdTracks: missingIds,
        durationMs: Math.round(performance.now() - startedAt),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, quotasPath);
    }
  } else {
    debugLog.log('info', 'firestore', 'Bestehender Workspace geladen', {
      existingTrackCount: existingIds.size,
      browserAlertsEnabled,
      durationMs: Math.round(performance.now() - startedAt),
    });
  }

  return { browserAlertsEnabled };
}

/**
 * Subscribes to the user's 4 quota documents in real time (`limit(10)` scoped by ownerId).
 */
export function subscribeUserQuotas(
  uid: string,
  onData: (tracks: Record<TrackId, QuotaTrack>) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const quotasPath = `users/${uid}/quotas`;
  const q = query(collection(db, quotasPath), where('ownerId', '==', uid), limit(10));

  debugLog.log('debug', 'firestore', 'Echtzeit-Listener für Kontingente gestartet', {
    path: quotasPath,
    limit: 10,
  });

  return onSnapshot(
    q,
    (snapshot) => {
      debugLog.log('debug', 'firestore', `Snapshot empfangen (${snapshot.size} Dokumente)`, {
        path: quotasPath,
        docCount: snapshot.size,
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });

      if (snapshot.empty) return;
      const now = Date.now();
      const base = createDefaultTracks(now);
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        const trackId = docSnap.id as TrackId;
        if (!TRACK_ORDER.includes(trackId)) continue;
        base[trackId] = sanitizeQuotaTrack(
          {
            trackId,
            planLabel: typeof data.planLabel === 'string' ? data.planLabel : base[trackId].planLabel,
            remaining5h: typeof data.remaining5h === 'number' ? data.remaining5h : base[trackId].remaining5h,
            warnThreshold5h:
              typeof data.warnThreshold5h === 'number' ? data.warnThreshold5h : base[trackId].warnThreshold5h,
            alertEnabled5h:
              typeof data.alertEnabled5h === 'boolean' ? data.alertEnabled5h : base[trackId].alertEnabled5h,
            resetAt5h: typeof data.resetAt5h === 'number' ? data.resetAt5h : base[trackId].resetAt5h,
            remaining7d: typeof data.remaining7d === 'number' ? data.remaining7d : base[trackId].remaining7d,
            warnThreshold7d:
              typeof data.warnThreshold7d === 'number' ? data.warnThreshold7d : base[trackId].warnThreshold7d,
            alertEnabled7d:
              typeof data.alertEnabled7d === 'boolean' ? data.alertEnabled7d : base[trackId].alertEnabled7d,
            resetAt7d: typeof data.resetAt7d === 'number' ? data.resetAt7d : base[trackId].resetAt7d,
          },
          now,
        );
      }
      onData(base);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, quotasPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

/**
 * Persists a sanitized partial or full update for a single quota track document.
 */
export async function saveQuotaTrack(uid: string, track: QuotaTrack): Promise<void> {
  const sanitized = sanitizeQuotaTrack(track, Date.now());
  const docPath = `users/${uid}/quotas/${sanitized.trackId}`;
  const startedAt = performance.now();
  try {
    await updateDoc(doc(db, 'users', uid, 'quotas', sanitized.trackId), {
      planLabel: sanitized.planLabel,
      remaining5h: sanitized.remaining5h,
      warnThreshold5h: sanitized.warnThreshold5h,
      alertEnabled5h: sanitized.alertEnabled5h,
      resetAt5h: sanitized.resetAt5h,
      remaining7d: sanitized.remaining7d,
      warnThreshold7d: sanitized.warnThreshold7d,
      alertEnabled7d: sanitized.alertEnabled7d,
      resetAt7d: sanitized.resetAt7d,
      updatedAt: serverTimestamp(),
    });
    debugLog.log('info', 'firestore', `Kontingent gespeichert (${sanitized.trackId})`, {
      path: docPath,
      durationMs: Math.round(performance.now() - startedAt),
      remaining5h: sanitized.remaining5h,
      warnThreshold5h: sanitized.warnThreshold5h,
      remaining7d: sanitized.remaining7d,
      warnThreshold7d: sanitized.warnThreshold7d,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

/**
 * Updates the user's browser notification preference in `/users/{uid}`.
 */
export async function saveBrowserAlertPreference(
  uid: string,
  enabled: boolean,
): Promise<void> {
  const userPath = `users/${uid}`;
  const startedAt = performance.now();
  try {
    await updateDoc(doc(db, 'users', uid), {
      browserAlertsEnabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    });
    debugLog.log('info', 'firestore', 'Benachrichtigungs-Einstellung gespeichert', {
      path: userPath,
      browserAlertsEnabled: Boolean(enabled),
      durationMs: Math.round(performance.now() - startedAt),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}
