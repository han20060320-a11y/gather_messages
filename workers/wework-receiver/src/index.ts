/**
 * 企业微信消息接收 Worker
 *
 * GET  /callback — URL 验证（企业微信配置回调时的握手）
 * POST /callback — 接收加密消息，解密后写入 KV
 *
 * KV 键格式: wework:messages:YYYY-MM-DD
 * KV 值: messages.md 格式的 Markdown 段落（可追加）
 */

import type { Env, WeworkCallbackQuery, WeworkEncryptedXML } from './types';
import {
  verifySignature,
  decrypt,
  parseDecryptedPlain,
} from './crypto';
import { parseXmlToMessage, formatSegment, segmentToMarkdown } from './parser';

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET') {
      return handleVerification(url, env);
    }

    if (request.method === 'POST') {
      return handleMessage(request, env, ctx);
    }

    return new Response('Method not allowed', { status: 405 });
  },
};

/** GET: URL 验证握手 */
async function handleVerification(url: URL, env: Env): Promise<Response> {
  const params = extractQueryParams(url);

  if (!params.echostr) {
    return new Response('Missing echostr', { status: 400 });
  }

  const valid = await verifySignature(
    env.WEWORK_TOKEN,
    params.timestamp,
    params.nonce,
    params.echostr,
    params.msg_signature,
  );

  if (!valid) {
    return new Response('Signature verification failed', { status: 403 });
  }

  try {
    const plain = await decrypt(env.WEWORK_ENCODING_AES_KEY, params.echostr);
    const { message } = parseDecryptedPlain(plain);
    return new Response(message, {
      headers: { 'Content-Type': 'text/plain' },
    });
  } catch (err) {
    console.error('Decrypt echostr failed:', err);
    return new Response('Decrypt failed', { status: 500 });
  }
}

/** POST: 接收并存储消息 */
async function handleMessage(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const params = extractQueryParams(url);

  let body: string;
  try {
    body = await request.text();
  } catch {
    return new Response('Bad request body', { status: 400 });
  }

  // 解析加密信封
  const encrypted = parseEncryptedXML(body);
  if (!encrypted) {
    return new Response('Invalid XML envelope', { status: 400 });
  }

  // 验证签名
  const signatureValid = await verifySignature(
    env.WEWORK_TOKEN,
    params.timestamp,
    params.nonce,
    encrypted.Encrypt,
    params.msg_signature,
  );
  if (!signatureValid) {
    return new Response('Signature verification failed', { status: 403 });
  }

  // 解密消息
  let messageXML: string;
  try {
    const plain = await decrypt(env.WEWORK_ENCODING_AES_KEY, encrypted.Encrypt);
    const parsed = parseDecryptedPlain(plain);
    // 校验 CorpID
    if (parsed.corpId !== env.WEWORK_CORP_ID) {
      console.error(
        `CorpID mismatch: expected ${env.WEWORK_CORP_ID}, got ${parsed.corpId}`,
      );
      return new Response('CorpID mismatch', { status: 403 });
    }
    messageXML = parsed.message;
  } catch (err) {
    console.error('Decrypt message failed:', err);
    return new Response('Decrypt failed', { status: 500 });
  }

  // 解析消息
  const message = parseXmlToMessage(messageXML);

  // 跳过系统事件
  if (message.MsgType === 'event') {
    return new Response('success', {
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  // 格式化为 messages.md 段落
  const ignorePrefix = env.WEWORK_IGNORE_PREFIX || '#ignore';
  const segment = formatSegment(message, '', ignorePrefix);

  if (segment.ignore) {
    // 被标记忽略的消息也存储（保留完整记录），但标记 [ignore]
  }

  const markdown = segmentToMarkdown(segment);
  const kvKey = `wework:messages:${segment.date}`;

  // 追加到 KV
  ctx.waitUntil(appendToKV(env, kvKey, markdown));

  // 必须在 5 秒内返回 "success"，否则企业微信会重试
  return new Response('success', {
    headers: { 'Content-Type': 'text/plain' },
  });
}

/** 追加内容到 KV */
async function appendToKV(
  env: Env,
  key: string,
  content: string,
): Promise<void> {
  try {
    const existing = await env.WEWORK_MESSAGES.get(key);
    const newValue = existing ? existing + content : content;
    await env.WEWORK_MESSAGES.put(key, newValue);
  } catch (err) {
    console.error(`KV append failed for key ${key}:`, err);
  }
}

/** 解析加密 XML 信封 */
function parseEncryptedXML(xml: string): WeworkEncryptedXML | null {
  const toUser = extractTag(xml, 'ToUserName');
  const agentId = extractTag(xml, 'AgentID');
  const encrypt = extractTag(xml, 'Encrypt');

  if (!encrypt) return null;

  return {
    ToUserName: toUser,
    AgentID: agentId,
    Encrypt: encrypt,
  };
}

/** 轻量 XML 标签提取 */
function extractTag(xml: string, tag: string): string {
  const cdataRe = new RegExp(
    `<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`,
    'i',
  );
  const cdataMatch = xml.match(cdataRe);
  if (cdataMatch) return cdataMatch[1];
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
  const match = xml.match(re);
  return match ? match[1] : '';
}

/** 从 URL 提取查询参数 */
function extractQueryParams(url: URL): WeworkCallbackQuery {
  return {
    msg_signature: url.searchParams.get('msg_signature') || '',
    timestamp: url.searchParams.get('timestamp') || '',
    nonce: url.searchParams.get('nonce') || '',
    echostr: url.searchParams.get('echostr') || '',
  };
}
