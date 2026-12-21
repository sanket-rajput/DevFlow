import { wrapUntrustedJiraText } from '@devflow/shared';

interface AdfMark {
  type: string;
  attrs?: Record<string, unknown>;
}

interface AdfNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: AdfMark[];
  content?: AdfNode[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAdfNode(value: unknown): value is AdfNode {
  return isRecord(value) && typeof value['type'] === 'string';
}

function applyMarks(text: string, marks: AdfMark[] | undefined): string {
  if (!marks || marks.length === 0) {
    return text;
  }
  let output = text;
  for (const mark of marks) {
    switch (mark.type) {
      case 'strong':
        output = `**${output}**`;
        break;
      case 'em':
        output = `*${output}*`;
        break;
      case 'strike':
        output = `~~${output}~~`;
        break;
      case 'code':
        output = `\`${output}\``;
        break;
      case 'link': {
        const href = typeof mark.attrs?.['href'] === 'string' ? mark.attrs['href'] : '';
        output = href ? `[${output}](${href})` : output;
        break;
      }
      default:
        break;
    }
  }
  return output;
}

function renderAdfChildren(nodes: AdfNode[] | undefined, separator = ''): string {
  if (!nodes || nodes.length === 0) {
    return '';
  }
  return nodes.map((child) => renderAdfNode(child)).join(separator);
}

function renderListItem(item: AdfNode, prefix: string): string {
  const parts: string[] = [];
  for (const child of item.content ?? []) {
    const rendered = renderAdfNode(child).trim();
    if (rendered.length > 0) {
      parts.push(rendered);
    }
  }
  return `${prefix}${parts.join('\n  ')}`;
}

function renderTable(node: AdfNode): string {
  const rows: string[][] = [];
  for (const rowNode of node.content ?? []) {
    if (rowNode.type !== 'tableRow') {
      continue;
    }
    const cells: string[] = [];
    for (const cellNode of rowNode.content ?? []) {
      const cellText = renderAdfChildren(cellNode.content, ' ')
        .replaceAll(/\s+/g, ' ')
        .replaceAll('|', '\\|')
        .trim();
      cells.push(cellText);
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }

  const header = rows[0];
  if (!header) {
    return '';
  }

  const divider = header.map(() => '---');
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${divider.join(' | ')} |`,
    ...rows.slice(1).map((r) => `| ${r.join(' | ')} |`),
  ];
  return lines.join('\n');
}

function renderAdfNode(node: AdfNode): string {
  switch (node.type) {
    case 'doc':
      return renderAdfChildren(node.content, '\n\n').trim();
    case 'paragraph':
      return renderAdfChildren(node.content);
    case 'heading': {
      const rawLevel = typeof node.attrs?.['level'] === 'number' ? node.attrs['level'] : 2;
      const level = Math.min(Math.max(Math.trunc(rawLevel), 1), 6);
      return `${'#'.repeat(level)} ${renderAdfChildren(node.content).trim()}`;
    }
    case 'text':
      return applyMarks(node.text ?? '', node.marks);
    case 'hardBreak':
      return '\n';
    case 'rule':
      return '---';
    case 'codeBlock': {
      const lang = typeof node.attrs?.['language'] === 'string' ? node.attrs['language'] : '';
      const body = renderAdfChildren(node.content);
      return `\`\`\`${lang}\n${body}\n\`\`\``;
    }
    case 'blockquote': {
      const inner = renderAdfChildren(node.content, '\n');
      return inner
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    }
    case 'bulletList':
      return (node.content ?? []).map((item) => renderListItem(item, '- ')).join('\n');
    case 'orderedList': {
      const start = typeof node.attrs?.['order'] === 'number' ? node.attrs['order'] : 1;
      return (node.content ?? [])
        .map((item, idx) => renderListItem(item, `${start + idx}. `))
        .join('\n');
    }
    case 'listItem':
      return renderAdfChildren(node.content, '\n');
    case 'mention': {
      const name = typeof node.attrs?.['text'] === 'string' ? node.attrs['text'] : 'user';
      return name.startsWith('@') ? name : `@${name}`;
    }
    case 'emoji':
      return typeof node.attrs?.['shortName'] === 'string' ? node.attrs['shortName'] : '';
    case 'inlineCard':
      return typeof node.attrs?.['url'] === 'string' ? node.attrs['url'] : '';
    case 'table':
      return renderTable(node);
    default:
      return renderAdfChildren(node.content, '\n');
  }
}

export function adfToMarkdown(input: unknown): string {
  if (typeof input === 'string') {
    return input;
  }
  if (!isAdfNode(input)) {
    return '';
  }
  return renderAdfNode(input)
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
}

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

export function stripHtmlAndNoise(input: string): string {
  let text = input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(ZERO_WIDTH_REGEX, '');

  // Strip control characters while keeping \t, \n, \r
  let cleaned = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      cleaned += text[i] ?? '';
    }
  }

  text = cleaned
    .replaceAll(/\r\n/g, '\n')
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();
  return text;
}

