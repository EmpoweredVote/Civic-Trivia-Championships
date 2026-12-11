// Usage:
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale bloomington-in --fetch-sources
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale bloomington-in --batch 1 --dry-run
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale los-angeles-ca
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale los-angeles-ca --batch 2 --dry-run
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale indiana-state --dry-run
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale california-state --dry-run
//   npx tsx src/scripts/content-generation/generate-locale-questions.ts --help
//
// Run from backend/ directory. Requires ANTHROPIC_API_KEY in .env or environment.
// Requires DATABASE_URL in .env for database seeding (not needed with --dry-run).
//
// Generates locale-specific civic trivia questions using Claude AI with RAG source documents.
// Questions are validated with Zod schema and seeded to database with status='draft'.
//
// State locales are auto-discovered from locale-configs/state-configs/{locale}.ts —
// no code changes needed to support new states.

import 'dotenv/config';
import { join } from 'path';
import { mkdirSync } from 'fs';
import type { MessageParam, ContentBlockParam } from '@anthropic-ai/sdk/resources/messages.js';

import { client, MODEL } from './anthropic-client.js';
import { BatchSchema, QuestionSchema, type ValidatedQuestion } from './question-schema.js';
import { buildSystemPrompt } from './prompts/system-prompt.js';
import { fetchSources } from './rag/fetch-sources.js';
import { loadSourceDocuments } from './rag/parse-sources.js';
import type { LocaleConfig, OfficeholderEntry } from './locale-configs/bloomington-in.js';
import { validateAndRetry, createReport, saveReport, type RegenerateFn } from './utils/quality-validation.js';
import { DuplicateDetector } from '../../services/qualityRules/rules/duplicate.js';
import { mintExternalId, mintForConfig } from './externalIdentity.js';
import { answerPositionTable } from './answer-position.js';
import { targetPosition } from '../../services/questionQuality/answerPlacement.js';

// ─── CLI argument parsing ─────────────────────────────────────────────────────

function parseArgs(): {
  locale: string | null;
  batch: number | null;
  fetchSources: boolean;
  dryRun: boolean;
  help: boolean;
} {
  const args = process.argv.slice(2);
  const result = {
    locale: null as string | null,
    batch: null as number | null,
    fetchSources: false,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--locale' && args[i + 1]) {
      result.locale = args[i + 1];
      i++;
    } else if (args[i] === '--batch' && args[i + 1]) {
      result.batch = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === '--fetch-sources') {
      result.fetchSources = true;
    } else if (args[i] === '--dry-run') {
      result.dryRun = true;
    } else if (args[i] === '--help' || args[i] === '-h') {
      result.help = true;
    }
  }

  return result;
}

function printHelp(): void {
  console.log(`
Usage: npx tsx src/scripts/content-generation/generate-locale-questions.ts [options]

Options:
  --locale <slug>     Locale to generate questions for (required)
                      City: bloomington-in, los-angeles-ca, fremont-ca, norwich-uk
                      State: auto-discovered from locale-configs/state-configs/{slug}.ts
                      (e.g., indiana-state, california-state)
  --batch <N>         Generate only batch N (1-indexed). Default: all batches.
  --fetch-sources     Re-fetch and save RAG source documents before generating
  --dry-run           Generate and validate questions but do not seed to database
  --help, -h          Show this help message

Examples:
  npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale bloomington-in --fetch-sources
  npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale bloomington-in --batch 1 --dry-run
  npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale los-angeles-ca
  npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale indiana-state --dry-run
  npx tsx src/scripts/content-generation/generate-locale-questions.ts --locale california-state
`);
}

// ─── Locale config loader ─────────────────────────────────────────────────────

interface LoadedConfig {
  config: LocaleConfig;
  stateFeatures?: string;
}

