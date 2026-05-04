/* eslint-disable @typescript-eslint/no-namespace */

/** 企业微信回调 URL 验证查询参数 (GET) */
export interface WeworkCallbackQuery {
  msg_signature: string;
  timestamp: string;
  nonce: string;
  echostr: string; // 仅 URL 验证时存在
}

/** 企业微信加密消息信封 (POST body 最外层 XML) */
export interface WeworkEncryptedXML {
  ToUserName: string;
  AgentID: string;
  Encrypt: string;
}

/** 解密后的企业微信消息 (内层 XML 解析结果) */
export interface WeworkDecryptedMessage {
  ToUserName: string;
  FromUserName: string;
  CreateTime: string; // Unix 时间戳(秒)
  MsgType: WeworkMsgType;
  MsgId: string;
  AgentID: string;
  Content?: string;
  PicUrl?: string;
  MediaId?: string;
  Format?: string;
  ThumbMediaId?: string;
  Location_X?: string;
  Location_Y?: string;
  Scale?: string;
  Label?: string;
  Title?: string;
  Description?: string;
  Url?: string;
  Event?: string;
  EventKey?: string;
}

export type WeworkMsgType =
  | 'text'
  | 'image'
  | 'voice'
  | 'video'
  | 'file'
  | 'location'
  | 'link'
  | 'event';

/** 标准化消息段（与 archive messages.md 格式对应） */
export interface WeworkMessageSegment {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM:SS
  channelName: string;
  channelId: string;
  senderName: string;
  senderId: string;
  messageId: string;
  content: string;
  attachments: WeworkAttachment[];
  msgType: WeworkMsgType;
  ignore: boolean;
}

export interface WeworkAttachment {
  type: 'image' | 'file' | 'voice' | 'video' | 'link';
  name: string;
  url?: string;
  mediaId?: string;
}

/** Group info stored in KV for ChatId -> group name resolution */
export interface WeworkGroupInfo {
  chatId: string;
  name: string;
}

/** Worker 环境绑定 */
export interface Env {
  WEWORK_MESSAGES: KVNamespace;
  WEWORK_TOKEN: string;
  WEWORK_ENCODING_AES_KEY: string;
  WEWORK_CORP_ID: string;
  WEWORK_IGNORE_PREFIX?: string;
}
