/**
 * 企业微信 XML 消息解析 → messages.md 段落格式转换
 *
 * 输出格式与 QQ archive 版本完全兼容，下游 Agent 管线可无感处理。
 */

import type {
  WeworkDecryptedMessage,
  WeworkMessageSegment,
  WeworkMsgType,
} from './types';

/** 用正则从简单 XML 中提取值（避免引入 XML 解析库） */
function extractTag(xml: string, tag: string): string {
  // 优先匹配带 CDATA 的
  const cdataRe = new RegExp(
    `<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>`,
    'i',
  );
  const cdataMatch = xml.match(cdataRe);
  if (cdataMatch) return cdataMatch[1];

  // 普通标签
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i');
  const match = xml.match(re);
  return match ? match[1] : '';
}

/** 将企业微信 XML 解析为解密消息结构 */
export function parseXmlToMessage(xml: string): WeworkDecryptedMessage {
  return {
    ToUserName: extractTag(xml, 'ToUserName'),
    FromUserName: extractTag(xml, 'FromUserName'),
    CreateTime: extractTag(xml, 'CreateTime'),
    MsgType: extractTag(xml, 'MsgType') as WeworkMsgType,
    MsgId: extractTag(xml, 'MsgId'),
    AgentID: extractTag(xml, 'AgentID'),
    Content: extractTag(xml, 'Content') || undefined,
    PicUrl: extractTag(xml, 'PicUrl') || undefined,
    MediaId: extractTag(xml, 'MediaId') || undefined,
    Format: extractTag(xml, 'Format') || undefined,
    ThumbMediaId: extractTag(xml, 'ThumbMediaId') || undefined,
    Location_X: extractTag(xml, 'Location_X') || undefined,
    Location_Y: extractTag(xml, 'Location_Y') || undefined,
    Scale: extractTag(xml, 'Scale') || undefined,
    Label: extractTag(xml, 'Label') || undefined,
    Title: extractTag(xml, 'Title') || undefined,
    Description: extractTag(xml, 'Description') || undefined,
    Url: extractTag(xml, 'Url') || undefined,
    Event: extractTag(xml, 'Event') || undefined,
    EventKey: extractTag(xml, 'EventKey') || undefined,
  };
}

/** 将 Unix 时间戳转换为北京时间日期字符串 */
function unixToBeijingDate(unixTs: string): {
  date: string;
  time: string;
} {
  const ts = parseInt(unixTs, 10) * 1000;
  const d = new Date(ts);
  // 格式化为北京时间 (UTC+8)
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hour = String(d.getUTCHours() + 8).padStart(2, '0'); // UTC+8
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const sec = String(d.getUTCSeconds()).padStart(2, '0');
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${min}:${sec}`,
  };
}

/** 格式化单条消息为 messages.md 段落 */
export function formatSegment(
  msg: WeworkDecryptedMessage,
  channelName: string,
  ignorePrefix: string,
): WeworkMessageSegment {
  const { date, time } = unixToBeijingDate(msg.CreateTime);

  // ChatId 格式: 群聊是 "wrXXXXXX..." 或 "@all"，单聊是 "@all" 等
  const isGroup = !msg.FromUserName.includes('@') || msg.FromUserName.startsWith('wr');
  const resolvedChannelName = isGroup ? channelName || msg.FromUserName : '企业微信私聊';

  let content = '';
  const attachments: WeworkMessageSegment['attachments'] = [];
  let ignore = false;

  switch (msg.MsgType) {
    case 'text': {
      const text = msg.Content || '';
      if (ignorePrefix && text.startsWith(ignorePrefix)) {
        ignore = true;
      }
      content = text;
      break;
    }
    case 'image':
      content = '[图片]';
      if (msg.PicUrl) {
        attachments.push({
          type: 'image',
          name: `image_${msg.MsgId}.jpg`,
          url: msg.PicUrl,
          mediaId: msg.MediaId,
        });
      }
      break;
    case 'file':
      content = '[文件]';
      if (msg.MediaId) {
        attachments.push({
          type: 'file',
          name: `file_${msg.MediaId}`,
          mediaId: msg.MediaId,
        });
      }
      break;
    case 'voice':
      content = '[语音]';
      if (msg.MediaId) {
        attachments.push({
          type: 'voice',
          name: `voice_${msg.MediaId}`,
          mediaId: msg.MediaId,
        });
      }
      break;
    case 'video':
      content = '[视频]';
      if (msg.MediaId) {
        attachments.push({
          type: 'video',
          name: `video_${msg.MediaId}`,
          mediaId: msg.MediaId,
        });
      }
      break;
    case 'location':
      content = msg.Label
        ? `[位置] ${msg.Label}`
        : `[位置] (${msg.Location_X}, ${msg.Location_Y})`;
      break;
    case 'link':
      content = msg.Title
        ? `[分享链接] ${msg.Title}${msg.Description ? ' - ' + msg.Description : ''}`
        : '[分享链接]';
      if (msg.Url) {
        attachments.push({
          type: 'link',
          name: msg.Title || '链接',
          url: msg.Url,
        });
      }
      break;
    case 'event':
      // 系统事件（进群/退群等），跳过
      content = '[系统事件]';
      ignore = true;
      break;
  }

  return {
    date,
    time,
    channelName: resolvedChannelName,
    channelId: msg.FromUserName,
    senderName: msg.FromUserName, // 企业微信回调中发送者就是 FromUserName
    senderId: msg.FromUserName,
    messageId: msg.MsgId,
    content,
    attachments,
    msgType: msg.MsgType,
    ignore,
  };
}

/** 将消息段渲染为 messages.md 格式的 Markdown */
export function segmentToMarkdown(seg: WeworkMessageSegment): string {
  const lines: string[] = [];
  const ignoreTag = seg.ignore ? ' [ignore]' : '';

  lines.push(`##${ignoreTag} ${seg.date} ${seg.time}`);
  lines.push(`- 来源群: \`${seg.channelName}\` (\`${seg.channelId}\`)`);
  lines.push(`- 发送者: \`${seg.senderName}\` (\`UserID: ${seg.senderId}\`)`);
  lines.push(`- 消息ID: \`${seg.messageId}\``);
  lines.push('');
  lines.push(seg.content || '[空消息]');
  lines.push('');

  if (seg.attachments.length > 0) {
    lines.push('附件:');
    for (const att of seg.attachments) {
      if (att.type === 'image' && att.url) {
        lines.push(`- 图片: ![${att.name}](${att.url})`);
      } else if (att.type === 'file') {
        lines.push(`- 文件: [${att.name}](files/${att.mediaId})`);
      } else if (att.type === 'link' && att.url) {
        lines.push(`- 链接: [${att.name}](${att.url})`);
      } else {
        lines.push(`- ${att.type}: ${att.name}`);
      }
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('');

  return lines.join('\n');
}
