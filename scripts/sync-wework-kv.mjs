#!/usr/bin/env node

/**
 * 从 Cloudflare KV 同步企业微信消息到本地 archive/ 目录
 *
 * 用法:
 *   node scripts/sync-wework-kv.mjs                          # 同步今天的消息
 *   node scripts/sync-wework-kv.mjs 2025-05-04               # 同步指定日期
 *   node scripts/sync-wework-kv.mjs --all                    # 同步所有可用日期的消息
 *   node scripts/sync-wework-kv.mjs --list                   # 列出 KV 中所有消息日期
 *   node scripts/sync-wework-kv.mjs --clean 2025-05-01       # 同步后删除该日期的 KV 记录
 *
 * 环境变量要求 (在 .env 中配置):
 *   CF_API_TOKEN      — Cloudflare API Token
 *   CF_ACCOUNT_ID     — Cloudflare 账户 ID
 *   CF_KV_NAMESPACE_ID — KV 命名空间 ID
 */

import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listKVKeys, readKVValue, deleteKVKey } from './lib/wework-kv-client.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ARCHIVE_ROOT = resolve(__dirname, '..', 'archive');

function parseArgs() {
  const args = process.argv.slice(2);
  const result = { date: null, all: false, list: false, clean: false };

  for (const arg of args) {
    if (arg === '--all') result.all = true;
    else if (arg === '--list') result.list = true;
    else if (arg === '--clean') result.clean = true;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(arg)) result.date = arg;
  }

  return result;
}

function getToday() {
  const d = new Date();
  // 北京时间
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  // 简单处理: UTC+8
  // 实际应该使用更准确的北京时间计算
  const now = new Date(d.getTime() + 8 * 60 * 60 * 1000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

async function syncDate(date, clean = false) {
  const key = `wework:messages:${date}`;
  console.log(`  读取 KV: ${key}`);
  const content = await readKVValue(key);

  if (!content) {
    console.log(`  ⚠ 无数据\n`);
    return { synced: false, date };
  }

  const dir = resolve(ARCHIVE_ROOT, date);
  mkdirSync(dir, { recursive: true });

  const file = resolve(dir, 'messages.md');
  const existing = existsSync(file)
    ? require('fs').readFileSync(file, 'utf-8')
    : '';

  // 如果本地已有内容，检查 KV 是否有新内容
  if (existing === content) {
    console.log(`  ✓ 已是最新，无需更新`);
  } else {
    writeFileSync(file, content, 'utf-8');
    const lines = content.split('\n').filter((l) => l.startsWith('## ')).length;
    console.log(`  ✓ 已写入 archive/${date}/messages.md (${lines} 条消息)`);
  }

  if (clean) {
    await deleteKVKey(key);
    console.log(`  ✓ 已清理 KV 记录`);
  }

  console.log('');
  return { synced: true, date };
}

async function main() {
  const opts = parseArgs();

  console.log('📥 企业微信消息同步\n');

  // 仅列出可用日期
  if (opts.list) {
    console.log('查询 KV 中的消息日期...\n');
    const keys = await listKVKeys('wework:messages:');
    const dates = keys
      .map((k) => k.replace('wework:messages:', ''))
      .sort();
    if (dates.length === 0) {
      console.log('  (无数据)');
    } else {
      dates.forEach((d) => console.log(`  ${d}`));
      console.log(`\n共 ${dates.length} 个日期`);
    }
    return;
  }

  // 同步全部日期
  if (opts.all) {
    console.log('查询 KV 中的所有消息日期...\n');
    const keys = await listKVKeys('wework:messages:');
    const dates = keys
      .map((k) => k.replace('wework:messages:', ''))
      .sort();

    if (dates.length === 0) {
      console.log('  (无数据)');
      return;
    }

    console.log(`找到 ${dates.length} 个日期:\n`);
    for (const date of dates) {
      await syncDate(date, opts.clean);
    }

    console.log('✅ 全部同步完成');
    return;
  }

  // 同步指定或今天的日期
  const targetDate = opts.date || getToday();
  console.log(`目标日期: ${targetDate}\n`);
  await syncDate(targetDate, opts.clean);
  console.log('✅ 同步完成');
}

main().catch((err) => {
  console.error('❌ 同步失败:', err.message);
  process.exit(1);
});
