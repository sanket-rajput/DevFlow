import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  type AclScope,
  InMemoryRepository,
  type RagSection,
  computeContentHash,
} from '@devflow/shared';
import { describe, expect, it } from 'vitest';
import { LocalHashQueryEmbedder, handleQueryJiraRag } from '../tools/handlers.js';

interface EvalCase {
  id: string;
  category: string;
  question: string;
  expected_status: 'OK' | 'INSUFFICIENT_JIRA_CONTEXT';
  expected_issue_key?: string;
  expected_section?: RagSection;
}

interface EvalDataset {
  version: string;
  min_score: number;
  cases: EvalCase[];
}

const EVAL_CORPUS: Array<{
  id: string;
  issue_key: string;
  project_key: string;
  section: RagSection;
  source_id: string;
  content: string;
  acl_groups: string[];
  updated_at: string;
}> = [
  {
    id: 'eval-142-ac-1',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-1',
    content: 'Reject requests missing X-Hub-Signature header with HTTP 401.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: 'eval-142-ac-2',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-2',
    content:
      'Use crypto.timingSafeEqual comparison function to verify HMAC SHA256 digests for webhooks.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: 'eval-142-ac-3',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-3',
    content:
      'Deduplicate duplicate Jira webhook deliveries using issue_key, event_type, and event_updated_at.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: 'eval-142-desc',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Verify Jira Cloud webhook HMAC SHA256 signature before enqueueing sync events.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:30:00.000Z',
  },
  {
    id: 'eval-142-comment',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'comment',
    source_id: 'comment:c-1',
    content:
      'Jira Cloud sends lowercase hex prefixed with sha256= in X-Hub-Signature header format.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:35:00.000Z',
  },
  {
    id: 'eval-142-epic',
    issue_key: 'DEV-142',
    project_key: 'DEV',
    section: 'epic_context',
    source_id: 'epic-1',
    content:
      'DEV-100: Zero trust webhook ingestion pipeline epic security goals and replay defense.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T14:00:00.000Z',
  },
  {
    id: 'eval-143-desc',
    issue_key: 'DEV-143',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Support dual key webhook verification during 24 hour secret rotation overlap window.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T15:15:00.000Z',
  },
  {
    id: 'eval-143-ac',
    issue_key: 'DEV-143',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-1',
    content: 'Verify incoming webhook payload against both active and previous secret versions.',
    acl_groups: ['backend'],
    updated_at: '2026-12-20T15:15:00.000Z',
  },
  {
    id: 'eval-140-ac',
    issue_key: 'DEV-140',
    project_key: 'DEV',
    section: 'acceptance_criteria',
    source_id: 'ac-1',
    content:
      'Provision webhook signing secret rotation endpoint accepting admin JWT with 24h overlap.',
    acl_groups: ['backend'],
    updated_at: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'eval-140-desc',
    issue_key: 'DEV-140',
    project_key: 'DEV',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Never log raw webhook secret values during rotation endpoint calls.',
    acl_groups: ['backend'],
    updated_at: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'eval-fin-201',
    issue_key: 'FIN-201',
    project_key: 'FIN',
    section: 'summary_description',
    source_id: 'desc-1',
    content: 'Confidential ACH settlement reconciliation formula payout batches.',
    acl_groups: ['payments'],
    updated_at: '2026-12-20T17:00:00.000Z',
  },
];

describe('Phase 7: RAG Evaluation Harness (evals/rag-eval.json)', () => {
  it('meets citation precision and 100% abstention accuracy across all 18 cases', async () => {
    const datasetPath = resolve(process.cwd(), 'evals/rag-eval.json');
    const dataset = JSON.parse(readFileSync(datasetPath, 'utf8')) as EvalDataset;
    expect(dataset.cases.length).toBeGreaterThanOrEqual(15);

    const repo = new InMemoryRepository();
    const embedder = new LocalHashQueryEmbedder(384);
    const vectors = await embedder.embedTexts(EVAL_CORPUS.map((c) => c.content));

    await repo.upsertChunks(
      EVAL_CORPUS.map((chunk, idx) => ({
        ...chunk,
        content_hash: computeContentHash(chunk.content),
        embedding: vectors[idx] ?? [],
      })),
    );

    const callerScope: AclScope = {
      allowed_projects: ['DEV'],
      allowed_groups: ['backend'],
    };

    const ctx = {
      repo,
      embedder,
      scope: callerScope,
      defaultMinScore: dataset.min_score,
      defaultTopK: 6,
      maxContextChars: 4000,
    };

    let groundedTotal = 0;
    let citationHits = 0;
    let abstainTotal = 0;
    let abstainHits = 0;
    const failures: string[] = [];

    for (const evalCase of dataset.cases) {
      const response = await handleQueryJiraRag(ctx, { question: evalCase.question });

      if (evalCase.expected_status === 'INSUFFICIENT_JIRA_CONTEXT') {
        abstainTotal += 1;
        if (response.status === 'INSUFFICIENT_JIRA_CONTEXT') {
          abstainHits += 1;
        } else {
          failures.push(
            `${evalCase.id}: expected INSUFFICIENT_JIRA_CONTEXT, got OK (${response.chunks[0]?.issue_key})`,
          );
        }
        continue;
      }

      groundedTotal += 1;
      if (response.status === 'OK') {
        const top = response.chunks[0];
        const hasCitation = response.citations.some(
          (c) =>
            c.issue_key === evalCase.expected_issue_key && c.section === evalCase.expected_section,
        );
        if (
          top?.issue_key === evalCase.expected_issue_key &&
          top?.section === evalCase.expected_section &&
          hasCitation
        ) {
          citationHits += 1;
        } else {
          failures.push(
            `${evalCase.id}: expected ${evalCase.expected_issue_key}/${evalCase.expected_section}, got ${top?.issue_key}/${top?.section}`,
          );
        }
      } else {
        failures.push(`${evalCase.id}: expected OK, got INSUFFICIENT_JIRA_CONTEXT`);
      }
    }

    const citationPrecision = groundedTotal > 0 ? citationHits / groundedTotal : 0;
    const abstentionAccuracy = abstainTotal > 0 ? abstainHits / abstainTotal : 0;

    expect(failures).toEqual([]);
    expect(citationPrecision).toBeGreaterThanOrEqual(0.9);
    expect(abstentionAccuracy).toBe(1.0);
  });
});