async function loadLocaleConfig(locale: string): Promise<LoadedConfig> {
  const supportedLocales: Record<string, () => Promise<{ default?: LocaleConfig; [key: string]: unknown }>> = {
    'bloomington-in': () => import('./locale-configs/bloomington-in.js') as Promise<{ bloomingtonConfig: LocaleConfig }>,
    'los-angeles-ca': () => import('./locale-configs/los-angeles-ca.js') as Promise<{ losAngelesConfig: LocaleConfig }>,
    'fremont-ca': () => import('./locale-configs/fremont-ca.js') as Promise<{ fremontConfig: LocaleConfig }>,
    'norwich-uk': () => import('./locale-configs/norwich-uk.js') as Promise<{ norwichConfig: LocaleConfig }>,
    'cambridge-ma': () => import('./locale-configs/cambridge-ma.js') as Promise<{ cambridgeMaConfig: LocaleConfig }>,
    'plano-tx': () => import('./locale-configs/plano-tx.js') as Promise<{ planoTxConfig: LocaleConfig }>,
    'portland-or': () => import('./locale-configs/portland-or.js') as Promise<{ portlandOrConfig: LocaleConfig }>,
    'washington-dc': () => import('./locale-configs/washington-dc.js') as Promise<{ washingtonDcConfig: LocaleConfig }>,
    'biloxi-ms': () => import('./locale-configs/biloxi-ms.js') as Promise<{ biloxiMsConfig: LocaleConfig }>,
      'santa-monica-ca': () => import('./locale-configs/santa-monica-ca.js') as Promise<{ santaMonicaCaConfig: LocaleConfig }>,
      'indio-ca': () => import('./locale-configs/indio-ca.js') as Promise<{ indioCaConfig: LocaleConfig }>,
      'alexandria-la': () => import('./locale-configs/alexandria-la.js') as Promise<{ alexandriaLaConfig: LocaleConfig }>,
      'louisiana': () => import('./locale-configs/louisiana.js') as Promise<{ louisianaConfig: LocaleConfig }>,
      'springfield-mo': () => import('./locale-configs/springfield-mo.js') as Promise<{ springfieldMoConfig: LocaleConfig }>,
      'st-louis-mo': () => import('./locale-configs/st-louis-mo.js') as Promise<{ stLouisMoConfig: LocaleConfig }>,
      'missouri': () => import('./locale-configs/missouri.js') as Promise<{ missouriConfig: LocaleConfig }>,
      'arizona': () => import('./locale-configs/arizona.js') as Promise<{ arizonaConfig: LocaleConfig }>,
      'tucson-az': () => import('./locale-configs/tucson-az.js') as Promise<{ tucsonAzConfig: LocaleConfig }>,
      'phoenix-az': () => import('./locale-configs/phoenix-az.js') as Promise<{ phoenixAzConfig: LocaleConfig }>,
      'asheville-nc': () => import('./locale-configs/asheville-nc.js') as Promise<{ ashevilleNcConfig: LocaleConfig }>,
      'north-carolina': () => import('./locale-configs/north-carolina.js') as Promise<{ northCarolinaConfig: LocaleConfig }>,
      'west-monroe-la': () => import('./locale-configs/west-monroe-la.js') as Promise<{ westMonroeLaConfig: LocaleConfig }>,
      'new-york-state': () => import('./locale-configs/new-york-state.js') as Promise<{ newYorkStateConfig: LocaleConfig }>,
      'queens-ny': () => import('./locale-configs/queens-ny.js') as Promise<{ queensNyConfig: LocaleConfig }>,
      'pennsylvania': () => import('./locale-configs/pennsylvania.js') as Promise<{ pennsylvaniaConfig: LocaleConfig }>,
      'philadelphia-pa': () => import('./locale-configs/philadelphia-pa.js') as Promise<{ philadelphiaPaConfig: LocaleConfig }>,
      'pittsburgh-pa': () => import('./locale-configs/pittsburgh-pa.js') as Promise<{ pittsburghPaConfig: LocaleConfig }>,
      'war-in-iran': () => import('./locale-configs/war-in-iran.js') as Promise<{ warInIranConfig: LocaleConfig }>,
      'climate-agreements': () => import('./locale-configs/climate-agreements.js') as Promise<{ climateAgreementsConfig: LocaleConfig }>,
      'bainbridge-island-wa': () => import('./locale-configs/bainbridge-island-wa.js') as Promise<{ bainbridgeIslandWaConfig: LocaleConfig }>,
      'washington-state': () => import('./locale-configs/washington-state.js') as Promise<{ washingtonStateConfig: LocaleConfig }>,
      'madison-wi': () => import('./locale-configs/madison-wi.js') as Promise<{ madisonWiConfig: LocaleConfig }>,
      'wisconsin': () => import('./locale-configs/wisconsin.js') as Promise<{ wisconsinConfig: LocaleConfig }>,
      'bend-or': () => import('./locale-configs/bend-or.js') as Promise<{ bendOrConfig: LocaleConfig }>,
      'milwaukee-wi': () => import('./locale-configs/milwaukee-wi.js') as Promise<{ milwaukeeWiConfig: LocaleConfig }>,
      'akron-oh': () => import('./locale-configs/akron-oh.js') as Promise<{ akronOhConfig: LocaleConfig }>,
      'ohio': () => import('./locale-configs/ohio.js') as Promise<{ ohioConfig: LocaleConfig }>,
      'vacaville-ca': () => import('./locale-configs/vacaville-ca.js') as Promise<{ vacavilleCaConfig: LocaleConfig }>,
  };

  const loader = supportedLocales[locale];

  if (loader) {
    // City config — existing path
    const module = await loader();

    // Extract the config from the module (different export names per file)
    const configKeys = ['bloomingtonConfig', 'losAngelesConfig', 'fremontConfig', 'norwichConfig', 'cambridgeMaConfig', 'planoTxConfig', 'portlandOrConfig', 'washingtonDcConfig', 'biloxiMsConfig', 'santaMonicaCaConfig', 'indioCaConfig', 'alexandriaLaConfig', 'louisianaConfig', 'springfieldMoConfig', 'stLouisMoConfig', 'missouriConfig', 'arizonaConfig', 'tucsonAzConfig', 'phoenixAzConfig', 'ashevilleNcConfig', 'northCarolinaConfig', 'westMonroeLaConfig', 'newYorkStateConfig', 'queensNyConfig', 'pennsylvaniaConfig', 'philadelphiaPaConfig', 'pittsburghPaConfig', 'warInIranConfig', 'climateAgreementsConfig', 'bainbridgeIslandWaConfig', 'washingtonStateConfig', 'madisonWiConfig', 'wisconsinConfig', 'bendOrConfig', 'milwaukeeWiConfig', 'akronOhConfig', 'ohioConfig', 'vacavilleCaConfig'];
    for (const key of configKeys) {
      if (module[key]) return { config: module[key] as LocaleConfig };
    }

    throw new Error(`Could not find config export in locale module for "${locale}"`);
  }

  // State config fallback — auto-discover from state-configs/ subdirectory
  try {
    const stateModule = await import(`./locale-configs/state-configs/${locale}.js`);

    // Find the config export (pattern: *Config) and stateFeatures export (pattern: *StateFeatures)
    let config: LocaleConfig | undefined;
    let stateFeatures: string | undefined;

    for (const [key, value] of Object.entries(stateModule)) {
      if (key.endsWith('Config') && value && typeof value === 'object' && 'locale' in (value as Record<string, unknown>)) {
        config = value as LocaleConfig;
      }
      if (key.endsWith('StateFeatures') && typeof value === 'string') {
        stateFeatures = value;
      }
    }

    if (!config) {
      throw new Error(`No config export found in state-configs/${locale}.ts`);
    }

    return { config, stateFeatures };
  } catch (importError: unknown) {
    const err = importError as { code?: string; message?: string };
    if (err.code === 'ERR_MODULE_NOT_FOUND' || err.message?.includes('Cannot find module')) {
      const cityLocales = Object.keys(supportedLocales).join(', ');
      throw new Error(
        `Unknown locale "${locale}". ` +
        `City locales: ${cityLocales}. ` +
        `State locales are auto-discovered from locale-configs/state-configs/{locale}.ts`
      );
    }
    throw importError;
  }
}

