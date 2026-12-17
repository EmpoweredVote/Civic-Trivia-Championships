/**
 * seed-culver-city-ca.ts
 *
 * One-off seeder for the hand-written Culver City, CA question bank.
 *
 * HOW THE WRITES GET OUT
 * ----------------------
 * Seeding goes through ensureLocaleTopics() and seedQuestionBatch() in
 * utils/seed-questions.ts — the same path the generation pipeline uses, so placeAnswer()
 * runs on the way in. Hand-written INSERT statements would bypass that guard, which is
 * exactly the backfill mistake that left the answer at position A in 78-96% of
 * hand-written batches.
 *
 * This repo's own DATABASE_URL points at the locked-out `ctc_app` role and fails with
 * EAUTHQUERY, so run it with DATABASE_URL overridden to a role that can write
 * (ev-accounts' `ev_api` does). The override is the ONLY difference from the pipeline
 * path — nothing about how questions are written changes.
 *
 * QuestionSchema validation runs first, which is what catches the banned
 * "According to ..." explanation opener, over-length text and malformed ids.
 *
 * Usage:
 *   cd backend && DATABASE_URL="<writable-url>" npx tsx \
 *     src/scripts/content-generation/seed-culver-city-ca.ts
 *   (add --check to validate and report only, touching no database)
 */
import { QuestionSchema } from './question-schema.js';
import { placeAnswer } from '../../services/questionQuality/answerPlacement.js';
import { culverCityCaConfig } from './locale-configs/culver-city-ca.js';
import { culverCityCaQuestions } from './question-sets/culver-city-ca-questions.js';

const COLLECTION_SLUG = 'culver-city-ca';

const args = process.argv.slice(2);
const checkOnly = args.includes('--check');

// ─── 1. Validate every question ───────────────────────────────────────────────
const errors: string[] = [];
const seenIds = new Set<string>();

