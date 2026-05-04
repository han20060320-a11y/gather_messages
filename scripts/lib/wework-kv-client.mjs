/**
 * Cloudflare KV API 客户端 — 用于读取企业微信消息
 *
 * 需要环境变量:
 *   CF_API_TOKEN     — Cloudflare API Token (需要有 Workers KV Storage 的读权限)
 *   CF_ACCOUNT_ID    — Cloudflare 账户 ID
 *   CF_KV_NAMESPACE_ID — KV 命名空间 ID
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** 从 .env 文件加载环境变量 */
function loadEnv() {
  const envPath = resolve(__dirname, '..', '..', '.env');
  if (existsSync(envPath)) {
    const content = readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  }
}

loadEnv();

const API_BASE = 'https://api.cloudflare.com/client/v4';

function getRequiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `缺少必需的环境变量: ${name}。请在 .env 文件中配置或通过命令行设置。`,
    );
  }
  return value;
}

/**
 * 列出指定前缀的 KV 键
 * @returns {Promise<string[]>}
 */
export async function listKVKeys(prefix = 'wework:messages:') {
  const token = getRequiredEnv('CF_API_TOKEN');
  const accountId = getRequiredEnv('CF_ACCOUNT_ID');
  const namespaceId = getRequiredEnv('CF_KV_NAMESPACE_ID');

  const url = `${API_BASE}/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/keys?prefix=${encodeURIComponent(prefix)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`KV list 失败 (${res.status}): ${body}`);
  }

  const data = await res.json();
  return (data.result || []).map((k) => k.name);
}

/**
 * 读取 KV 中指定键的值
 * @param {string} key
 * @returns {Promise<string|null>}
 */
export async function readKVValue(key) {
  const token = getRequiredEnv('CF_API_TOKEN');
  const accountId = getRequiredEnv('CF_ACCOUNT_ID');
  const namespaceId = getRequiredEnv('CF_KV_NAMESPACE_ID');

  const url = `${API_BASE}/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${encodeURIComponent(key)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 404) return null;

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`KV read 失败 (${res.status}): ${body}`);
  }

  return res.text();
}

/**
 * 删除 KV 中指定键
 * @param {string} key
 */
export async function deleteKVKey(key) {
  const token = getRequiredEnv('CF_API_TOKEN');
  const accountId = getRequiredEnv('CF_ACCOUNT_ID');
  const namespaceId = getRequiredEnv('CF_KV_NAMESPACE_ID');

  const url = `${API_BASE}/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${encodeURIComponent(key)}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const body = await res.text();
    console.warn(`⚠ KV delete 失败 (${res.status}): ${body}`);
  }
}