// ─── Batch generation ─────────────────────────────────────────────────────────

/**
 * Generates a single batch of questions using the Anthropic API with prompt caching.
 */
async function generateBatch(
  config: LocaleConfig,
  batchIndex: number,
  totalBatches: number,
  sourceDocuments: string[],
  existingExternalIds: Set<string>,
  idOffset: number,
  stateFeatures?: string
): Promise<{ questions: ValidatedQuestion[]; usage: { input: number; output: number; cached: number } }> {
  const batchNumber = batchIndex + 1;
  console.log(`\n--- Batch ${batchNumber}/${totalBatches} ---`);

  // Calculate which topics this batch should focus on
  // Distribute topics evenly across batches
  const topicEntries = Object.entries(config.topicDistribution);
  const topicsPerBatch = Math.ceil(topicEntries.length / totalBatches);
  const batchTopics = topicEntries.slice(
    batchIndex * topicsPerBatch,
    (batchIndex + 1) * topicsPerBatch
  );

  // If we've covered all topics, cycle back to distribute remaining questions
  const activeBatchTopics = batchTopics.length > 0 ? batchTopics : topicEntries;

  const batchTopicDistribution = Object.fromEntries(
    activeBatchTopics.map(([slug]) => [
      slug,
      Math.ceil(config.batchSize / activeBatchTopics.length),
    ])
  );

  // Use state system prompt when stateFeatures is present, otherwise use city system prompt
  let systemPromptText: string;
  if (stateFeatures) {
    const { buildStateSystemPrompt } = await import('./prompts/state-system-prompt.js');
    systemPromptText = buildStateSystemPrompt(config.name, stateFeatures, batchTopicDistribution, config.officeholders, true);
  } else {
    systemPromptText = buildSystemPrompt(config.name, batchTopicDistribution, config.locale, config.officeholders, true);
  }

  // Determine next ID range for this batch, offset above any pre-existing IDs in the DB
  const startId = idOffset + batchIndex * config.batchSize + 1;
  const endId = startId + config.batchSize - 1;

  const userMessage = `Generate ${config.batchSize} civic trivia questions for ${config.name}.

External IDs and required answer positions for this batch:
${answerPositionTable(config, startId, endId)}

Already used external IDs (do not reuse): ${existingExternalIds.size > 0 ? [...existingExternalIds].join(', ') : 'None'}

Topic distribution for this batch:
${Object.entries(batchTopicDistribution).map(([slug, count]) => `- ${slug}: ${count} questions`).join('\n')}

Generate exactly ${config.batchSize} questions. Return ONLY the JSON object with a "questions" array.`;

  // Build messages with prompt caching for source documents
  const messages: MessageParam[] = [];

  if (sourceDocuments.length > 0) {
    // Use prompt caching for source documents — ephemeral cache on large text blocks
    const sourceContent: ContentBlockParam[] = [
      {
        type: 'text',
        text: `Here are the authoritative source documents for ${config.name}. Use these to ensure factual accuracy in your questions:\n\n`,
      },
      ...sourceDocuments.map((doc, idx) => ({
        type: 'text' as const,
        text: doc,
        // Apply cache_control to all source blocks (last one caches the full prefix)
        ...(idx === sourceDocuments.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
      })),
      {
        type: 'text',
        text: `\n\n${userMessage}`,
      },
    ];

    messages.push({ role: 'user', content: sourceContent });
  } else {
    messages.push({ role: 'user', content: userMessage });
  }

  console.log(`  Calling Anthropic API (model: ${MODEL})...`);
  console.log(`  Source documents: ${sourceDocuments.length}`);

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 8192,
    temperature: 0,
    system: systemPromptText,
    messages,
  });

  // Log cache performance metrics
  const usage = response.usage as {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
  };
  console.log(`  Tokens: ${usage.input_tokens} in, ${usage.output_tokens} out`);
  if (usage.cache_creation_input_tokens) {
    console.log(`  Cache created: ${usage.cache_creation_input_tokens} tokens`);
  }
  if (usage.cache_read_input_tokens) {
    console.log(`  Cache read: ${usage.cache_read_input_tokens} tokens (saved!)`);
  }

  const contentBlock = response.content[0];
  if (contentBlock.type !== 'text') {
    throw new Error(`Unexpected response content type: ${contentBlock.type}`);
  }

  // Extract JSON from response (handle potential markdown code blocks)
  const responseText = contentBlock.text.trim();
  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`No JSON object found in response. Response preview: ${responseText.slice(0, 200)}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonMatch[0]);
  } catch (err) {
    throw new Error(`Failed to parse JSON response: ${err instanceof Error ? err.message : err}`);
  }

  // Validate with Zod schema
  const validated = BatchSchema.parse(parsed);

  // Print batch summary
  const byDifficulty = { easy: 0, medium: 0, hard: 0 };
  const byTopic: Record<string, number> = {};
  for (const q of validated.questions) {
    byDifficulty[q.difficulty]++;
    byTopic[q.topicCategory] = (byTopic[q.topicCategory] ?? 0) + 1;
  }

  console.log(`  Generated: ${validated.questions.length} questions`);
  console.log(`  Difficulty: easy=${byDifficulty.easy}, medium=${byDifficulty.medium}, hard=${byDifficulty.hard}`);
  console.log(`  By topic: ${Object.entries(byTopic).map(([t, n]) => `${t}=${n}`).join(', ')}`);

  return {
    questions: validated.questions,
    usage: {
      input: usage.input_tokens,
      output: usage.output_tokens,
      cached: usage.cache_read_input_tokens || 0,
    },
  };
}

// ─── Cost calculation helper ──────────────────────────────────────────────────

/**
 * Calculate estimated cost for Claude API usage.
 * Based on Claude 3.5 Sonnet pricing (as of 2024):
 * - Input: $3 per million tokens
 * - Output: $15 per million tokens
 * - Cached input: $0.30 per million tokens (90% discount)
 */
function calculateCost(inputTokens: number, outputTokens: number, cachedTokens: number): number {
  const inputCost = (inputTokens / 1_000_000) * 3.0;
  const outputCost = (outputTokens / 1_000_000) * 15.0;
  const cachedCost = (cachedTokens / 1_000_000) * 0.30;
  return inputCost + outputCost + cachedCost;
}

// ─── Within-collection semantic dedup ─────────────────────────────────────────

/**
 * Runs semantic near-duplicate detection scoped to the current collection only.
 * Called automatically after all batches are seeded (non-dry-run mode).
 *
 * Guards:
 * - Skips if OPENAI_API_KEY is not set (prints warning, does not crash)
 * - Skips if fewer than 2 questions exist in the collection
 * - Archives only questions in clusters where recommendation.archive has entries
 */
async function runWithinCollectionSemanticDedup(collectionSlug: string): Promise<void> {
  if (!process.env.OPENAI_API_KEY) {
    console.log('\n[Semantic Dedup] Skipping — OPENAI_API_KEY not set.');
    return;
  }

  console.log('\n[Step 5] Running within-collection semantic near-duplicate detection...');

  const { db } = await import('../../db/index.js');
  const { questions, collections, collectionQuestions } = await import('../../db/schema.js');
  const { sql, eq } = await import('drizzle-orm');

  // Scoped by collection, not by external-id prefix. A prefix does not identify
  // a collection: `ind` is shared by Indiana and Indio CA, and five collections
  // use more than one. Selecting by prefix here compared two collections'
  // questions against each other and flagged the loser as a near-duplicate of a
  // question in a different collection.
  const rows = await db
    .select({
      id: questions.id,
      externalId: questions.externalId,
      text: questions.text,
      options: questions.options,
      correctAnswer: questions.correctAnswer,
      qualityScore: questions.qualityScore,
    })
    .from(questions)
    .innerJoin(collectionQuestions, eq(questions.id, collectionQuestions.questionId))
    .innerJoin(collections, eq(collections.id, collectionQuestions.collectionId))
    .where(sql`${collections.slug} = ${collectionSlug} AND ${questions.status} IN ('draft', 'active')`);

  if (rows.length < 2) {
    console.log(`  [Semantic Dedup] Only ${rows.length} questions found — skipping (need at least 2).`);
    return;
  }

  console.log(`  Embedding ${rows.length} questions...`);

  // Load embedding infrastructure via dynamic import (ESM-safe pattern)
  const { OpenAIEmbeddingService } = await import('../../services/embeddings/OpenAIEmbeddingService.js');
  const { SemanticDupDetector } = await import('../../services/embeddings/SemanticDupDetector.js');
  const { ClusterBuilder } = await import('../../services/embeddings/ClusterBuilder.js');
  const { resolve } = await import('path');
  const cacheDir = resolve(process.cwd(), '..', '.embedding-cache');
  const embeddingService = new OpenAIEmbeddingService({ apiKey: process.env.OPENAI_API_KEY!, cacheDir });

  // Map DB rows to QuestionForDedup shape
  const questionsForDedup = rows.map((r) => ({
    externalId: r.externalId,
    text: r.text,
    options: r.options as string[],
    correctAnswer: r.correctAnswer,
    qualityScore: r.qualityScore,
    collections: [collectionSlug],
  }));

  const textsToEmbed = questionsForDedup.map((q) => ({
    id: q.externalId,
    text: SemanticDupDetector.prepareTextForEmbedding(q),
  }));

  const embeddings = await embeddingService.embedBatch(textsToEmbed);
  embeddingService.saveCache();

  // Find near-duplicate pairs within this collection only
  const pairs = SemanticDupDetector.findAllPairs(questionsForDedup, embeddings, 'near-duplicate');

  if (pairs.length === 0) {
    console.log('  [Semantic Dedup] No near-duplicate pairs found. Collection looks clean.');
    return;
  }

  // Build clusters — within-collection, so tierMap is empty (quality score + externalId breaks ties)
  const tierMap = new Map<string, string>();
  const clusterBuilder = new ClusterBuilder(tierMap as any);
  const questionMap = new Map(questionsForDedup.map((q) => [q.externalId, q]));
  const clusters = clusterBuilder.buildClusters(pairs, questionMap as any);

  let totalArchived = 0;

  for (const cluster of clusters) {
    if (cluster.recommendation.archive.length === 0) {
      continue;
    }

    // Compute the max similarity score for this cluster (for logging)
    const maxScore = cluster.similarities.reduce((max, s) => Math.max(max, s.score), 0);

    for (const archiveId of cluster.recommendation.archive) {
      try {
        await db
          .update(questions)
          .set({ status: 'archived' })
          .where(sql`${questions.externalId} = ${archiveId}`);

        console.log(
          `  [Semantic Dedup] Archived ${archiveId} (cluster ${cluster.clusterId}, score ${maxScore.toFixed(3)}, kept ${cluster.recommendation.keep})`
        );
        totalArchived++;
      } catch (err) {
        console.error(`  [Semantic Dedup] Failed to archive ${archiveId}:`, err instanceof Error ? err.message : err);
        // Continue with remaining questions — don't abort the step
      }
    }
  }

  console.log(
    `  [Semantic Dedup] Complete: ${clusters.length} duplicate cluster(s) found, ${totalArchived} question(s) archived.`
  );
}

// ─── Officeholder expiresAt seeder ───────────────────────────────────────────

/**
 * After questions are seeded to the database, scan question text for officeholder
 * names and set expiresAt to the officeholder's termEnd date.
 *
 * Only touches questions with expiresAt IS NULL to avoid overwriting manually
 * corrected dates. Runs on draft AND active questions for this collection.
 */
async function seedOfficeholderExpiresAt(
  config: LocaleConfig,
  officeholders: OfficeholderEntry[]
): Promise<{ updated: number }> {
  if (officeholders.length === 0) return { updated: 0 };

  const { db: dbSeeder } = await import('../../db/index.js');
  const { questions: questionsSeeder, collections: collectionsSeeder, collectionQuestions: cqSeeder } =
    await import('../../db/schema.js');
  const { sql: sqlSeeder, eq: eqSeeder } = await import('drizzle-orm');

  // Scoped by collection, not by external-id prefix — selecting by prefix here
  // stamped expiresAt on another collection's rows.
  const rows = await dbSeeder
    .select({
      id: questionsSeeder.id,
      externalId: questionsSeeder.externalId,
      text: questionsSeeder.text,
    })
    .from(questionsSeeder)
    .innerJoin(cqSeeder, eqSeeder(questionsSeeder.id, cqSeeder.questionId))
    .innerJoin(collectionsSeeder, eqSeeder(collectionsSeeder.id, cqSeeder.collectionId))
    .where(
      sqlSeeder`${collectionsSeeder.slug} = ${config.collectionSlug}
        AND ${questionsSeeder.status} IN ('draft', 'active')
        AND ${questionsSeeder.expiresAt} IS NULL`
    );

  let updated = 0;

  for (const official of officeholders) {
    const nameLower = official.name.toLowerCase();
    const termEnd = new Date(official.termEnd);

    if (isNaN(termEnd.getTime())) {
      console.warn(`  [Officeholder seeder] WARNING: Invalid termEnd "${official.termEnd}" for ${official.name} — skipping`);
      continue;
    }

    const matches = rows.filter(q => q.text.toLowerCase().includes(nameLower));

    for (const q of matches) {
      await dbSeeder
        .update(questionsSeeder)
        .set({ expiresAt: termEnd })
        .where(sqlSeeder`${questionsSeeder.id} = ${q.id}`);

      console.log(`  [Officeholder seeder] Set expiresAt ${official.termEnd.split('T')[0]} on ${q.externalId} (matched: ${official.name})`);
      updated++;
    }
  }

  return { updated };
}

// ─── External ID minting ───────────────────────────────────────────────────────

/**
 * The single place this file builds an external ID. Legacy collections
 * (`config.externalIdPrefix` set) keep their three-digit `prefix-NNN` shape;
 * new-scheme collections mint `slug_NNNN` via `mintExternalId`.
 */
function mintFor(config: { externalIdPrefix?: string; collectionSlug: string }, seq: number): string {
  return mintForConfig(config, seq);
}


// ─── Main orchestrator ────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = parseArgs();

  if (args.help) {
    printHelp();
    process.exit(0);
  }

  if (!args.locale) {
    console.error('Error: --locale is required');
    printHelp();
    process.exit(1);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Error: ANTHROPIC_API_KEY environment variable not set');
    console.error('Add ANTHROPIC_API_KEY=sk-... to backend/.env');
    process.exit(1);
  }

  console.log(`\nCivic Trivia Question Generator`);
  console.log(`================================`);
  console.log(`Locale: ${args.locale}`);
  console.log(`Dry run: ${args.dryRun}`);
  console.log(`Fetch sources: ${args.fetchSources}`);
  if (args.batch !== null) console.log(`Batch: ${args.batch}`);

  // Load locale config (city or state via auto-discovery)
  const { config, stateFeatures } = await loadLocaleConfig(args.locale);
  const actualTarget = Math.ceil(config.targetQuestions * (config.overshootFactor ?? 1.0));
  console.log(`\nConfig: ${config.name}`);
  if (stateFeatures) {
    console.log(`Type: State collection (using state system prompt)`);
  }
  console.log(`Target: ${config.targetQuestions} questions (${actualTarget} with overshoot) in ${Math.ceil(actualTarget / config.batchSize)} batches`);

  // Paths
  const dataDir = join(process.cwd(), 'src/scripts/data/sources', args.locale);

  // Step 1: Fetch source documents if requested
  if (args.fetchSources) {
    console.log(`\n[Step 1] Fetching RAG sources...`);
    mkdirSync(dataDir, { recursive: true });
    await fetchSources(config.sourceUrls, dataDir);
  }

  // Step 2: Load source documents for RAG
  console.log(`\n[Step 2] Loading source documents...`);
  const sourceDocuments = await loadSourceDocuments(dataDir);

  if (sourceDocuments.length === 0) {
    console.log('  No source documents found. Proceeding without RAG (AI will rely on training data).');
    console.log('  Tip: Run with --fetch-sources to download authoritative sources first.');
  }

  // Step 3: Set up database (unless dry run)
  let collectionId: number | null = null;
  let topicIdMap: Record<string, number> = {};

  if (!args.dryRun) {
    console.log(`\n[Step 3] Setting up database topics...`);
    const { ensureLocaleTopics } = await import('./utils/seed-questions.js');
    topicIdMap = await ensureLocaleTopics(config.collectionSlug, config.topicCategories);

    // Get collection ID
    const { db } = await import('../../db/index.js');
    const { collections } = await import('../../db/schema.js');
    const { eq } = await import('drizzle-orm');
    const [col] = await db.select({ id: collections.id }).from(collections).where(eq(collections.slug, config.collectionSlug)).limit(1);
    if (!col) throw new Error(`Collection not found: ${config.collectionSlug}`);
    collectionId = col.id;
    console.log(`  Collection ID: ${collectionId}`);
  }

  // Step 4: Generate questions in batches
  console.log(`\n[Step 4] Generating questions...`);

  const totalBatches = Math.ceil(actualTarget / config.batchSize);
  const batchesToRun = args.batch !== null
    ? [args.batch - 1] // Convert 1-indexed to 0-indexed
    : Array.from({ length: totalBatches }, (_, i) => i);

  const allGenerated: ValidatedQuestion[] = [];
  const allPassed: ValidatedQuestion[] = [];
  const existingIds = new Set<string>();

  // Determine ID offset: start above the highest sequence already present in
  // this collection's ID NAMESPACE, including archived rows — external_id has a
  // UNIQUE constraint, so a reused number is an insert failure.
  //
  // DELIBERATELY NOT scoped by collection_id, unlike the dedup and expiry
  // queries above. External IDs must be unique per NAMESPACE, not per
  // collection. If two collections ever share one (Indiana and Indio CA both
  // use `ind`), scoping this by collection is exactly what would mint a
  // duplicate. This reads like the same bug as its neighbours and is not.
  let idOffset = 0;
  if (!args.dryRun && collectionId !== null) {
    const { db: dbForOffset } = await import('../../db/index.js');
    const { questions: questionsForOffset } = await import('../../db/schema.js');
    const { sql: sqlForOffset } = await import('drizzle-orm');
    const { nextSequence, collectionKeyOf } = await import('./externalIdentity.js');

    const namespace = config.externalIdPrefix || config.collectionSlug;
    const maxIdRows = await dbForOffset
      .select({ externalId: questionsForOffset.externalId })
      .from(questionsForOffset)
      .where(
        sqlForOffset`split_part(${questionsForOffset.externalId}, '_', 1) = ${namespace}
                     OR split_part(${questionsForOffset.externalId}, '-', 1) = ${namespace}`
      );

    if (maxIdRows.length > 0) {
      const maxNum = maxIdRows.reduce((max, row) => {
        const tail = row.externalId.slice(collectionKeyOf(row.externalId).length + 1);
        const num = parseInt(tail, 10);
        return Math.max(max, Number.isNaN(num) ? 0 : num);
      }, 0);
      idOffset = maxNum;
      console.log(`  ID offset: ${idOffset} (next is ${mintFor(config, nextSequence(idOffset))})`);
    }
  }
  let totalSeeded = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let totalValidationAttempts = 0;
  let totalFailed = 0;
  const violationsByRule: Record<string, number> = {};
  const successByAttempt: Record<number, number> = {};

  // Initialize duplicate detector with existing questions from the data file
  const duplicateDetector = new DuplicateDetector();
  try {
    const { readFileSync } = await import('fs');
    const dataFilePath = join(process.cwd(), 'src/data', `${config.collectionSlug}-questions.json`);
    const existingData = JSON.parse(readFileSync(dataFilePath, 'utf-8'));
    if (existingData.questions && Array.isArray(existingData.questions)) {
      duplicateDetector.loadExisting(existingData.questions);
      console.log(`  Loaded ${duplicateDetector.size} existing questions for duplicate detection`);
    }
  } catch {
    console.log(`  No existing data file found — duplicate detection will only check within batch`);
  }

  // Performance tracking for report
  const performanceStart = Date.now();
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCachedTokens = 0;
  let totalApiCalls = 0;

  // Define regenerateFn for quality validation retry loop
  // stateFeatures is captured from loadLocaleConfig result above and used here
  // for state collections to ensure the correct (state) system prompt is used on retries.
  const regenerateFn: RegenerateFn = async (failedQuestion, violationMessages) => {
    console.log(`    Regenerating question with feedback...`);

    const userMessage = `This question failed quality validation with the following issues:

