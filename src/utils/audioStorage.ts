import type { GeneratedClip, VoiceId } from '../types/tts';

const DB_NAME = 'svara_studio_db';
const STORE_NAME = 'clips';
const SAMPLE_STORE_NAME = 'voice_samples';
const DB_VERSION = 4;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (db.objectStoreNames.contains(SAMPLE_STORE_NAME)) {
        db.deleteObjectStore(SAMPLE_STORE_NAME);
      }
      db.createObjectStore(SAMPLE_STORE_NAME, { keyPath: 'voiceId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadClipsFromDb(): Promise<GeneratedClip[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as GeneratedClip[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveClipToDb(clip: GeneratedClip): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(clip);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function deleteClipFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors gracefully
  }
}

export async function loadVoiceSampleFromDb(voiceId: VoiceId): Promise<string | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SAMPLE_STORE_NAME, 'readonly');
      const store = tx.objectStore(SAMPLE_STORE_NAME);
      const req = store.get(voiceId);
      req.onsuccess = () => {
        const record = req.result as { voiceId: VoiceId; audioBase64: string } | undefined;
        resolve(record?.audioBase64 || null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveVoiceSampleToDb(voiceId: VoiceId, audioBase64: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAMPLE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SAMPLE_STORE_NAME);
      store.put({ voiceId, audioBase64 });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors gracefully
  }
}

export function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function computeWavMetrics(wavBytes: Uint8Array): {
  durationSec: number;
  peakDb: number;
} {
  const dataOffset = 44;
  if (wavBytes.byteLength <= dataOffset + 2) {
    return { durationSec: 0, peakDb: -60 };
  }
  const pcmBytes = wavBytes.byteLength - dataOffset;
  const durationSec = Math.max(0.2, pcmBytes / 48000);
  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const totalSamples = Math.floor(pcmBytes / 2);
  const step = Math.max(1, Math.floor(totalSamples / 4000));

  let maxSample = 0;
  for (let s = 0; s < totalSamples; s += step) {
    const offset = dataOffset + s * 2;
    if (offset + 1 < wavBytes.byteLength) {
      const amp = Math.abs(view.getInt16(offset, true)) / 32768;
      if (amp > maxSample) maxSample = amp;
    }
  }

  const peakDb = maxSample > 0.0001 ? Math.max(-60, Math.min(0, 20 * Math.log10(maxSample))) : -60;
  return { durationSec, peakDb: Number(peakDb.toFixed(1)) };
}

export function base64ToWavUrl(base64: string): {
  url: string;
  byteSize: number;
  estimatedDurationSec: number;
  peakDb: number;
} {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes], { type: 'audio/wav' });
  const url = URL.createObjectURL(blob);
  const { durationSec, peakDb } = computeWavMetrics(bytes);
  return {
    url,
    byteSize: bytes.byteLength,
    estimatedDurationSec: durationSec,
    peakDb,
  };
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function countWords(text: string): number {
  const stripped = text.replace(/<[^>]+>|\|[^|]+\|/g, ' ').trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).length;
}

export function estimateSpokenDurationSec(text: string): number {
  const words = countWords(text);
  if (words === 0) return 0;
  // ~135 WPM average studio narration pace
  return Math.max(1, Math.round((words / 135) * 60));
}
