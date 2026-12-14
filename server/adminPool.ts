import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export type KeyStatus = 'active' | 'exhausted' | 'invalid';

export interface StoredCustomKey {
  id: string;
  label: string;
  encryptedKey: string;
  iv: string;
  tag: string;
  maskedKey: string;
  status: KeyStatus;
  enabled: boolean;
  usageCount: number;
  failCount: number;
  lastError?: string;
  lastUsedAt?: number;
  createdAt: number;
}

export interface PublicKeyInfo {
  id: string;
  label: string;
  maskedKey: string;
  source: 'env' | 'custom';
  status: KeyStatus;
  enabled: boolean;
  usageCount: number;
  failCount: number;
  lastError?: string;
  lastUsedAt?: number;
}

interface AdminCredentialRecord {
  username: string;
  saltHex: string;
  hashHex: string;
  createdAt: number;
}

interface PersistedState {
  admin: AdminCredentialRecord | null;
  customKeys: StoredCustomKey[];
  envKeyState: {
    status: KeyStatus;
    enabled: boolean;
    usageCount: number;
    failCount: number;
    lastError?: string;
    lastUsedAt?: number;
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'studio-state.json');
const MASTER_KEY_FILE = path.join(DATA_DIR, 'master.key');
const ENV_KEY_ID = '__env_primary__';

const runtimeSessionSecret =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const clientCache = new Map<string, GoogleGenAI>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function getEncryptionKey(): Buffer {
  const envSecret =
    process.env.KEY_ENCRYPTION_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return crypto.scryptSync(envSecret, 'ttvbd-keypool-salt', 32);
  }
  ensureDataDir();
  if (fs.existsSync(MASTER_KEY_FILE)) {
    const hex = fs.readFileSync(MASTER_KEY_FILE, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      return Buffer.from(hex, 'hex');
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_FILE, key.toString('hex'), { mode: 0o600 });
  return key;
}

function encryptSecret(plaintext: string): {
  encryptedKey: string;
  iv: string;
  tag: string;
} {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encryptedKey: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

function decryptSecret(record: {
  encryptedKey: string;
  iv: string;
  tag: string;
}): string | null {
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(record.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(record.encryptedKey, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

function defaultState(): PersistedState {
  return {
    admin: null,
    customKeys: [],
    envKeyState: {
      status: 'active',
      enabled: true,
      usageCount: 0,
      failCount: 0,
    },
  };
}

let state: PersistedState = loadState();

function loadState(): PersistedState {
  try {
    if (!fs.existsSync(STATE_FILE)) return defaultState();
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      admin: parsed.admin || null,
      customKeys: Array.isArray(parsed.customKeys) ? parsed.customKeys : [],
      envKeyState: parsed.envKeyState || defaultState().envKeyState,
    };
  } catch {
    return defaultState();
  }
}

function saveState(): void {
  ensureDataDir();
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function safeEqualText(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

export function needsAdminSetup(): boolean {
  if (isEnvAdminConfigured()) return false;
  return state.admin === null;
}

export function claimAdminCredentials(
  username: string,
  password: string
): { ok: true; token: string; username: string } | { ok: false; status: number; error: string } {
  if (!needsAdminSetup()) {
    return { ok: false, status: 409, error: 'Admin account is already configured.' };
  }
  const cleanUser = username.trim();
  if (cleanUser.length < 3 || cleanUser.length > 40) {
    return { ok: false, status: 400, error: 'Username must be between 3 and 40 characters.' };
  }
  if (password.length < 4 || password.length > 128) {
    return { ok: false, status: 400, error: 'Password must be between 4 and 128 characters.' };
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPassword(password, saltHex);
  state.admin = {
    username: cleanUser,
    saltHex,
    hashHex,
    createdAt: Date.now(),
  };
  saveState();

  return {
    ok: true,
    token: issueSessionToken(cleanUser),
    username: cleanUser,
  };
}

export function verifyAdminLogin(
  username: string,
  password: string
): { ok: true; token: string; username: string } | { ok: false; status: number; error: string } {
  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    return { ok: false, status: 400, error: 'Username and password are required.' };
  }

  if (isEnvAdminConfigured()) {
    const expectedUser = (process.env.ADMIN_USERNAME || 'admin').trim();
    const expectedPass = process.env.ADMIN_PASSWORD!.trim();
    if (safeEqualText(cleanUser, expectedUser) && safeEqualText(password, expectedPass)) {
      return {
        ok: true,
        token: issueSessionToken(cleanUser),
        username: cleanUser,
      };
    }
    return { ok: false, status: 401, error: 'Invalid username or password.' };
  }

  if (!state.admin) {
    return { ok: false, status: 409, error: 'Admin setup has not been completed yet.' };
  }

  const candidateHash = hashPassword(password, state.admin.saltHex);
  if (
    safeEqualText(cleanUser, state.admin.username) &&
    safeEqualText(candidateHash, state.admin.hashHex)
  ) {
    return {
      ok: true,
      token: issueSessionToken(cleanUser),
      username: cleanUser,
    };
  }

  return { ok: false, status: 401, error: 'Invalid username or password.' };
}

export function issueSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      exp: Date.now() + 8 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', runtimeSessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', runtimeSessionSecret)
    .update(payload)
    .digest('base64url');

  if (!safeEqualText(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { sub?: string; exp?: number };
    if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return decoded.sub;
  } catch {
    return null;
  }
}

export function listPublicKeys(): PublicKeyInfo[] {
  const list: PublicKeyInfo[] = [];
  const envKey = process.env.GEMINI_API_KEY?.trim();

  if (envKey) {
    list.push({
      id: ENV_KEY_ID,
      label: 'System Environment Key',
      maskedKey: maskApiKey(envKey),
      source: 'env',
      status: state.envKeyState.status,
      enabled: state.envKeyState.enabled,
      usageCount: state.envKeyState.usageCount,
      failCount: state.envKeyState.failCount,
      lastError: state.envKeyState.lastError,
      lastUsedAt: state.envKeyState.lastUsedAt,
    });
  }

  for (const item of state.customKeys) {
    list.push({
      id: item.id,
      label: item.label,
      maskedKey: item.maskedKey,
      source: 'custom',
      status: item.status,
      enabled: item.enabled,
      usageCount: item.usageCount,
      failCount: item.failCount,
      lastError: item.lastError,
      lastUsedAt: item.lastUsedAt,
    });
  }

  return list;
}

export function addCustomApiKey(label: string, rawKey: string): PublicKeyInfo {
  const cleanKey = rawKey.trim();
  const cleanLabel = label.trim() || `API Key ${state.customKeys.length + 1}`;
  const { encryptedKey, iv, tag } = encryptSecret(cleanKey);

  const record: StoredCustomKey = {
    id: `key_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    label: cleanLabel,
    encryptedKey,
    iv,
    tag,
    maskedKey: maskApiKey(cleanKey),
    status: 'active',
    enabled: true,
    usageCount: 0,
    failCount: 0,
    createdAt: Date.now(),
  };

  state.customKeys.push(record);
  saveState();

  return {
    id: record.id,
    label: record.label,
    maskedKey: record.maskedKey,
    source: 'custom',
    status: record.status,
    enabled: record.enabled,
    usageCount: record.usageCount,
    failCount: record.failCount,
  };
}

export function toggleKeyEnabled(id: string, enabled: boolean): boolean {
  if (id === ENV_KEY_ID) {
    state.envKeyState.enabled = enabled;
    saveState();
    return true;
  }
  const found = state.customKeys.find((k) => k.id === id);
  if (!found) return false;
  found.enabled = enabled;
  saveState();
  return true;
}

export function resetKeyStatus(id: string): boolean {
  if (id === ENV_KEY_ID) {
    state.envKeyState.status = 'active';
    state.envKeyState.lastError = undefined;
    saveState();
    return true;
  }
  const found = state.customKeys.find((k) => k.id === id);
  if (!found) return false;
  found.status = 'active';
  found.lastError = undefined;
  saveState();
  return true;
}

export function moveCustomKeyUp(id: string): boolean {
  const idx = state.customKeys.findIndex((k) => k.id === id);
  if (idx <= 0) return false;
  const temp = state.customKeys[idx - 1];
  state.customKeys[idx - 1] = state.customKeys[idx];
  state.customKeys[idx] = temp;
  saveState();
  return true;
}

export function deleteCustomKey(id: string): boolean {
  const idx = state.customKeys.findIndex((k) => k.id === id);
  if (idx === -1) return false;
  state.customKeys.splice(idx, 1);
  saveState();
  return true;
}

export interface KeyCandidate {
  id: string;
  label: string;
  apiKey: string;
}

function getActiveCandidates(): KeyCandidate[] {
  const candidates: KeyCandidate[] = [];
  const envKey = process.env.GEMINI_API_KEY?.trim();

  if (envKey && state.envKeyState.enabled && state.envKeyState.status === 'active') {
    candidates.push({
      id: ENV_KEY_ID,
      label: 'System Environment Key',
      apiKey: envKey,
    });
  }

  for (const item of state.customKeys) {
    if (!item.enabled || item.status !== 'active') continue;
    const decrypted = decryptSecret(item);
    if (decrypted) {
      candidates.push({
        id: item.id,
        label: item.label,
        apiKey: decrypted,
      });
    }
  }

  return candidates;
}

function getClientForKey(apiKey: string): GoogleGenAI {
  const existing = clientCache.get(apiKey);
  if (existing) return existing;
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  clientCache.set(apiKey, client);
  return client;
}

function recordKeySuccess(id: string): void {
  if (id === ENV_KEY_ID) {
    state.envKeyState.usageCount += 1;
    state.envKeyState.lastUsedAt = Date.now();
    state.envKeyState.lastError = undefined;
    saveState();
    return;
  }
  const found = state.customKeys.find((k) => k.id === id);
  if (found) {
    found.usageCount += 1;
    found.lastUsedAt = Date.now();
    found.lastError = undefined;
    saveState();
  }
}

function classifyFailure(err: unknown): {
  shouldFailover: boolean;
  newStatus: KeyStatus;
  statusCode: number;
  message: string;
} {
  const errorObj = err as {
    status?: number;
    message?: string;
    error?: { message?: string; code?: number };
  };
  const message =
    errorObj?.error?.message ||
    errorObj?.message ||
    'Speech generation failed.';
  const statusCode = Number(errorObj?.status || errorObj?.error?.code) || 500;
  const lower = message.toLowerCase();

  if (
    statusCode === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('billing')
  ) {
    return {
      shouldFailover: true,
      newStatus: 'exhausted',
      statusCode: 429,
      message: 'API credit/quota exhausted.',
    };
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('api key expired')
  ) {
    return {
      shouldFailover: true,
      newStatus: 'invalid',
      statusCode: 403,
      message: 'API key invalid or unauthorized.',
    };
  }

  return {
    shouldFailover: false,
    newStatus: 'active',
    statusCode: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    message,
  };
}

function recordKeyFailure(id: string, status: KeyStatus, message: string): void {
  if (id === ENV_KEY_ID) {
    state.envKeyState.status = status;
    state.envKeyState.failCount += 1;
    state.envKeyState.lastError = message;
    saveState();
    return;
  }
  const found = state.customKeys.find((k) => k.id === id);
  if (found) {
    found.status = status;
    found.failCount += 1;
    found.lastError = message;
    saveState();
  }
}

export async function executeWithFailover<T>(
  runner: (ttsAi: GoogleGenAI) => Promise<T>
): Promise<{ result: T; keyId: string; keyLabel: string }> {
  const candidates = getActiveCandidates();
  if (candidates.length === 0) {
    const err = new Error(
      'No active API keys are available. Add or reset a key in the Admin Panel or Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  let lastError: unknown = null;

  for (const candidate of candidates) {
    const client = getClientForKey(candidate.apiKey);
    try {
      const result = await runner(client);
      recordKeySuccess(candidate.id);
      return { result, keyId: candidate.id, keyLabel: candidate.label };
    } catch (err) {
      lastError = err;
      const classification = classifyFailure(err);
      if (classification.shouldFailover) {
        recordKeyFailure(candidate.id, classification.newStatus, classification.message);
        continue;
      }
      const nonKeyErr = new Error(classification.message) as Error & { status?: number };
      nonKeyErr.status = classification.statusCode;
      throw nonKeyErr;
    }
  }

  const finalInfo = classifyFailure(lastError);
  const exhaustedErr = new Error(
    `All active API keys ran out of credit or failed (${finalInfo.message}). Add a new key in the Admin Panel.`
  ) as Error & { status?: number };
  exhaustedErr.status = finalInfo.statusCode;
  throw exhaustedErr;
}

export async function verifySingleKeyById(
  id: string
): Promise<{ ok: boolean; status: KeyStatus; message: string }> {
  let apiKey: string | null = null;
  if (id === ENV_KEY_ID) {
    apiKey = process.env.GEMINI_API_KEY?.trim() || null;
  } else {
    const found = state.customKeys.find((k) => k.id === id);
    if (found) apiKey = decryptSecret(found);
  }

  if (!apiKey) {
    return { ok: false, status: 'invalid', message: 'Key not found.' };
  }

  const client = getClientForKey(apiKey);
  try {
    await client.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [{ role: 'user', parts: [{ text: 'হ্যালো' }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });
    if (id === ENV_KEY_ID) {
      state.envKeyState.status = 'active';
      state.envKeyState.lastError = undefined;
      saveState();
    } else {
      const found = state.customKeys.find((k) => k.id === id);
      if (found) {
        found.status = 'active';
        found.lastError = undefined;
        saveState();
      }
    }
    return { ok: true, status: 'active', message: 'Key verified and ready.' };
  } catch (err) {
    const info = classifyFailure(err);
    recordKeyFailure(id, info.newStatus, info.message);
    return { ok: false, status: info.newStatus, message: info.message };
  }
}
