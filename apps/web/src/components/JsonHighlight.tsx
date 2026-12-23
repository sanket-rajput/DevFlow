import type { ReactNode } from 'react';

function renderValue(value: unknown, indent: number): ReactNode[] {
  const pad = '  '.repeat(indent);
  const nextPad = '  '.repeat(indent + 1);

  if (value === null) {
    return [
      <span key="null" className="tok-bool">
        null
      </span>,
    ];
  }
  if (typeof value === 'boolean') {
    return [
      <span key="bool" className="tok-bool">
        {String(value)}
      </span>,
    ];
  }
  if (typeof value === 'number') {
    return [
      <span key="num" className="tok-num">
        {String(value)}
      </span>,
    ];
  }
  if (typeof value === 'string') {
    return [
      <span key="str" className="tok-str">
        {JSON.stringify(value)}
      </span>,
    ];
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return [
        <span key="empty-arr" className="tok-punct">
          []
        </span>,
      ];
    }
    const nodes: ReactNode[] = [
      <span key="open" className="tok-punct">
        {'[\n'}
      </span>,
    ];
    value.forEach((item, idx) => {
      nodes.push(
        <span key={`item-${idx}`}>
          {nextPad}
          {renderValue(item, indent + 1)}
          <span className="tok-punct">{idx < value.length - 1 ? ',\n' : '\n'}</span>
        </span>,
      );
    });
    nodes.push(<span key="close" className="tok-punct">{`${pad}]`}</span>);
    return nodes;
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) {
    return [
      <span key="empty-obj" className="tok-punct">
        {'{}'}
      </span>,
    ];
  }
  const nodes: ReactNode[] = [
    <span key="open" className="tok-punct">
      {'{\n'}
    </span>,
  ];
  entries.forEach(([key, val], idx) => {
    nodes.push(
      <span key={key}>
        {nextPad}
        <span className="tok-key">{JSON.stringify(key)}</span>
        <span className="tok-punct">{': '}</span>
        {renderValue(val, indent + 1)}
        <span className="tok-punct">{idx < entries.length - 1 ? ',\n' : '\n'}</span>
      </span>,
    );
  });
  nodes.push(<span key="close" className="tok-punct">{`${pad}}`}</span>);
  return nodes;
}

interface JsonHighlightProps {
  data: Record<string, unknown>;
}

export function JsonHighlight({ data }: JsonHighlightProps) {
  const lineCount = JSON.stringify(data, null, 2).split('\n').length;
  const lineNumbers = Array.from({ length: lineCount }, (_, i) => i + 1).join('\n');

  return (
    <div className="gut">
      <div className="gut-n" aria-hidden="true">
        {lineNumbers}
      </div>
      <pre className="gut-c">
        <code>{renderValue(data, 0)}</code>
      </pre>
    </div>
  );
}

interface CodeGutterProps {
  code: string;
}

export function CodeGutter({ code }: CodeGutterProps) {
  const lineCount = code.split('\n').length;
  const lineNumbers = Array.from({ length: lineCount }, (_, i) => i + 1).join('\n');

  return (
    <div className="gut">
      <div className="gut-n" aria-hidden="true">
        {lineNumbers}
      </div>
      <pre className="gut-c">
        <code>{code}</code>
      </pre>
    </div>
  );
}
