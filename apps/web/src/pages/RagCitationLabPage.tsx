import { useState } from 'react';
import {
  Banner,
  Button,
  Card,
  CodeBlock,
  EmptyState,
  Heading,
  Item,
  List,
  Slider,
  Stack,
  Text,
  TextInput,
  Token,
} from '@astryxdesign/core';
import type { RagQueryResponse } from '@devflow/shared/schemas';
import { queryRagLab } from '../api/devflowClient.js';

export function RagCitationLabPage() {
  const [question, setQuestion] = useState(
    'How should webhook HMAC signature verification reject missing headers?',
  );
  const [minScore, setMinScore] = useState(0.45);
  const [response, setResponse] = useState<RagQueryResponse | null>(null);

  async function runQuery(targetQuestion: string, threshold: number) {
    const result = await queryRagLab(targetQuestion, threshold);
    setResponse(result);
  }

  return (
    <Stack gap={5} padding={6}>
      <Stack gap={1}>
        <Heading level={1}>RAG Citation Lab</Heading>
        <Text type="supporting">
          Test grounded Jira retrieval, similarity cutoffs, wrapped chunk text, and strict
          INSUFFICIENT_JIRA_CONTEXT abstention.
        </Text>
      </Stack>

      <Card padding={4}>
        <Stack gap={4}>
          <TextInput
            label="Follow-up Question"
            value={question}
            onChange={setQuestion}
            onEnter={() => void runQuery(question, minScore)}
            placeholder="Ask a question grounded in indexed Jira tickets"
            hasClear
            width="100%"
          />

          <Stack gap={2}>
            <Text type="supporting" hasTabularNumbers>
              Minimum Similarity Threshold: {minScore.toFixed(2)}
            </Text>
            <Slider
              label="Minimum similarity threshold"
              isLabelHidden
              min={0.1}
              max={0.95}
              step={0.05}
              value={minScore}
              onChange={(val: number) => setMinScore(val)}
            />
          </Stack>

          <Stack direction="horizontal" gap={2} wrap="wrap">
            <Button
              label="Run Grounded Query"
              variant="primary"
              onClick={() => void runQuery(question, minScore)}
            />
            <Button
              label="Test Abstention (Off-Topic)"
              variant="secondary"
              onClick={() => {
                const offTopic = 'How do we configure Kubernetes cert-manager TLS issuers?';
                setQuestion(offTopic);
                void runQuery(offTopic, minScore);
              }}
            />
          </Stack>
        </Stack>
      </Card>

      {!response ? (
        <EmptyState
          title="No query executed yet"
          description="Run a grounded query to inspect cosine scores and citations, or test abstention on an off-topic question."
        />
      ) : response.status === 'INSUFFICIENT_JIRA_CONTEXT' ? (
        <Stack gap={3}>
          <Banner
            status="warning"
            title="INSUFFICIENT_JIRA_CONTEXT"
            description={response.reason}
          />
          <EmptyState
            title="Strict grounding gate abstained"
            description={`Checked scope: projects [${response.checked_scope.allowed_projects.join(', ')}], groups [${response.checked_scope.allowed_groups.join(', ')}].`}
          />
        </Stack>
      ) : (
        <Stack gap={4}>
          <Banner
            status="success"
            title={`Grounded OK — ${response.chunks.length} chunk(s) matched`}
            description="All returned chunks exceeded the minimum similarity threshold within caller ACL scope."
          />

          <Card padding={4}>
            <Stack gap={3}>
              <Heading level={2}>Citations</Heading>
              <List hasDividers edge="flush" density="compact">
                {response.citations.map((citation) => (
                  <Item
                    key={`${citation.issue_key}-${citation.source_id}`}
                    label={citation.label}
                    description={`source_id: ${citation.source_id}`}
                  />
                ))}
              </List>
            </Stack>
          </Card>

          <Stack gap={3}>
            {response.chunks.map((chunk) => (
              <Card key={chunk.id} padding={4}>
                <Stack gap={3}>
                  <Stack
                    direction="horizontal"
                    hAlign="between"
                    vAlign="center"
                    wrap="wrap"
                    gap={2}
                  >
                    <Text weight="semibold">
                      {chunk.issue_key} · {chunk.section} ({chunk.source_id})
                    </Text>
                    <Token
                      label={`score ${(chunk.score ?? 0).toFixed(3)}`}
                      color="green"
                      size="sm"
                    />
                  </Stack>
                  <CodeBlock
                    code={chunk.content}
                    language="plaintext"
                    width="100%"
                    isWrapped
                    hasCopyButton
                  />
                  <Text type="supporting">
                    ACL: {chunk.acl_groups.join(', ') || 'public'} · updated {chunk.updated_at}
                  </Text>
                </Stack>
              </Card>
            ))}
          </Stack>
        </Stack>
      )}
    </Stack>
  );
}
