import type { Message } from '@gab/model';
import { ASSET_KINDS, mappingDraft } from '@gab/proposal/mapping';
import { LAYER_READER } from '@gab/text/geojson';
import { TABLE_READER } from '@gab/text/xlsx';
import { fileSchemaSample } from '@gab/tools/file-schema-sample';
import { mappingVocabulary, proposeMappingOf } from '@gab/tools/propose-mapping';
import { tableFormatOf } from '@gab/tools/table';
import { callTool, type Session, type Tool } from '@gab/tools/tool';
import { z } from 'zod';

import { JobStop, type AgentContext, type AgentResult, type RunnerAgent } from '../agents.ts';
import { readMapperConfig, type MapperConfig } from '../reader-config.ts';
import { promptOf, withinBudget } from '../tool-turn.ts';
import { isRecipeHost, RECIPE_AGENT, recipeOf } from './recipes.ts';

const MAPPER_NAME = 'mapper';
const VERSION = 'v4';

// The readers that make a text set: the text of a set starts with the version of its reader.
const TABLE_SETS = [TABLE_READER, LAYER_READER];

interface MapperOptions {
  /** The tools of the mapper. A test gives a stub for each one. */
  readonly tools?: {
    readonly fileSchemaSample: Tool;
    readonly proposeMapping: (modelCallId: string) => Tool;
  };
  /** The text of the prompt. The default is the versioned file beside this one. */
  readonly prompt?: string;
}

const answer = z.strictObject({ mapping: mappingDraft });

const sampled = z.object({ headerSig: z.string(), header: z.array(z.string()) });

const documentRow = z.array(z.object({ mime: z.string().nullable(), uri: z.string().nullable() }));

const textSetRow = z.array(z.object({ text_set: z.string().nullable() }));

const TEXT_SET = 'SELECT text_set FROM public.jobs WHERE id = $1::uuid';

const loadRow = z.array(z.object({ id: z.uuid().nullable() }));

const MIME = 'SELECT mime, uri FROM public.documents WHERE id = $1::text';

// The call of a recipe is a call of no model: no endpoint, no model name and no token.
const RECIPE_CALL = `SELECT public.record_model_call($1::text, $2::text, 'none', 'none',
  encode(sha256(convert_to($3::text, 'UTF8')), 'hex'), 0, 'ok', $4::uuid, NULL, 0, 0)::text AS id`;

// True when an accepted mapping of the document is the mapping of this recipe.
const RECIPE_HELD = `SELECT 1 FROM public.proposals p
  WHERE p.op = 'map_document' AND p.status = 'accepted'
    AND p.src[1]::text = $1::text AND p.payload->>'table' = $2::text`;

const REUSE = 'SELECT public.enqueue_mapped_load($1::text, $2::text, $3::boolean)::text AS id';

/** The mapper. It reads the header and the first rows of one table, and the model proposes how
 * the columns map. A second file of the same header from the same host takes the mapping that the
 * operator accepted, and no model reads it. */
