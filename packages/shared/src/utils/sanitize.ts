const UNTRUSTED_OPEN_TAG = '<untrusted_jira_text>';
const UNTRUSTED_CLOSE_TAG = '</untrusted_jira_text>';

/**
 * Strips null bytes and non-printable ASCII control characters (preserving \t, \n, \r),
 * escapes embedded delimiter tags so untrusted Jira content cannot break out of its wrapper,
 * and wraps the result in <untrusted_jira_text>...</untrusted_jira_text>.
 */
export function wrapUntrustedJiraText(raw: string): string {
  // Remove C0 control chars except \t (0x09), \n (0x0A), \r (0x0D), plus DEL (0x7F)
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      cleaned += raw[i] ?? '';
    }
  }

  cleaned = cleaned
    .replaceAll(UNTRUSTED_OPEN_TAG, '&lt;untrusted_jira_text&gt;')
    .replaceAll(UNTRUSTED_CLOSE_TAG, '&lt;/untrusted_jira_text&gt;');

  return `${UNTRUSTED_OPEN_TAG}${cleaned}${UNTRUSTED_CLOSE_TAG}`;
}
