import { useState } from 'react';
import { CheckIcon, CopyIcon } from './Icons.js';

interface CopyButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
}

export function CopyButton({ value, label = 'Copy', copiedLabel = 'Copied' }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? ' copied' : ''}`}
      onClick={() => void handleCopy()}
      aria-label={copied ? copiedLabel : label}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span>{copied ? copiedLabel : label}</span>
    </button>
  );
}
