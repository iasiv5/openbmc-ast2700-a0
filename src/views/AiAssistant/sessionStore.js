export const STORAGE_KEY = 'bmc-ai-sessions-v1';
export const MAX_SESSIONS = 50;
export const WARN_THRESHOLD = 45;
export const MAX_HISTORY_MESSAGES = 20;

const ERROR_TEXT_PREFIXES = ['[连接错误]', '[agent 错误]'];

function getDefaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function deriveSessionTitle(text) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '新对话';
  return clean.length > 24 ? `${clean.slice(0, 24)}…` : clean;
}

export function createSession(firstUserText, provider = '', model = '') {
  const now = Date.now();
  const id = `s-${now}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    title: deriveSessionTitle(firstUserText),
    createdAt: now,
    updatedAt: now,
    provider: String(provider || ''),
    model: String(model || ''),
    messages: [],
  };
}

function sanitizeMessageForPersist(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const role = msg.role === 'user' ? 'user' : 'assistant';
  const out = {
    role,
    text: String(msg.text ?? ''),
  };
  if (msg.isError) out.isError = true;
  if (Array.isArray(msg.tools) && msg.tools.length > 0) {
    out.tools = msg.tools.map((t) => ({
      tool: String(t.tool ?? ''),
      summary: String(t.summary ?? ''),
      args: t.args ?? {},
      durationMs: t.durationMs ?? null,
      isError: Boolean(t.isError),
    }));
  }
  return out;
}

function sanitizeSessionForPersist(s) {
  if (!s || typeof s !== 'object' || !s.id) return null;
  const messages = Array.isArray(s.messages)
    ? s.messages.map(sanitizeMessageForPersist).filter(Boolean)
    : [];
  const createdAt = Number(s.createdAt) || Date.now();
  const updatedAt = Number(s.updatedAt) || createdAt;
  return {
    id: String(s.id),
    title: String(s.title || '新对话'),
    createdAt,
    updatedAt,
    provider: String(s.provider || ''),
    model: String(s.model || ''),
    messages,
  };
}

export function loadSessionsState(storage = getDefaultStorage()) {
  const empty = { version: 1, activeId: null, sessions: [] };
  if (!storage) return empty;
  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return empty;
  }
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.sessions)) return empty;
    const sessions = parsed.sessions
      .map(sanitizeSessionForPersist)
      .filter(Boolean)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_SESSIONS);
    const activeId =
      parsed.activeId === null
        ? null
        : sessions.some((s) => s.id === parsed.activeId)
          ? parsed.activeId
          : sessions[0]?.id || null;
    return { version: 1, activeId, sessions };
  } catch {
    return empty;
  }
}

export function saveSessionsState(state, storage = getDefaultStorage()) {
  if (!storage) {
    return { ok: false, evicted: 0, reason: 'storage-unavailable' };
  }
  const normalized = (Array.isArray(state?.sessions) ? state.sessions : [])
    .map(sanitizeSessionForPersist)
    .filter(Boolean)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  let evicted = 0;
  let list = normalized;
  if (list.length > MAX_SESSIONS) {
    evicted += list.length - MAX_SESSIONS;
    list = list.slice(0, MAX_SESSIONS);
  }

  for (;;) {
    const requestedActiveId = state?.activeId;
    const activeId =
      requestedActiveId === null
        ? null
        : list.some((s) => s.id === requestedActiveId)
          ? requestedActiveId
          : list[0]?.id || null;
    const payload = JSON.stringify({
      version: 1,
      activeId,
      sessions: list,
    });
    try {
      storage.setItem(STORAGE_KEY, payload);
      return { ok: true, evicted, sessions: list, activeId };
    } catch (e) {
      const name = String(e?.name || '');
      const isQuota =
        name === 'QuotaExceededError' ||
        name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        e?.code === 22;
      if (!isQuota) {
        return {
          ok: false,
          evicted,
          reason: name || 'storage-error',
        };
      }
      if (list.length <= 1) {
        return { ok: false, evicted, reason: 'quota-exceeded' };
      }
      // 淘汰最旧会话（已按 updatedAt 降序，末尾最旧）
      list = list.slice(0, list.length - 1);
      evicted += 1;
    }
  }
}

function isErrorPlaceholderText(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return true;
  return ERROR_TEXT_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

/** 从当前会话消息列表提取发送给后端 POST /chat 的 history 数组（最多末尾 20 条） */
export function buildChatHistoryPayload(messages) {
  if (!Array.isArray(messages)) return [];
  const items = [];
  for (const m of messages) {
    if (!m || m.streaming || m.isError) continue;
    if (m.role !== 'user' && m.role !== 'assistant') continue;
    const content = String(m.text ?? '').trim();
    if (!content) continue;
    if (m.role === 'assistant' && isErrorPlaceholderText(content)) continue;
    items.push({ role: m.role, content });
  }
  return items.slice(-MAX_HISTORY_MESSAGES);
}

export function formatSessionAsMarkdown(session) {
  if (!session) return '';
  const created = new Date(session.createdAt || Date.now()).toISOString();
  const lines = [
    `# ${session.title || 'BMC AI Session'}`,
    '',
    `- Created: ${created}`,
    `- Provider: ${session.provider || 'unknown'}`,
    `- Model: ${session.model || 'unknown'}`,
    '',
    '---',
    '',
  ];
  const msgs = Array.isArray(session.messages) ? session.messages : [];
  for (const m of msgs) {
    const label = m.role === 'user' ? 'User' : 'Assistant';
    lines.push(`## ${label}`, '');
    if (Array.isArray(m.tools) && m.tools.length > 0) {
      for (const t of m.tools) {
        const dur = t.durationMs != null ? ` (${t.durationMs}ms)` : '';
        const sum = t.summary ? ` \`${t.summary}\`` : '';
        lines.push(`- Tool \`${t.tool}\`${sum}${dur}`);
      }
      lines.push('');
    }
    lines.push(String(m.text ?? '').trim() || '(empty)', '');
  }
  return lines.join('\n');
}

export function exportAllSessionsJson(sessions) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 1,
      count: Array.isArray(sessions) ? sessions.length : 0,
      sessions: Array.isArray(sessions) ? sessions : [],
    },
    null,
    2,
  );
}