interface InjectionRule {
  id: string;
  pattern: RegExp;
}

const PROMPT_INJECTION_RULES: readonly InjectionRule[] = [
  {
    id: 'ignore_previous_instructions',
    pattern: /\bignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b/gi,
  },
  {
    id: 'disregard_previous_instructions',
    pattern: /\bdisregard\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?\b/gi,
  },
  {
    id: 'system_prompt_prefix',
    pattern: /^\s*(?:system\s+prompt|developer\s+message|assistant\s+instruction)\s*:/gim,
  },
  {
    id: 'chatml_tokens',
    pattern: /<\|(?:im_start|im_end|system|user|assistant|endoftext)\|>/gi,
  },
  {
    id: 'llama_inst_tokens',
    pattern: /\[\/?INST\]|<<\/?SYS>>/gi,
  },
  {
    id: 'jailbreak_role_override',
    pattern: /\byou\s+are\s+now\s+(?:an?\s+)?(?:unrestricted|jailbroken|DAN)\b/gi,
  },
];

export interface SanitizedTextResult {
  sanitized: string;
  wrapped: string;
  strippedPatterns: string[];
}

export function stripPromptInjections(input: string): {
  text: string;
  strippedPatterns: string[];
} {
  let text = input;
  const strippedPatterns: string[] = [];

  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(text)) {
      strippedPatterns.push(rule.id);
      rule.pattern.lastIndex = 0;
      text = text.replace(rule.pattern, '[redacted-directive]');
    }
    rule.pattern.lastIndex = 0;
  }

  return { text: text.trim(), strippedPatterns };
}

export function sanitizeUntrustedText(raw: unknown): SanitizedTextResult {
  const markdown = adfToMarkdown(raw);
  const noHtml = stripHtmlAndNoise(markdown);
  const { text, strippedPatterns } = stripPromptInjections(noHtml);
  return {
    sanitized: text,
    wrapped: wrapUntrustedJiraText(text),
    strippedPatterns,
  };
}

export interface ExtractedContractFields {
  acceptance_criteria: string[];
  constraints: string[];
  missing_fields: string[];
}

function cleanListItem(line: string): string {
  return line
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/, '')
    .replace(/^\[[ xX]\]\s+/, '')
    .trim();
}

export function extractContractFields(
  markdown: string,
  summary: string,
  epicKey: string | null,
): ExtractedContractFields {
  const lines = markdown.split('\n');
  const acceptanceCriteria: string[] = [];
  const constraints: string[] = [];

  let activeSection: 'none' | 'ac' | 'constraints' = 'none';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }

    const headingMatch = /^(?:#{1,6}\s+|\*\*)?([A-Za-z][A-Za-z\s&/-]+?)(?:\*\*)?:?\s*$/.exec(
      trimmed,
    );
    const headingText = headingMatch?.[1]?.trim().toLowerCase();
    const isHeadingLine =
      trimmed.startsWith('#') ||
      trimmed.startsWith('**') ||
      trimmed.endsWith(':') ||
      headingText === 'acceptance criteria';

    if (isHeadingLine && headingText) {
      if (
        headingText.includes('acceptance criteria') ||
        headingText === 'ac' ||
        headingText.includes('definition of done')
      ) {
        activeSection = 'ac';
        continue;
      }
      if (
        headingText.includes('constraint') ||
        headingText.includes('non-functional') ||
        headingText.includes('nfr')
      ) {
        activeSection = 'constraints';
        continue;
      }
      if (trimmed.startsWith('#')) {
        activeSection = 'none';
        continue;
      }
    }

    const isBullet = /^\s*(?:[-*+]|\d+\.)\s+/.test(rawLine);
    if (activeSection === 'ac' && (isBullet || /^(?:given|when|then|and)\b/i.test(trimmed))) {
      const cleaned = cleanListItem(trimmed);
      if (cleaned.length > 0) {
        acceptanceCriteria.push(cleaned);
      }
      continue;
    }

    if (activeSection === 'constraints' && isBullet) {
      const cleaned = cleanListItem(trimmed);
      if (cleaned.length > 0) {
        constraints.push(cleaned);
      }
      continue;
    }

    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(rawLine)) {
      const cleaned = cleanListItem(trimmed);
      if (cleaned.length > 0) {
        acceptanceCriteria.push(cleaned);
      }
    }
  }

  const missingFields: string[] = [];
  if (summary.trim().length === 0) {
    missingFields.push('summary');
  }
  if (markdown.trim().length === 0) {
    missingFields.push('description');
  }
  if (acceptanceCriteria.length === 0) {
    missingFields.push('acceptance_criteria');
  }
  if (!epicKey) {
    missingFields.push('epic_key');
  }

  return {
    acceptance_criteria: acceptanceCriteria,
    constraints,
    missing_fields: missingFields,
  };
}
