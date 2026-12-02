import type { CircuitNode, CircuitWire, SavedCircuit } from '../types/circuit';
import {
  MAX_IMPORT_BYTES,
  parseSafeCircuitJson,
  sanitizeJsonValue,
  SavedCircuitSchema,
} from './security';

const DB_NAME = 'nexgate-vault-db';
const DB_VERSION = 2;
const STORE_NAME = 'circuits';
const AUTOSAVE_STORE_NAME = 'autosave';
const AUTOSAVE_KEY = 'latest-recovery';
const FALLBACK_STORAGE_KEY = 'nexgate.vault.circuits.v1';
const FALLBACK_AUTOSAVE_KEY = 'nexgate.autosave.recovery.v1';

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(AUTOSAVE_STORE_NAME)) {
        db.createObjectStore(AUTOSAVE_STORE_NAME, { keyPath: 'slot' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB error'));
  });
}

function readFallbackVault(): SavedCircuit[] {
  try {
    const raw = window.localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = sanitizeJsonValue(JSON.parse(raw));
    if (!Array.isArray(parsed)) return [];
    const valid: SavedCircuit[] = [];
    for (const item of parsed) {
      const check = SavedCircuitSchema.safeParse(item);
      if (check.success) valid.push(check.data as SavedCircuit);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeFallbackVault(circuits: SavedCircuit[]): void {
  try {
    window.localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(circuits));
  } catch {
    // Ignore quota errors in restricted environments
  }
}

export async function listVaultCircuits(): Promise<SavedCircuit[]> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as SavedCircuit[]).sort((a, b) =>
          b.updatedAt.localeCompare(a.updatedAt),
        );
        resolve(items);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return readFallbackVault().sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }
}

export async function saveVaultCircuit(circuit: SavedCircuit): Promise<SavedCircuit> {
  const clean = sanitizeJsonValue(circuit);
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(clean);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
    return clean;
  } catch {
    const list = readFallbackVault().filter((c) => c.id !== clean.id);
    list.unshift(clean);
    writeFallbackVault(list);
    return clean;
  }
}

export async function renameVaultCircuit(
  id: string,
  nextName: string,
): Promise<SavedCircuit | null> {
  const trimmed = nextName.trim().slice(0, 80);
  if (!trimmed) return null;

  const existing = (await listVaultCircuits()).find((c) => c.id === id);
  if (!existing) return null;

  const updated: SavedCircuit = {
    ...existing,
    name: trimmed,
    updatedAt: new Date().toISOString(),
  };
  return saveVaultCircuit(updated);
}

export async function deleteVaultCircuit(id: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    const next = readFallbackVault().filter((c) => c.id !== id);
    writeFallbackVault(next);
  }
}

export function buildSavedCircuitSnapshot(
  name: string,
  nodes: CircuitNode[],
  wires: CircuitWire[],
  existingId?: string,
  createdAt?: string,
): SavedCircuit {
  const now = new Date().toISOString();
  const id =
    existingId ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `ckt_${crypto.randomUUID().slice(0, 8)}`
      : `ckt_${Math.random().toString(36).slice(2, 10)}`);

  return {
    id,
    name: name.trim().slice(0, 80) || 'untitled-circuit',
    schemaVersion: 1,
    createdAt: createdAt ?? now,
    updatedAt: now,
    nodes: nodes.map((n) => ({
      ...n,
      pins: n.pins.map((p) => ({ ...p })),
      state: undefined,
    })),
    wires: wires.map((w) => ({
      ...w,
      waypoints: w.waypoints?.map((pt) => ({ ...pt })),
      value: undefined,
    })),
  };
}

export function downloadCircuitJsonFile(circuit: SavedCircuit): void {
  const json = JSON.stringify(circuit, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const safeBase = circuit.name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'circuit';
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeBase}.nexgate.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export async function importCircuitJsonFile(
  file: File,
): Promise<{ ok: true; circuit: SavedCircuit } | { ok: false; error: string }> {
  if (file.size > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Import rejected: file exceeds ${MAX_IMPORT_BYTES / (1024 * 1024)} MB limit.`,
    };
  }
  const text = await file.text();
  return parseSafeCircuitJson(text, file.size);
}

/**
 * Persists a sanitized 15-second crash-recovery snapshot into IndexedDB
 * (with localStorage fallback) so accidental refreshes never lose work.
 */
export async function saveCrashRecoverySnapshot(
  circuit: SavedCircuit,
): Promise<void> {
  const clean = sanitizeJsonValue(circuit);
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      const req = store.put({ slot: AUTOSAVE_KEY, circuit: clean });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    try {
      window.localStorage.setItem(FALLBACK_AUTOSAVE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota issues in restricted browsers
    }
  }
}

export async function loadCrashRecoverySnapshot(): Promise<SavedCircuit | null> {
  try {
    const db = await openVaultDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      const req = store.get(AUTOSAVE_KEY);
      req.onsuccess = () => {
        const row = req.result as { circuit?: unknown } | undefined;
        resolve(row?.circuit ?? null);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
    if (!raw) return null;
    const check = SavedCircuitSchema.safeParse(sanitizeJsonValue(raw));
    return check.success ? (check.data as SavedCircuit) : null;
  } catch {
    try {
      const raw = window.localStorage.getItem(FALLBACK_AUTOSAVE_KEY);
      if (!raw) return null;
      const check = SavedCircuitSchema.safeParse(sanitizeJsonValue(JSON.parse(raw)));
      return check.success ? (check.data as SavedCircuit) : null;
    } catch {
      return null;
    }
  }
}

export async function clearCrashRecoverySnapshot(): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      const req = store.delete(AUTOSAVE_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore IndexedDB cleanup errors
  }
  try {
    window.localStorage.removeItem(FALLBACK_AUTOSAVE_KEY);
  } catch {
    // Ignore localStorage cleanup errors
  }
}