${violationMessages}

Please fix the question and return a single question in the same JSON format. The question must:
- Follow all quality guidelines embedded in the system prompt
- Address the specific violations listed above
- Maintain the same external ID: ${failedQuestion.externalId}
- Stay in the topic category: ${failedQuestion.topicCategory}
- Place the correct answer at position ${'ABCD'[targetPosition(failedQuestion.externalId)]}, per the Answer position rules in the system prompt

Return ONLY a JSON object with a "questions" array containing exactly 1 question.`;

    // Build messages with prompt caching.
    //
    // COST: source documents are re-sent on every retry. "Already cached" makes
    // that cheaper, not free — cache reads are still billed, and the retry loop
    // is where the money goes. Measured on the Akron and Ohio pilot runs
    // (2026-09-30): 351 of 357 API calls were single-question retries, carrying
    // ~31K cached tokens each, which was ~57% of a $2.93 collection.
    //
    // Most violations are about the SHAPE of a question, not its facts, and a
    // model does not need 30K characters of source material to stop asking
    // "in what year was...". Measured across both pilot runs: duplicate-text
    // 239, pure-lookup 93, nested-options 7, address-phone 3,
    // ambiguous-answers 2, vague-qualifiers 1.
    //
    // duplicate-text is the exception that KEEPS its sources: the fix is to
    // write a genuinely different question, which needs material to draw on.
    const FACTUAL_VIOLATIONS = ['duplicate-text', 'source-drift', 'anachronism'];
    const needsSources = FACTUAL_VIOLATIONS.some(v => violationMessages.includes(v));

    const messages: MessageParam[] = [];

    if (sourceDocuments.length > 0 && needsSources) {
      const sourceContent: ContentBlockParam[] = [
        {
          type: 'text',
          text: `Here are the authoritative source documents for ${config.name}. Use these to ensure factual accuracy:\n\n`,
        },
        ...sourceDocuments.map((doc, idx) => ({
          type: 'text' as const,
          text: doc,
          ...(idx === sourceDocuments.length - 1 ? { cache_control: { type: 'ephemeral' as const } } : {}),
        })),
        {
          type: 'text',
          text: `\n\n${userMessage}`,
        },
      ];

      messages.push({ role: 'user', content: sourceContent });
    } else {
      messages.push({ role: 'user', content: userMessage });
    }

    // Use state system prompt when stateFeatures is present, otherwise use city system prompt
    let systemPromptText: string;
    if (stateFeatures) {
      const { buildStateSystemPrompt } = await import('./prompts/state-system-prompt.js');
      systemPromptText = buildStateSystemPrompt(config.name, stateFeatures, config.topicDistribution, config.officeholders, true);
    } else {
      systemPromptText = buildSystemPrompt(config.name, config.topicDistribution, config.locale, config.officeholders, true);
    }

    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 8192,
      temperature: 0,
      system: systemPromptText,
      messages,
    });

    totalApiCalls++;

    const usage = response.usage as {
      input_tokens: number;
      output_tokens: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };

    totalInputTokens += usage.input_tokens;
    totalOutputTokens += usage.output_tokens;
    if (usage.cache_read_input_tokens) totalCachedTokens += usage.cache_read_input_tokens;

    const contentBlock = response.content[0];
    if (contentBlock.type !== 'text') {
      throw new Error(`Unexpected response content type: ${contentBlock.type}`);
    }

    const responseText = contentBlock.text.trim();
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error(`No JSON object found in response.`);
    }

    const parsed = JSON.parse(jsonMatch[0]);

    // For regeneration, we expect a single question, not a batch
    // Try to parse as a batch first (with questions array)
    if (parsed.questions && Array.isArray(parsed.questions)) {
      if (parsed.questions.length !== 1) {
        throw new Error(`Expected 1 question, got ${parsed.questions.length}`);
      }
      return QuestionSchema.parse(parsed.questions[0]);
    }

    // Otherwise parse as a single question object
    return QuestionSchema.parse(parsed);
  };

  for (const batchIndex of batchesToRun) {
    try {
      const batchResult = await generateBatch(
        config,
        batchIndex,
        totalBatches,
        sourceDocuments,
        existingIds,
        idOffset,
        stateFeatures
      );

      totalApiCalls++;
      totalInputTokens += batchResult.usage.input;
      totalOutputTokens += batchResult.usage.output;
      totalCachedTokens += batchResult.usage.cached;

      // Track generated IDs
      for (const q of batchResult.questions) existingIds.add(q.externalId);
      allGenerated.push(...batchResult.questions);

      // Run quality validation with retry loop
      console.log(`\n  Running quality validation for batch ${batchIndex + 1}...`);
      const validationResult = await validateAndRetry(batchResult.questions, regenerateFn, {
        maxRetries: 3,
        skipUrlCheck: true, // Skip URL checks during generation for speed
        duplicateDetector,
      });

      // Track stats
      totalValidationAttempts += validationResult.stats.totalAttempts;
      totalFailed += validationResult.failed.length;
      for (const [rule, count] of Object.entries(validationResult.stats.violationsByRule)) {
        violationsByRule[rule] = (violationsByRule[rule] || 0) + count;
      }
      for (const [attempt, count] of Object.entries(validationResult.stats.successByAttempt)) {
        const attemptNum = parseInt(attempt, 10);
        successByAttempt[attemptNum] = (successByAttempt[attemptNum] || 0) + count;
      }

      allPassed.push(...validationResult.passed);

      // Seed only questions that passed validation
      if (!args.dryRun && collectionId !== null) {
        const { seedQuestionBatch } = await import('./utils/seed-questions.js');
        const result = await seedQuestionBatch(validationResult.passed, collectionId, topicIdMap);
        totalSeeded += result.seeded;
        totalSkipped += result.skipped;
      }

      // After seeding, set expiresAt on questions whose text mentions an officeholder by name
      if (!args.dryRun && config.officeholders && config.officeholders.length > 0) {
        const { updated } = await seedOfficeholderExpiresAt(config, config.officeholders);
        if (updated > 0) {
          console.log(`  Officeholder expiresAt seeded: ${updated} question(s) updated`);
        }
      }

      console.log(`  Validation complete: ${validationResult.passed.length} passed, ${validationResult.failed.length} failed`);

      // Brief pause between batches to respect rate limits
      if (batchesToRun.indexOf(batchIndex) < batchesToRun.length - 1) {
        console.log('  Pausing 2s between batches...');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    } catch (error) {
      totalErrors++;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`  Batch ${batchIndex + 1} failed: ${message}`);

      // Continue to next batch
    }
  }

  // Calculate performance metrics
  const performanceDuration = Date.now() - performanceStart;

  // Difficulty and topic breakdown (use allPassed for accurate seeded stats)
  const totalByDiff = { easy: 0, medium: 0, hard: 0 };
  const totalByTopic: Record<string, number> = {};
  for (const q of allPassed) {
    totalByDiff[q.difficulty]++;
    totalByTopic[q.topicCategory] = (totalByTopic[q.topicCategory] ?? 0) + 1;
  }

  // Create and save generation report
  if (!args.dryRun) {
    const report = createReport(
      config.collectionSlug,
      {
        targetQuestions: actualTarget,
        batchSize: config.batchSize,
        maxRetries: 3,
      },
      {
        passed: allPassed,
        failed: [],
        stats: {
          totalAttempts: totalValidationAttempts,
          successByAttempt,
          violationsByRule,
        },
      },
      {
        totalDurationMs: performanceDuration,
        apiCalls: totalApiCalls,
        tokensUsed: {
          input: totalInputTokens,
          output: totalOutputTokens,
          cached: totalCachedTokens,
        },
        estimatedCostUsd: calculateCost(totalInputTokens, totalOutputTokens, totalCachedTokens),
      },
      {
        byDifficulty: totalByDiff,
        byTopic: totalByTopic,
      }
    );

    await saveReport(report);
  }

  // Step 5: Run within-collection semantic dedup (skips gracefully if no OPENAI_API_KEY)
  if (!args.dryRun) {
    await runWithinCollectionSemanticDedup(config.collectionSlug);
  }

  // Final summary
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Generation Complete`);
  console.log(`${'='.repeat(60)}`);
  console.log(`Total generated: ${allGenerated.length} questions`);
  console.log(`Passed validation: ${allPassed.length} questions`);
  console.log(`Failed validation: ${totalFailed} questions`);
  console.log(`Batches with errors: ${totalErrors}`);

  if (!args.dryRun) {
    console.log(`Seeded to database: ${totalSeeded}`);
    console.log(`Skipped (duplicates): ${totalSkipped}`);
    console.log(`\nQuestions are in 'draft' status — activate via admin panel.`);
  } else {
    console.log(`\n[DRY RUN] No questions were seeded to database.`);
  }

  // Quality validation summary
  console.log(`\nQuality Validation:`);
  console.log(`  Total attempts: ${totalValidationAttempts}`);
  console.log(`  Success by attempt: ${Object.entries(successByAttempt).map(([a, c]) => `attempt ${a}=${c}`).join(', ')}`);
  if (Object.keys(violationsByRule).length > 0) {
    console.log(`  Violations by rule: ${Object.entries(violationsByRule).map(([r, c]) => `${r}=${c}`).join(', ')}`);
  }

  // Difficulty breakdown
  if (allPassed.length > 0) {
    console.log(`\nDifficulty breakdown:`);
    console.log(`  Easy:   ${totalByDiff.easy} (${Math.round(totalByDiff.easy / allPassed.length * 100)}%)`);
    console.log(`  Medium: ${totalByDiff.medium} (${Math.round(totalByDiff.medium / allPassed.length * 100)}%)`);
    console.log(`  Hard:   ${totalByDiff.hard} (${Math.round(totalByDiff.hard / allPassed.length * 100)}%)`);

    console.log(`\nBy topic:`);
    for (const [topic, count] of Object.entries(totalByTopic).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${topic}: ${count}`);
    }
  }

  // Performance summary
  console.log(`\nPerformance:`);
  console.log(`  Duration: ${Math.round(performanceDuration / 1000)}s`);
  console.log(`  API calls: ${totalApiCalls}`);
  console.log(`  Tokens: ${totalInputTokens} in, ${totalOutputTokens} out, ${totalCachedTokens} cached`);
  console.log(`  Estimated cost: $${calculateCost(totalInputTokens, totalOutputTokens, totalCachedTokens).toFixed(2)}`);
}

main().catch((error) => {
  console.error('\nFatal error:', error instanceof Error ? error.message : error);
  process.exit(1);
});