export const makeMapper = (config: MapperConfig, options: MapperOptions = {}): RunnerAgent => {
  const tools = options.tools ?? { fileSchemaSample, proposeMapping: proposeMappingOf };
  const prompt = promptOf(options.prompt, new URL('./prompt.md', import.meta.url));

  const run = async (context: AgentContext): Promise<AgentResult> => {
    const { job } = context;
    if (job.kind !== 'map_structured') throw new JobStop(`the mapper runs no job of ${job.kind}`);
    const document = job.documentId;
    const session: Session = { query: (text, values) => context.db.query(text, values) };

    const [held] = documentRow.parse((await context.db.query(MIME, [document])).rows);
    if (held === undefined) throw new JobStop(`the record holds no document ${document}`);
    // A named text set of a workbook, of a GeoJSON layer or of a headless CSV is a table by its making, so it needs
    // no CSV type.
    const [named] = textSetRow.parse((await context.db.query(TEXT_SET, [job.id])).rows);
    const textSet = named?.text_set ?? undefined;
    if (textSet !== undefined && !TABLE_SETS.some((reader) => textSet.startsWith(`${reader}|`)))
      throw new JobStop(
        `the mapper reads a workbook, layer or CSV text set, and ${textSet} is not one`,
      );
    // A format is mapped when code can give each row a span in a stored page: a CSV, a TSV and
    // an SDMX-CSV table are each one page of text with a row on each line, and a JSON answer with
    // a data list gives each element a span.
    if (textSet === undefined && tableFormatOf(held.mime) === undefined)
      throw new JobStop(
        `the mapper reads a CSV, TSV, SDMX-CSV or JSON data table only, and document ${document} is ` +
          (held.mime ?? 'of no type'),
      );

    const read = await callTool(tools.fileSchemaSample, session, { document, textSet });
    if (!read.ok) throw new JobStop(read.refusal);
    const { headerSig, header } = sampled.parse(read.output);

    // A file that an accepted mapping already fits is loaded with no model. A job that runs again
    // meets the load that its first run queued, and the door returns it. A table that a recipe
    // knows takes only the mapping of its own document: two files of one host can share a header
    // and give another measure. A table of a recipe host that no recipe knows also takes only its
    // own mapping, so that a recipe mapping of another address never loads it.
    const recipe = recipeOf(held.uri, header);
    const ownOnly = recipe !== undefined || isRecipeHost(held.uri);
    // A recipe that is newer than the accepted mapping of its document replaces it: the older
    // mapping is not applied again, and the recipe is proposed below.
    const stale =
      recipe !== undefined &&
      (await context.db.query(RECIPE_HELD, [document, recipe.table])).rows.length === 0;
    const [reused] = stale
      ? []
      : loadRow.parse((await context.db.query(REUSE, [document, headerSig, ownOnly])).rows);
    if (reused !== undefined && reused.id !== null) return { refusals: [] };

    // A table that a recipe knows is mapped by code and costs no credit. A refusal of the recipe
    // stops the job: the model never gets a table that a recipe claims.
    if (recipe !== undefined) {
      const [call] = z
        .array(z.object({ id: z.uuid() }))
        .parse(
          (
            await context.db.query(RECIPE_CALL, [
              RECIPE_AGENT.name,
              RECIPE_AGENT.version,
              recipe.table,
              job.id,
            ])
          ).rows,
        );
      if (call === undefined) throw new JobStop('the record kept no call for the recipe');
      const made = await callTool(tools.proposeMapping(call.id), session, {
        document,
        textSet,
        mapping: recipe,
      });
      if (!made.ok) throw new JobStop(`the tool refused the recipe: ${made.refusal}`);
      return { refusals: [] };
    }

    // A refusal of the tool goes back to the model once, with its sentence, and the model gives
    // the mapping again. The second refusal ends the job with that sentence.
    // The model gets the words of the record, so it makes up no type and no key.
    const vocabulary = await mappingVocabulary(session);
    const messages: Message[] = [
      { role: 'system', content: prompt },
      {
        role: 'user',
        content: JSON.stringify({
          ...z.looseObject({}).parse(read.output),
          vocabulary: {
            entityTypes: vocabulary.entityTypes.map((one) => one.key),
            relationTypes: vocabulary.relationTypes.map((one) => one.key),
            identifierKeys: vocabulary.identifierKeys,
            assetKinds: ASSET_KINDS,
          },
        }),
      },
    ];
    for (let retries = 1; ; retries -= 1) {
      const asked = await withinBudget(
        context.ask(config.model, { messages: [...messages], shape: answer }),
        'the token budget of this mapping is spent',
      );
      if (asked.kind === 'call')
        throw new JobStop('the model answered with a tool call, and the mapper offers no tool');
      const made = await callTool(tools.proposeMapping(asked.callId), session, {
        document,
        textSet,
        mapping: asked.value.mapping,
      });
      if (made.ok) return { refusals: [] };
      if (retries === 0) throw new JobStop(`the tool refused the mapping: ${made.refusal}`);
      messages.push(
        { role: 'assistant', content: JSON.stringify(asked.value) },
        {
          role: 'user',
          content:
            `The tool refused the mapping: ${made.refusal}. Give the mapping again, corrected, ` +
            'as {"mapping": {...}}.',
        },
      );
    }
  };

  return {
    name: MAPPER_NAME,
    version: VERSION,
    kind: 'map_structured',
    models: [config.model],
    tokenCap: config.tokenCap,
    run,
  };
};

/** The mapper, or an agent that fails each job with the reason that the configuration is not
 * set. A mapper value that is absent never stops the extraction. */
export const mapperAgentOf = (env: Readonly<Record<string, string | undefined>>): RunnerAgent => {
  try {
    return makeMapper(readMapperConfig(env));
  } catch (fault) {
    const reason = `the mapper is not set up: ${fault instanceof Error ? fault.message : String(fault)}`;
    console.error(reason);
    return {
      name: MAPPER_NAME,
      version: VERSION,
      kind: 'map_structured',
      models: [],
      tokenCap: 1,
      run: () => Promise.reject(new JobStop(reason)),
    };
  }
};
