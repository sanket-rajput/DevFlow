import { Button, Card, Divider, Heading, Item, List, Stack, Text, Token } from '@astryxdesign/core';
import type { MemoryReviewSnapshot, ProposedJiraAction } from '../api/devflowClient.js';

interface MemoryReviewPageProps {
  memory: MemoryReviewSnapshot;
  onDecideProposal: (proposalId: string, decision: 'APPROVED' | 'REJECTED') => void;
}

function edgeColor(status: 'ACTIVE' | 'STALE_REVIEW' | 'SUPERSEDED'): 'green' | 'orange' | 'gray' {
  switch (status) {
    case 'ACTIVE':
      return 'green';
    case 'STALE_REVIEW':
      return 'orange';
    case 'SUPERSEDED':
      return 'gray';
  }
}

function proposalColor(status: ProposedJiraAction['status']): 'blue' | 'green' | 'red' {
  switch (status) {
    case 'PENDING':
      return 'blue';
    case 'APPROVED':
      return 'green';
    case 'REJECTED':
      return 'red';
  }
}

export function MemoryReviewPage({ memory, onDecideProposal }: MemoryReviewPageProps) {
  return (
    <Stack gap={5} padding={6}>
      <Stack gap={1}>
        <Heading level={1}>Memory Review & Approval Queue</Heading>
        <Text type="supporting">
          Audit STALE_REVIEW memory edges, SUPERSEDES chains, and drafted Jira comment/transition
          proposals before live write-back.
        </Text>
      </Stack>

      <Card padding={4}>
        <Stack gap={3}>
          <Heading level={2}>Graph-Reveal Memory Edges</Heading>
          <List hasDividers edge="flush">
            {memory.edges.map((edge) => (
              <Item
                key={edge.id}
                label={`${edge.edge_type}: ${edge.source_id.slice(0, 8)} → ${edge.target_id.slice(0, 12)}`}
                description={`Updated ${edge.updated_at}`}
                endContent={<Token label={edge.status} color={edgeColor(edge.status)} size="sm" />}
              />
            ))}
          </List>
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack gap={3}>
          <Heading level={2}>Memory Nodes & Supersession Chains</Heading>
          <List hasDividers edge="flush">
            {memory.nodes.map((node) => (
              <Item
                key={node.id}
                label={`${node.issue_key} · ${node.kind}`}
                description={`${node.summary} | tier: ${node.source_tier}${node.superseded_by ? ` | superseded by ${node.superseded_by.slice(0, 8)}` : ''}`}
                endContent={
                  <Token
                    label={node.superseded_by ? 'SUPERSEDED' : node.source_tier}
                    color={node.superseded_by ? 'gray' : 'blue'}
                    size="sm"
                  />
                }
              />
            ))}
          </List>
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack gap={3}>
          <Heading level={2}>Proposed Jira Write-Back Queue (Local Preview)</Heading>
          <Stack gap={4}>
            {memory.proposals.map((proposal, idx) => (
              <Stack key={proposal.id} gap={3}>
                {idx > 0 ? <Divider /> : null}
                <Stack direction="horizontal" hAlign="between" vAlign="center" wrap="wrap" gap={2}>
                  <Stack gap={1}>
                    <Text weight="semibold">
                      {proposal.issue_key} · {proposal.action_type}: {proposal.summary}
                    </Text>
                    <Text type="supporting">{proposal.body_preview}</Text>
                  </Stack>
                  <Token label={proposal.status} color={proposalColor(proposal.status)} size="sm" />
                </Stack>
                <Stack direction="horizontal" gap={2}>
                  <Button
                    label="Approve"
                    variant="primary"
                    size="sm"
                    isDisabled={proposal.status !== 'PENDING'}
                    onClick={() => onDecideProposal(proposal.id, 'APPROVED')}
                  />
                  <Button
                    label="Reject"
                    variant="secondary"
                    size="sm"
                    isDisabled={proposal.status !== 'PENDING'}
                    onClick={() => onDecideProposal(proposal.id, 'REJECTED')}
                  />
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Stack>
      </Card>
    </Stack>
  );
}
