import crypto from 'node:crypto';
import type { AuthAccountSpec, AuthUser, UserRole } from './types.ts';

export const AUTH_ACCOUNTS: readonly AuthAccountSpec[] = [
  { username: 'Maestro', role: 'master', branch: null, envVar: 'AUTH_PASS_MAESTRO' },
  { username: 'AV_inv', role: 'guest', branch: 'AV', envVar: 'AUTH_PASS_AV_INV' },
  { username: 'FB_inv', role: 'guest', branch: 'FB', envVar: 'AUTH_PASS_FB_INV' },
  { username: 'SM_inv', role: 'guest', branch: 'SM', envVar: 'AUTH_PASS_SM_INV' },
  { username: 'ST_inv', role: 'guest', branch: 'ST', envVar: 'AUTH_PASS_ST_INV' },
  { username: 'GT_inv', role: 'guest', branch: 'GT', envVar: 'AUTH_PASS_GT_INV' },
  { username: 'EX_inv', role: 'guest', branch: 'EX', envVar: 'AUTH_PASS_EX_INV' },
  { username: 'SP_inv', role: 'guest', branch: 'SP', envVar: 'AUTH_PASS_SP_INV' },
  { username: 'TE_inv', role: 'guest', branch: 'TE', envVar: 'AUTH_PASS_TE_INV' },
] as const;

interface StoredPasswordHash {
  saltHex: string;
  hashHex: string;
}

interface AuthGlobalState {
  sessionSecret: Buffer;
  claimedHashes: Map<string, StoredPasswordHash>;
  setupClaimed: boolean;
}

const g = globalThis as unknown as { __invAuthState?: AuthGlobalState };
if (!g.__invAuthState) {
  const envSecret = (process.env.AUTH_SESSION_SECRET || '').trim();
  g.__invAuthState = {
    sessionSecret: envSecret
      ? crypto.createHash('sha256').update(envSecret, 'utf8').digest()
      : crypto.randomBytes(32),
    claimedHashes: new Map<string, StoredPasswordHash>(),
    setupClaimed: false,
  };
}
const authState = g.__invAuthState;

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function getSessionSecret(): Buffer {
  const envSecret = (process.env.AUTH_SESSION_SECRET || '').trim();
  if (envSecret) {
    return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
  }
  return authState.sessionSecret;
}

export function findAccountSpec(rawUsername: string): AuthAccountSpec | null {
  const clean = rawUsername.trim().toLowerCase();
  if (!clean) return null;
  return AUTH_ACCOUNTS.find((a) => a.username.toLowerCase() === clean) ?? null;
}

function getEnvPassword(spec: AuthAccountSpec): string {
  const val = process.env[spec.envVar];
  return typeof val === 'string' ? val.trim() : '';
}

function hashPasswordScrypt(password: string): StoredPasswordHash {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex'),
  };
}

function verifyPasswordScrypt(password: string, stored: StoredPasswordHash): boolean {
  const salt = Buffer.from(stored.saltHex, 'hex');
  const expected = Buffer.from(stored.hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function verifyConstantTimeString(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function isInitialSetupRequired(): boolean {
  const maestroSpec = AUTH_ACCOUNTS[0];
  if (getEnvPassword(maestroSpec)) return false;
  if (authState.setupClaimed || authState.claimedHashes.has(maestroSpec.username)) return false;
  return true;
}

export function claimInitialPasswords(input: {
  maestroPassword: string;
  guestPasswords?: Record<string, string>;
}): AuthUser {
  if (!isInitialSetupRequired()) {
    throw new Error('La configuración inicial ya fue completada o está definida en variables de entorno.');
  }

  const masterPass = input.maestroPassword.trim();
  if (masterPass.length < 4 || masterPass.length > 128) {
    throw new Error('La contraseña de Maestro debe tener entre 4 y 128 caracteres.');
  }

  const maestroSpec = AUTH_ACCOUNTS[0];
  authState.claimedHashes.set(maestroSpec.username, hashPasswordScrypt(masterPass));

  if (input.guestPasswords && typeof input.guestPasswords === 'object') {
    for (const spec of AUTH_ACCOUNTS) {
      if (spec.role !== 'guest') continue;
      if (getEnvPassword(spec)) continue;
      const raw = input.guestPasswords[spec.username];
      if (typeof raw === 'string' && raw.trim().length >= 4 && raw.trim().length <= 128) {
        authState.claimedHashes.set(spec.username, hashPasswordScrypt(raw.trim()));
      }
    }
  }

  authState.setupClaimed = true;
  return {
    username: maestroSpec.username,
    role: maestroSpec.role,
    branch: maestroSpec.branch,
  };
}

export function authenticateUser(rawUsername: string, rawPassword: string): AuthUser | null {
  const spec = findAccountSpec(rawUsername);
  if (!spec) return null;

  const password = rawPassword.trim();
  if (!password || password.length > 128) return null;

  const envPass = getEnvPassword(spec);
  if (envPass) {
    if (!verifyConstantTimeString(password, envPass)) return null;
    return { username: spec.username, role: spec.role, branch: spec.branch };
  }

  const claimed = authState.claimedHashes.get(spec.username);
  if (claimed && verifyPasswordScrypt(password, claimed)) {
    return { username: spec.username, role: spec.role, branch: spec.branch };
  }

  return null;
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    u: user.username,
    r: user.role,
    b: user.branch,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(authHeader: string | undefined): AuthUser | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return null;

  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      u?: string;
      r?: UserRole;
      b?: string | null;
      exp?: number;
    };
    if (!parsed.u || !parsed.exp || Date.now() > parsed.exp) return null;
    const spec = findAccountSpec(parsed.u);
    if (!spec) return null;
    return {
      username: spec.username,
      role: spec.role,
      branch: spec.branch,
    };
  } catch {
    return null;
  }
}

export function getPublicAccountList(): Array<{
  username: string;
  role: UserRole;
  branch: string | null;
  configured: boolean;
}> {
  return AUTH_ACCOUNTS.map((spec) => ({
    username: spec.username,
    role: spec.role,
    branch: spec.branch,
    configured: Boolean(getEnvPassword(spec) || authState.claimedHashes.has(spec.username)),
  }));
}
