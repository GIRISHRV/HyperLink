import sodium from "libsodium-wrappers-sumo";

/**
 * Generate a random salt for key derivation.
 * Uses libsodium's randombytes_buf if available, with a cryptographically secure fallback.
 */
export function generateSalt(): Uint8Array {
  try {
    return sodium.randombytes_buf(16); // sodium.crypto_pwhash_SALTBYTES = 16
  } catch {
    return globalThis.crypto.getRandomValues(new Uint8Array(16));
  }
}

/**
 * Generate a random 24-byte nonce for libsodium crypto_secretbox.
 * Uses libsodium's randombytes_buf if available, with a cryptographically secure fallback.
 */
export function generateIV(): Uint8Array {
  try {
    return sodium.randombytes_buf(24); // sodium.crypto_secretbox_NONCEBYTES = 24
  } catch {
    return globalThis.crypto.getRandomValues(new Uint8Array(24));
  }
}

/**
 * Derive an Argon2id key from a password and salt using libsodium crypto_pwhash.
 */
export async function deriveKey(password: string, salt: Uint8Array): Promise<Uint8Array> {
  await sodium.ready;
  return sodium.crypto_pwhash(
    32, // sodium.crypto_secretbox_KEYBYTES = 32
    password,
    salt,
    sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );
}

/**
 * Alias for backward compatibility and explicit architectural layout.
 */
export const deriveSharedKey = deriveKey;

/**
 * Encrypt a chunk of data using libsodium crypto_secretbox_easy.
 * Prepends the 24-byte nonce (and optional 16-byte salt) to the ciphertext.
 *
 * NOTE: The salt must be prepended to the ciphertext and stored alongside it for decryption.
 * Output format: [Salt (16 bytes, if provided) | Nonce (24 bytes) | Ciphertext (N + 16 bytes)]
 */
export async function encryptChunk(
  data: ArrayBuffer,
  key: Uint8Array,
  salt?: Uint8Array
): Promise<ArrayBuffer> {
  await sodium.ready;
  const nonce = generateIV(); // 24 bytes
  const ciphertext = sodium.crypto_secretbox_easy(new Uint8Array(data), nonce, key);

  const saltLength = salt ? salt.byteLength : 0;
  const result = new Uint8Array(saltLength + nonce.byteLength + ciphertext.byteLength);

  if (salt) {
    result.set(salt, 0);
  }
  result.set(nonce, saltLength);
  result.set(ciphertext, saltLength + nonce.byteLength);

  return result.buffer as ArrayBuffer;
}

/**
 * Decrypt a chunk of data using libsodium crypto_secretbox_open_easy.
 * Expects input format: [Salt (16 bytes, if salt is provided) | Nonce (24 bytes) | Ciphertext...]
 */
export async function decryptChunk(
  data: ArrayBuffer,
  key: Uint8Array,
  salt?: Uint8Array
): Promise<ArrayBuffer> {
  await sodium.ready;
  const dataView = new Uint8Array(data);

  const saltLength = salt ? 16 : 0;
  const nonceLength = 24; // sodium.crypto_secretbox_NONCEBYTES

  const nonce = dataView.slice(saltLength, saltLength + nonceLength);
  const ciphertext = dataView.slice(saltLength + nonceLength);

  try {
    const decrypted = sodium.crypto_secretbox_open_easy(ciphertext, nonce, key);
    return decrypted.buffer as ArrayBuffer;
  } catch {
    throw new Error("DECRYPTION_FAILED");
  }
}

/**
 * Helper to convert Uint8Array to Base64 (for sending salt in JSON)
 */
export function arrayBufferToBase64(buffer: Uint8Array): string {
  try {
    return sodium.to_base64(buffer);
  } catch {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes.at(i) ?? 0);
    }
    return globalThis.btoa(binary);
  }
}

/**
 * Helper to convert Base64 to Uint8Array (for receiving salt)
 */
export function base64ToArrayBuffer(base64: string): Uint8Array {
  try {
    return sodium.from_base64(base64);
  } catch {
    const binary_string = globalThis.atob(base64);
    const len = binary_string.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      Object.assign(bytes, { [i]: binary_string.charCodeAt(i) });
    }
    return bytes;
  }
}
