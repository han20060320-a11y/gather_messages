/**
 * 企业微信消息加解密
 *
 * 算法规范: https://developer.work.weixin.qq.com/document/path/90968
 * - 签名: SHA1(sort(token, timestamp, nonce, msg_encrypt))
 * - 加密: AES-256-CBC + PKCS7 padding
 * - 明文格式: 16字节随机 + 4字节大端长度 + 消息体 + CorpID
 *
 * 使用 Web Crypto API (Worker runtime 原生可用)，零外部依赖。
 */

const PKCS7_BLOCK_SIZE = 32; // AES-256 块大小

function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i);
  }
  return arr;
}

function uint8ToBase64(arr: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < arr.length; i++) {
    bin += String.fromCharCode(arr[i]);
  }
  return btoa(bin);
}

function stringToUint8(str: string): Uint8Array {
  const encoder = new TextEncoder();
  return encoder.encode(str);
}

function uint8ToString(arr: Uint8Array): string {
  const decoder = new TextDecoder();
  return decoder.decode(arr);
}

/** 解析 EncodingAESKey (Base64, 43字符) → AES 密钥 (32字节) */
function decodeAESKey(encodingAESKey: string): Uint8Array {
  // EncodingAESKey 是 43 字符的 Base64，实际需要补一个 "=" 凑成 44 字符
  const key = encodingAESKey + '=';
  return base64ToUint8(key);
}

/** 移除 PKCS7 填充 */
function pkcs7Unpad(data: Uint8Array): Uint8Array {
  const padLen = data[data.length - 1];
  if (padLen < 1 || padLen > PKCS7_BLOCK_SIZE) {
    throw new Error(`Invalid PKCS7 padding length: ${padLen}`);
  }
  return data.slice(0, data.length - padLen);
}

/** 添加 PKCS7 填充 (用于加密回包，可选) */
function pkcs7Pad(data: Uint8Array): Uint8Array {
  const padLen = PKCS7_BLOCK_SIZE - (data.length % PKCS7_BLOCK_SIZE);
  const padded = new Uint8Array(data.length + padLen);
  padded.set(data);
  padded.fill(padLen, data.length);
  return padded;
}

/**
 * 验证企业微信回调签名
 * 签名算法: SHA1(sort(token, timestamp, nonce, msg_encrypt))
 */
export async function verifySignature(
  token: string,
  timestamp: string,
  nonce: string,
  msgEncrypt: string,
  msgSignature: string,
): Promise<boolean> {
  const sorted = [token, timestamp, nonce, msgEncrypt].sort().join('');
  const hashBuffer = await crypto.subtle.digest(
    'SHA-1',
    stringToUint8(sorted),
  );
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hashHex === msgSignature.toLowerCase();
}

/**
 * AES-256-CBC 解密
 * @param encodingAESKey 43字符的EncodingAESKey
 * @param ciphertext Base64编码的密文
 * @returns 解密后的明文 Uint8Array
 */
export async function decrypt(
  encodingAESKey: string,
  ciphertext: string,
): Promise<Uint8Array> {
  const aesKey = decodeAESKey(encodingAESKey);
  const iv = aesKey.slice(0, 16); // IV 是密钥的前 16 字节

  const key = await crypto.subtle.importKey(
    'raw',
    aesKey,
    { name: 'AES-CBC', length: 256 },
    false,
    ['decrypt', 'encrypt'],
  );

  const cipherData = base64ToUint8(ciphertext);

  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv },
    key,
    cipherData,
  );

  return pkcs7Unpad(new Uint8Array(plainBuffer));
}

/**
 * AES-256-CBC 加密 (用于回复消息，可选)
 */
export async function encrypt(
  encodingAESKey: string,
  corpId: string,
  plaintext: string,
): Promise<string> {
  const aesKey = decodeAESKey(encodingAESKey);
  const iv = aesKey.slice(0, 16);

  const key = await crypto.subtle.importKey(
    'raw',
    aesKey,
    { name: 'AES-CBC', length: 256 },
    false,
    ['encrypt'],
  );

  // 构造明文：16字节随机 + 4字节大端长度 + 消息体 + CorpID
  const random = crypto.getRandomValues(new Uint8Array(16));
  const msgBytes = stringToUint8(plaintext);
  const msgLen = new Uint8Array(4);
  const len = msgBytes.length;
  msgLen[0] = (len >> 24) & 0xff;
  msgLen[1] = (len >> 16) & 0xff;
  msgLen[2] = (len >> 8) & 0xff;
  msgLen[3] = len & 0xff;
  const corpBytes = stringToUint8(corpId);

  const plain = new Uint8Array(
    16 + 4 + msgBytes.length + corpBytes.length,
  );
  plain.set(random, 0);
  plain.set(msgLen, 16);
  plain.set(msgBytes, 20);
  plain.set(corpBytes, 20 + msgBytes.length);

  const padded = pkcs7Pad(plain);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv },
    key,
    padded,
  );

  return uint8ToBase64(new Uint8Array(cipherBuffer));
}

/**
 * 解密企业微信回调消息体
 * 返回格式: 16字节随机 + 4字节大端长度 + 消息XML + CorpID
 */
export function parseDecryptedPlain(plain: Uint8Array): {
  message: string;
  corpId: string;
} {
  const msgLen =
    (plain[16] << 24) | (plain[17] << 16) | (plain[18] << 8) | plain[19];
  const msgBytes = plain.slice(20, 20 + msgLen);
  const corpBytes = plain.slice(20 + msgLen);
  return {
    message: uint8ToString(msgBytes),
    corpId: uint8ToString(corpBytes),
  };
}

/**
 * 计算 SHA1 签名
 */
export async function sha1(data: string): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-1', stringToUint8(data));
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
