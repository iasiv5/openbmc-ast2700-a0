/**
 * 零依赖 XSS 安全轻量格式化器：
 * 先对全部原文做 HTML 实体转义，再解析围栏代码块、行内代码、加粗与无序列表。
 */
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInline(escapedLine) {
  // 行内代码优先，避免内部 ** 被误解析
  const tokens = [];
  const withCodePlaceholders = escapedLine.replace(
    /`([^`\n]+)`/g,
    (_, code) => {
      const idx = tokens.length;
      tokens.push(`<code class="md-inline-code">${code}</code>`);
      return `%%CODE_${idx}%%`;
    },
  );
  const withBold = withCodePlaceholders.replace(
    /\*\*([^*\n]+)\*\*/g,
    '<strong>$1</strong>',
  );
  return withBold.replace(/%%CODE_(\d+)%%/g, (_, idx) => tokens[idx]);
}

function formatProseSegment(escapedSegment) {
  const lines = escapedSegment.split('\n');
  const html = [];
  let inList = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const listMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (listMatch) {
      if (!inList) {
        html.push('<ul class="md-list">');
        inList = true;
      }
      html.push(`<li>${formatInline(listMatch[1])}</li>`);
      continue;
    }

    if (inList) {
      html.push('</ul>');
      inList = false;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      html.push(
        `<div class="md-heading">${formatInline(headingMatch[1])}</div>`,
      );
    } else if (line.trim() === '') {
      if (html.length > 0 && !html[html.length - 1].endsWith('</ul>')) {
        html.push('<div class="md-spacer"></div>');
      }
    } else {
      html.push(`<div class="md-line">${formatInline(line)}</div>`);
    }
  }

  if (inList) html.push('</ul>');
  return html.join('');
}

export function formatAssistantMessage(rawText) {
  const text = String(rawText ?? '');
  if (!text) return '';

  const parts = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  let lastIdx = 0;
  let match;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(
        formatProseSegment(escapeHtml(text.slice(lastIdx, match.index))),
      );
    }
    const lang = escapeHtml(match[1] || '');
    const code = escapeHtml(match[2].replace(/\n$/, ''));
    const langAttr = lang ? ` data-lang="${lang}"` : '';
    parts.push(`<pre class="md-code"${langAttr}><code>${code}</code></pre>`);
    lastIdx = fenceRegex.lastIndex;
  }

  if (lastIdx < text.length) {
    parts.push(formatProseSegment(escapeHtml(text.slice(lastIdx))));
  }

  return parts.join('');
}

/** 为工具执行卡片提取简洁的一行参数摘要（超长截断至 72 字符） */
export function summarizeToolArgs(tool, args) {
  if (!args || typeof args !== 'object') return '';
  let summary = '';
  if (tool === 'run_command' && args.command) {
    summary = String(args.command);
  } else if ((tool === 'read_file' || tool === 'write_file') && args.path) {
    summary = String(args.path);
  } else if (tool === 'read_journal') {
    const unit = args.unit ? `-u ${args.unit}` : 'all';
    const lines = args.lines ? `-n ${args.lines}` : '-n 100';
    summary = `${unit} ${lines}`;
  } else {
    const keys = Object.keys(args);
    if (keys.length > 0) summary = `${keys[0]}=${String(args[keys[0]])}`;
  }
  const clean = summary.replace(/\s+/g, ' ').trim();
  return clean.length > 72 ? `${clean.slice(0, 71)}…` : clean;
}