for (const [i, raw] of culverCityCaQuestions.entries()) {
  const parsed = QuestionSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      errors.push(`[${raw.externalId ?? `index ${i}`}] ${issue.path.join('.')}: ${issue.message}`);
    }
    continue;
  }
  if (seenIds.has(raw.externalId)) errors.push(`[${raw.externalId}] duplicate externalId`);
  seenIds.add(raw.externalId);

  if (!(raw.topicCategory in culverCityCaConfig.topicDistribution)) {
    errors.push(`[${raw.externalId}] topicCategory "${raw.topicCategory}" is not in topicDistribution`);
  }
  if (new Set(raw.options).size !== raw.options.length) {
    errors.push(`[${raw.externalId}] duplicate answer option`);
  }
  // Quality rules this collection is held to, checked here so a violation cannot ship.
  if (/\b(democrat|republican|independent|libertarian|green party)\b/i.test(
    `${raw.text} ${raw.options.join(' ')} ${raw.explanation}`
  )) {
    errors.push(`[${raw.externalId}] contains a political party label`);
  }
  if (raw.options.some((o) => /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/.test(o) || /\b\d+\s+[A-Z][a-z]+\s+(Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Boulevard|Blvd)\b/.test(o))) {
    errors.push(`[${raw.externalId}] an answer option looks like an address or phone number`);
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} validation error(s):\n`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`✓ All ${culverCityCaQuestions.length} questions pass QuestionSchema and local quality rules`);

// ─── 2. Report the distributions that are easy to get wrong ───────────────────
const byTopic = new Map<string, number>();
const byDifficulty = new Map<string, number>();
let expiring = 0;
for (const qn of culverCityCaQuestions) {
  byTopic.set(qn.topicCategory, (byTopic.get(qn.topicCategory) ?? 0) + 1);
  byDifficulty.set(qn.difficulty, (byDifficulty.get(qn.difficulty) ?? 0) + 1);
  if (qn.expiresAt) expiring++;
}

console.log('\nTopic distribution (actual vs config target):');
let topicMismatch = false;
for (const [slug, target] of Object.entries(culverCityCaConfig.topicDistribution)) {
  const actual = byTopic.get(slug) ?? 0;
  const flag = actual === target ? '✓' : '✗';
  if (actual !== target) topicMismatch = true;
  console.log(`  ${flag} ${slug.padEnd(42)} ${String(actual).padStart(3)} / ${target}`);
}

const total = culverCityCaQuestions.length;
console.log('\nDifficulty mix:');
for (const d of ['easy', 'medium', 'hard'] as const) {
  const n = byDifficulty.get(d) ?? 0;
  console.log(`  ${d.padEnd(8)} ${String(n).padStart(3)}  (${((100 * n) / total).toFixed(1)}%)`);
}
console.log(`\nExpiring: ${expiring} / ${total} (${((100 * expiring) / total).toFixed(1)}%)  — target 15-30%, hard floor 10%`);

// One question per officeholder, counted by person, is a standing content rule.
const officeholderHits = new Map<string, string[]>();
for (const person of culverCityCaConfig.officeholders ?? []) {
  const hits = culverCityCaQuestions
    .filter((qn) => `${qn.text} ${qn.options.join(' ')} ${qn.explanation}`.includes(person.name))
    .map((qn) => qn.externalId);
  if (hits.length > 0) officeholderHits.set(person.name, hits);
}
const overLimit = [...officeholderHits].filter(([, hits]) => hits.length > 1);
console.log(`\nOfficeholders referenced: ${officeholderHits.size} of ${(culverCityCaConfig.officeholders ?? []).length}`);
if (overLimit.length) {
  console.log('  ⚠ Referenced in more than one question (review — the rule is one QUESTION per person,');
  console.log('    so appearing as a distractor elsewhere is allowed but worth an eye):');
  for (const [name, hits] of overLimit) console.log(`      ${name}: ${hits.join(', ')}`);
}

// ─── 3. Preview the placement placeAnswer() will apply ────────────────────────
// Previewed here, applied for real inside seedQuestionBatch(). placeAnswer() is a pure
// function of (options, index, externalId), so the preview and the write agree.
const placements = new Map<string, number>();
const positions = new Map<number, number>();
for (const qn of culverCityCaQuestions) {
  const placed = placeAnswer(qn.options, qn.correctAnswer, qn.externalId);
  placements.set(placed.placement, (placements.get(placed.placement) ?? 0) + 1);
  positions.set(placed.correctAnswer, (positions.get(placed.correctAnswer) ?? 0) + 1);
}

console.log('\nAnswer placement (placeAnswer(), seeded on externalId):');
for (const [kind, n] of [...placements].sort()) console.log(`  ${n} ${kind}`);
console.log('Resulting answer positions:');
for (const pos of [0, 1, 2, 3]) {
  const n = positions.get(pos) ?? 0;
  console.log(`  ${'ABCD'[pos]}: ${String(n).padStart(3)}  (${((100 * n) / total).toFixed(1)}%)`);
}
const maxShare = Math.max(...[0, 1, 2, 3].map((p) => (positions.get(p) ?? 0) / total));
console.log(`  peak share ${(100 * maxShare).toFixed(1)}%  — DEFECT above 35%`);

if (topicMismatch) console.log('\n⚠ Topic counts do not match the config targets (see above).');

if (checkOnly) {
  console.log('\n--check: database untouched.');
  process.exit(0);
}

// ─── 4. Seed through the pipeline's own path ──────────────────────────────────
const { db } = await import('../../db/index.js');
const { collections } = await import('../../db/schema.js');
const { eq } = await import('drizzle-orm');
const { ensureLocaleTopics, seedQuestionBatch } = await import('./utils/seed-questions.js');

const [collection] = await db
  .select({ id: collections.id, isActive: collections.isActive })
  .from(collections)
  .where(eq(collections.slug, COLLECTION_SLUG))
  .limit(1);

if (!collection) {
  console.error(`\n✗ Collection "${COLLECTION_SLUG}" not found. Seed the collection row first.`);
  process.exit(1);
}
console.log(`\nCollection ${COLLECTION_SLUG} → id ${collection.id} (is_active: ${collection.isActive})`);

const topicIdMap = await ensureLocaleTopics(COLLECTION_SLUG, culverCityCaConfig.topicCategories);

const batchSize = culverCityCaConfig.batchSize;
let seeded = 0;
let skipped = 0;
for (let i = 0; i < culverCityCaQuestions.length; i += batchSize) {
  const batch = culverCityCaQuestions.slice(i, i + batchSize);
  console.log(`\nBatch ${Math.floor(i / batchSize) + 1} (${batch.length} questions):`);
  const result = await seedQuestionBatch(batch, collection.id, topicIdMap);
  seeded += result.seeded;
  skipped += result.skipped;
}

console.log(`\n✓ Seeded ${seeded}, skipped ${skipped}. Questions are status='draft' until activation.`);
process.exit(0);
