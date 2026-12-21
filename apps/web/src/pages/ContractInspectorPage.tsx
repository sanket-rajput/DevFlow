import { useState } from 'react';
import {
  Banner,
  Button,
  Card,
  CodeBlock,
  Divider,
  EmptyState,
  Grid,
  Heading,
  Item,
  List,
  MetadataList,
  MetadataListItem,
  Stack,
  Text,
  TextInput,
  Token,
} from '@astryxdesign/core';
import {
  type IssueInspectionBundle,
  inspectIssueContract,
  listAvailableIssueKeys,
} from '../api/devflowClient.js';

function readinessColor(status: 'READY' | 'BLOCKED' | 'AMBIGUOUS'): 'green' | 'red' | 'orange' {
  switch (status) {
    case 'READY':
      return 'green';
    case 'BLOCKED':
      return 'red';
    case 'AMBIGUOUS':
      return 'orange';
  }
}

export function ContractInspectorPage() {
  const availableKeys = listAvailableIssueKeys();
  const [queryKey, setQueryKey] = useState('DEV-142');
  const [bundle, setBundle] = useState<IssueInspectionBundle | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  async function handleLookup(targetKey: string) {
    const trimmed = targetKey.trim().toUpperCase();
    setQueryKey(trimmed);
    setHasSearched(true);
    const result = await inspectIssueContract(trimmed);
    setBundle(result);
  }

  return (
    <Stack gap={5} padding={6}>
      <Stack gap={1}>
        <Heading level={1}>Contract & Frontier Inspector</Heading>
        <Text type="supporting">
          Inspect sanitized requirement contracts, readiness gates, content hashes, and 1-hop
          frontier counts.
        </Text>
      </Stack>

      <Card padding={4}>
        <Stack gap={3}>
          <Stack direction="horizontal" gap={3} vAlign="end" wrap="wrap">
            <TextInput
              label="Jira Issue Key"
              placeholder="e.g. DEV-142"
              value={queryKey}
              onChange={setQueryKey}
              onEnter={() => void handleLookup(queryKey)}
              hasClear
            />
            <Button
              label="Inspect Contract"
              variant="primary"
              onClick={() => void handleLookup(queryKey)}
            />
          </Stack>

          <Stack direction="horizontal" gap={2} wrap="wrap" vAlign="center">
            <Text type="supporting">Fixtures:</Text>
            {availableKeys.map((key) => (
              <Token
                key={key}
                label={key}
                color={bundle?.contract.issue_key === key ? 'blue' : 'default'}
                onClick={() => void handleLookup(key)}
              />
            ))}
          </Stack>
        </Stack>
      </Card>

      {!hasSearched ? (
        <EmptyState
          title="Select a Jira issue key to inspect"
          description="Choose DEV-142 (READY), DEV-143 (BLOCKED), DEV-144 (AMBIGUOUS), or enter a key above."
          actions={
            <Button
              label="Load DEV-142"
              variant="primary"
              onClick={() => void handleLookup('DEV-142')}
            />
          }
        />
      ) : !bundle ? (
        <EmptyState
          title={`Issue ${queryKey} not found`}
          description="No contract exists in the current ACL scope or offline fixture set."
        />
      ) : (
        <Stack gap={4}>
          <Banner
            status={
              bundle.readiness.status === 'READY'
                ? 'success'
                : bundle.readiness.status === 'BLOCKED'
                  ? 'error'
                  : 'warning'
            }
            title={`${bundle.contract.issue_key}: ${bundle.readiness.status}`}
            description={bundle.readiness.reasons.join(' ')}
            endContent={
              <Token
                label={bundle.readiness.status}
                color={readinessColor(bundle.readiness.status)}
              />
            }
          />

          <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
            <Card padding={4}>
              <Stack gap={3}>
                <Heading level={2}>{bundle.contract.summary}</Heading>
                <MetadataList columns="single">
                  <MetadataListItem label="Status">{bundle.contract.status}</MetadataListItem>
                  <MetadataListItem label="Priority">
                    {bundle.contract.priority ?? 'Unset'}
                  </MetadataListItem>
                  <MetadataListItem label="Epic Key">
                    {bundle.contract.epic_key ?? 'None'}
                  </MetadataListItem>
                  <MetadataListItem label="ACL Groups">
                    {bundle.contract.acl_groups.length > 0
                      ? bundle.contract.acl_groups.join(', ')
                      : 'Project public'}
                  </MetadataListItem>
                  <MetadataListItem label="Updated At">
                    {bundle.contract.updated_at}
                  </MetadataListItem>
                  <MetadataListItem label="Content Hash">
                    <Text type="code">{bundle.contract.content_hash.slice(0, 24)}...</Text>
                  </MetadataListItem>
                </MetadataList>
              </Stack>
            </Card>

            <Card padding={4}>
              <Stack gap={3}>
                <Heading level={2}>1-Hop Frontier Summary</Heading>
                <MetadataList columns="single">
                  <MetadataListItem label="Blocker Count">
                    {String(bundle.frontier.blocker_count)}
                  </MetadataListItem>
                  <MetadataListItem label="Open Blockers">
                    {bundle.frontier.open_blocker_keys.length > 0
                      ? bundle.frontier.open_blocker_keys.join(', ')
                      : 'None'}
                  </MetadataListItem>
                  <MetadataListItem label="Memory Nodes">
                    {String(bundle.frontier.memory_node_count)}
                  </MetadataListItem>
                  <MetadataListItem label="Stale Memory Edges">
                    {String(bundle.frontier.stale_memory_count)}
                  </MetadataListItem>
                </MetadataList>

                <Divider />

                <Stack gap={2}>
                  <Text weight="semibold">Missing Fields</Text>
                  {bundle.contract.missing_fields.length === 0 ? (
                    <Text type="supporting">All required fields present.</Text>
                  ) : (
                    <Stack direction="horizontal" gap={2} wrap="wrap">
                      {bundle.contract.missing_fields.map((field) => (
                        <Token key={field} label={field} color="orange" size="sm" />
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Stack>
            </Card>
          </Grid>

          <Card padding={4}>
            <Stack gap={3}>
              <Heading level={2}>Sanitized Description (Untrusted Wrapper)</Heading>
              <CodeBlock
                code={bundle.contract.description_clean}
                language="plaintext"
                width="100%"
                isWrapped
                hasCopyButton
              />
            </Stack>
          </Card>

          <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
            <Card padding={4}>
              <Stack gap={3}>
                <Heading level={2}>Acceptance Criteria</Heading>
                {bundle.contract.acceptance_criteria.length === 0 ? (
                  <Text type="supporting">No acceptance criteria extracted.</Text>
                ) : (
                  <List listStyle="decimal" edge="flush" density="compact">
                    {bundle.contract.acceptance_criteria.map((item) => (
                      <Item key={item} label={item} />
                    ))}
                  </List>
                )}
              </Stack>
            </Card>

            <Card padding={4}>
              <Stack gap={3}>
                <Heading level={2}>Clarification Checklist & Constraints</Heading>
                {bundle.readiness.clarification_checklist.length === 0 &&
                bundle.contract.constraints.length === 0 ? (
                  <Text type="supporting">Ready to implement with no open clarifications.</Text>
                ) : (
                  <List hasDividers edge="flush" density="compact">
                    {bundle.readiness.clarification_checklist.map((item) => (
                      <Item
                        key={item}
                        label={item}
                        endContent={<Token label="ACTION" color="orange" size="sm" />}
                      />
                    ))}
                    {bundle.contract.constraints.map((item) => (
                      <Item
                        key={item}
                        label={item}
                        endContent={<Token label="CONSTRAINT" color="blue" size="sm" />}
                      />
                    ))}
                  </List>
                )}
              </Stack>
            </Card>
          </Grid>
        </Stack>
      )}
    </Stack>
  );
}
