import { useState } from 'react';
import { CheckIcon, CopyIcon, ErrorIcon } from './Icons.js';

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  errorLabel?: string;
}

type CopyState = 'idle' | 'copied' | 'error';

export function CopyButton({
  value,
  label = 'Copy',
  copiedLabel = 'Copied',
  errorLabel = 'Copy failed',
}: CopyButtonProps) {
  const [state, setState] = useState<CopyState>('idle');

  async function handleCopy() {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
      setState('error');
      window.setTimeout(() => setState('idle'), 2400);
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
      window.setTimeout(() => setState('idle'), 1800);
    } catch {
      setState('error');
      window.setTimeout(() => setState('idle'), 2400);
    }
  }

  const stateClass = state === 'copied' ? ' copied' : state === 'error' ? ' error' : '';
  const text = state === 'copied' ? copiedLabel : state === 'error' ? errorLabel : label;

  return (
    <button
      type="button"
      className={`copy-btn${stateClass}`}
      onClick={() => void handleCopy()}
      aria-label={text}
    >
      {state === 'copied' ? <CheckIcon /> : state === 'error' ? <ErrorIcon /> : <CopyIcon />}
      <span>{text}</span>
    </button>
  );
}
