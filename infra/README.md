# infra

The services the project runs on the operator's machine. The decision and its reasons are in
[ADR 0002](../docs/adr/0002-local-runtime.md). Read that before you change anything here.

## First time

1. Start Docker Desktop. Nothing here works until its engine runs.
2. Copy `.env.example` to `.env` and put real values in it. `.env` is never committed. The
   `RAW_STORE_*_KEY` values are necessary: `docker compose` and `pnpm db:reset` stop without them.
   Use only letters, digits, `.`, `_`, `+` and `-` in each key.
3. Start the services:

```
docker compose -f infra/docker-compose.yml up -d
```

## The raw store

SeaweedFS keeps each source file exactly as it arrived, in the private bucket `raw`. It starts
with the other services, and it makes the bucket at start. The accounts and their rights
are in `seaweedfs/s3.json`, and the keys come from `.env`:

- `RAW_STORE_ACCESS_KEY` and `RAW_STORE_SECRET_KEY`: the application. It may put an object in
  `raw` and list `raw`. It may not read, delete or change the bucket.
- `RAW_STORE_ADMIN_ACCESS_KEY` and `RAW_STORE_ADMIN_SECRET_KEY`: the tests. They may read, write
  and list `raw`.
- `RAW_STORE_RESEARCH_ACCESS_KEY` and `RAW_STORE_RESEARCH_SECRET_KEY`: the research workspace. It
  may put an object in `raw`, and nothing else. `research/.env` takes these two values as
  `RAW_STORE_ACCESS_KEY` and `RAW_STORE_SECRET_KEY`.
- `RAW_STORE_READ_ACCESS_KEY` and `RAW_STORE_READ_SECRET_KEY`: the writer, to show a stored image
  on the review page. It may read an object in `raw`, and nothing else.

A caller with no key gets 403. The store keeps its bytes in the named volume `gab-raw-data`.
Any other S3 provider can hold the bucket: set `RAW_STORE_ENDPOINT` and `RAW_STORE_REGION`.

## The search service

SearXNG starts with the other services. It holds no record of the project.

1. `SEARXNG_SECRET` can stay empty: the compose file then uses a fixed value that fits a loopback
   port.
2. Start it: `docker compose -f infra/docker-compose.yml up -d --wait searxng`.
3. Check it: `curl 'http://127.0.0.1:8888/search?q=test&format=json'` answers JSON.

The VPS runs the same service on the Tailscale address. See `vps/README.md`.

## The model service

Every model call goes to OpenRouter. No local service runs it. Put `OPENROUTER_API_KEY` in `.env`.
The key is a paid key. Set a credit limit on it in the OpenRouter dashboard.

## The embedding model

The search by meaning uses a free model that Ollama runs on this PC. No text leaves the PC.

| You want | Run, in the main checkout |
|---|---|
| Get the model, once | `ollama pull bge-m3` |
| Build or complete the index | `pnpm worker index-text` |
| Build it over a night, at a low load | `powershell -ExecutionPolicy Bypass -File tools/index-night.ps1` |
| Check the search against known facts | `pnpm passages:sample` |
| Test a full-text search of the passages, with no index | `pnpm passages:gate` |

Ollama must run for a build and for a search. The worker also completes the index while it runs.
Set `OLLAMA_URL` only when Ollama listens on another address. A change of the model needs an
empty index and a new build.

The night run writes `gab-index.log` in the temporary folder. It stops each Ollama that runs and
starts its own, and it keeps the PC awake. Keep the lid open and the power plugged in, run
no worker at the same time. It needs `nvidia-smi`: with no reading of the GPU temperature it sends
no text. A start after a stop goes on where the first one ended.

## Every day

| You want | Run |
|---|---|
| Start | `docker compose -f infra/docker-compose.yml up -d` |
| Stop, and keep the data | `docker compose -f infra/docker-compose.yml down` |
| See the logs | `docker compose -f infra/docker-compose.yml logs -f db` |
| Open a SQL prompt | `docker compose -f infra/docker-compose.yml exec db psql -U gabriel -d gabriel` |

`down` keeps the data. It lives in the named volumes `gab-db-data` and `gab-raw-data`.

## Destroy the data

```
docker compose -f infra/docker-compose.yml down -v
```

`-v` removes the volumes. There is no undo. `pnpm db:reset` does not call it: it builds only the
test database, `gabriel_test`, again.

## What is where

| Address | Service |
|---|---|
| `127.0.0.1:5432` | PostgreSQL 17, with PostGIS and pgvector |
| `127.0.0.1:3000` | The PostgREST read API, over the `api` schema |
| `127.0.0.1:3001` | The same read API over `gabriel_test`, for the tests |
| `127.0.0.1:9000` | SeaweedFS, the S3 API of the raw store (bucket `raw`) |
| `127.0.0.1:8888` | SearXNG, the engine of `web_search` (`/search?q=test&format=json`) |

Nothing is bound to a public address. Each published port comes from a `GAB_*_PORT` variable in
`.env`, and an absent variable gives the port in this table.

## The AIS collector

Digitraffic Marine keeps no archive, so a per-user Task Scheduler task pulls the AIS answers on a
fixed schedule, with no model, and stores each answer as a document in the record. A line for each
answer goes to a checkpoint file in a folder outside the repository. The task runs only while the
operator is signed in, so a time with the PC off is lost and it is a gap with no reason.

Run the task from a checkout that nothing changes, so a branch switch cannot stop it. The two paths
are absolute: the folder of the checkpoint, and the environment file of the research workspace.

| You want | Run, in that checkout |
|---|---|
| Add or change the task | `powershell -File tools/ais-collector-task.ps1 -Folder <folder> -EnvFile <file>` |
| Read the checkpoint of the last 48 hours | `node tools/ais-collector.ts report <folder> 48` |

## The completeness of the map points

A read-only report gives, for each civil map point, what it needs to be complete, the information
fields around it and the isolated civil groups (ADR 0040).

| You want | Run, in the main checkout |
|---|---|
| The report, with its files in `map-completeness-out/` | `pnpm map:completeness` |

## The ownership chains of the entities under watch

A read-only measure gives, for each entity under watch of the report, the stop of each ownership
chain, the count of each stop with the denominator, the steps with no source and what each share
lacks (ADR 0040). The summary on the console holds counts only. The files hold identifiers of the
record, and they stay on the machine.

| You want | Run, in the main checkout |
|---|---|
| The measure, with its files in `chain-stops-out/` | `pnpm chains:stops` |
| The same measure on the data release of the report, with no database | `node tools/chain-stops.ts --release` |
| Each result of part 5 of the report from a release folder, with its files in `part5-counts-out/` | `pnpm part5:counts <folder>` |
| The same results on the data release that the report names | `pnpm part5:counts` |
| The same results with the entities under watch of the release that the report names, and the chains of a newer release folder | `pnpm part5:counts <folder> --set report` |
| The data file of the figure of part 5, written again | add `--report-data src/features/report/data/chain-ends.csv` |

## The status of the designations

The record holds the status of each designation that the ownership test of the report uses, with
the identifier of its entry in the official list. A read-only check reads the official list files
of the United States, the United Kingdom and the EU again, and it lists each designation whose
status changed after its last read. It also lists each designation that it cannot check: one with
no status, one with no entry identifier, and one whose list file the run did not read. A list file
shows that an entry is absent, and it does not show why: a person reads the act of the authority or
the decision of the court, and proposes the new status. The exit code is 1 when a status changed, when
the record holds a fault, or when the run did not read a list file. A designation with no entry
identifier does not change the exit code.
Run it on the date of publication of the report.

| You want | Run, in the main checkout |
|---|---|
| The check of today, with its files in `designation-status-out/` | `pnpm designations:check` |
| The check on a release folder, with no database | `pnpm designations:check --release <folder>` |
| The check with saved list files (`sdn.csv`, `uk.csv`, `eu.csv`) | `pnpm designations:check --lists <folder>` |
| The check of the intervals on another day | `pnpm designations:check --on <day>` |

## The setup check

The operator connects once and then does nothing, so a silent missing item would look like a dead
wave. A read-only check names each missing item of the person steps of the wave, and it changes no
setting. It prints only names and statuses, never a value, and it exits with 1 when an item is
missing. An item that only a person can do has the words "a person only". An unsigned list reports
`waiting_signature`, and a missing proxy key reports `not_set`: neither one is a fault.

| You want | Run |
|---|---|
| Read the setup | `node --env-file=<research environment file> tools/setup-check.ts <signed list file>` |

## The supervisor tick

The tenfold wave has no long-lived orchestrator, because a long-lived process can die and then a
person must restart it. A per-user Task Scheduler task starts one short tick at logon and each 5
minutes. The tick holds no model. It reads the ended workers, moves one ticket, starts one worker
up to the cap, writes the status file, and sends a Windows notification while an alarm is open. It
also starts one resume worker when the state file of the start session says "not closed" and has
no change for 30 minutes.

Only the tick writes state, and a state file stays read-only between ticks. Each change from
outside, such as an operator answer or a new ticket, is a request file in the inbox of the state
folder. The tick accepts it or refuses it. A worker gets no state: it prints a verdict, and the tick
reads it.

The state folder is outside the repository. It holds the settings file `supervisor.json`: the worker
`command`, `args`, `workDir` and `env`, the `cap`, the `services`, and `waveStart` with `stateFile`,
`prompt` and `liveMatch`. Run the task from a checkout that nothing changes.

A service of the settings has a `name`, an `address` (`host:port`) and an optional `repair` (`command`,
`args`, `workDir`). While a service does not answer, the tick starts no worker and starts its repair. A
worker that fails because of the stop, or because of a failed DNS name or network, costs no attempt:
the ticket holds and tries again. The alarm fires only if a service stays down or the same ticket holds
again and again, because the first stop of a service needs no person. Put no secret in `env`: the tick
copies it to a file of each worker.

| You want | Run, in that checkout |
|---|---|
| Add or change the task | `powershell -File tools/supervisor-tick-task.ps1 -StateDir <folder>` |
| Run one tick now | `powershell -File tools/supervisor-tick.ps1 -StateDir <folder>` |
| Run the gate on the session stack of a worktree | `node tools/supervisor-gate.ts --out <new folder> --checkpoint <file of the collector>` |

The host leases and the ceiling of the paid proxy are files in one folder (`packages/tools/src/host-lease.ts`). Set `GAB_STATE_DIR` to the state folder for the `gab` server and each worker, so each process reads the same state. The ledger stops each call to the proxy at the ceiling, and a stopped ticket gets a line in `blocked.md` in that folder. The proxy reads `BRIGHTDATA_API_KEY` and `BRIGHTDATA_ZONE`.

The gate proves that the loop recovers with no person: one clean run and one run for each fault (the
database, the `gab` server, DNS for the worker only, a bad token), each with real workers and real `gab`
tools. It calls the model, so it is not part of the test suite. It refuses a checkout with no session
stack, so a fault never reaches the record. A worker has only the test server as its `gab` server, and
the gate fails if it calls a tool of that server other than its two reads. The gate does not check its
`node` command for the wait. A research session can write to the record during the gate, so the summary
lists each writer of that time.

Each worker has one of six roles. `packages/mcp/src/roles.ts` holds the `gab` tools of each role, and the
server lists and runs only those tools at the address `/mcp/<role>`. `packages/mcp/src/role-settings.ts`
holds the built-in tools, the shell commands, the turn cap and the first words. Each closer ends with the
fixed JSON of the tick: a reopen names its gaps, and a close has none. A role with a shell runs under the same
Windows account as the record, so its allow list bounds it and no sandbox does.

| You want | Run |
|---|---|
| Give the tick its roles, when the `gab` server runs this code | `node packages/mcp/src/install-roles.ts --state <folder> --gab <address> --checkout <folder> --second-check <ticket>=<issue>,...` |
| Run the closing check of the roles on a session stack: each forbidden call, the CLI of each role, and a real fact closer on planted facts | `pnpm closer:gate --out <new folder>` |

## The node audit

The audit of the nodes, one by one, is in `vps/README.md` ("The node audit"). On the VPS it reads
only the public data release. On the PC, record mode also reads the record and the raw store, read
only: it checks that each cited document exists, that its stored bytes have its hash, that the excerpt
is in the stored text at its page, and that a cited document has a level of the signed list. Each session refuses a write.
The main stack must run, and `infra/.env` gives the credentials.

| You want | Run, in the main checkout |
|---|---|
| The audit with the record | `pnpm node:audit --record` |
| The same, report nodes only | `pnpm node:audit --record --only-report-nodes` |
| Only the nodes that cite a document that the VPS could not read | `pnpm node:audit --record --local-check <the copy of local-check.txt>` |

The results are in `node-audit-out/<release>-record/`. Each document is read from the store once, so
the first nodes are slow and the later ones faster.

To run the audit on the VPS with the newest data, the PC opens a read-only tunnel of the record for
the time of the run: `pnpm record-tunnel:open` and `pnpm record-tunnel:close` (`vps/README.md`, "The
record through the tunnel").

## The stack of a session

Many sessions can run on one machine at the same time. When they share one stack, a reset in one
session deletes the test data of another. So a session that works in a git worktree starts its own
stack, and the main checkout keeps the shared `gab` stack.

| You want | Run, in the worktree |
|---|---|
| Start the stack of this worktree, and build `gabriel_test` in it | `pnpm stack:up` |
| Stop it and delete its data | `pnpm stack:down` |

- `stack:up` refuses in the main checkout. It copies `.env` from the main checkout when the
  worktree has none. Then it writes one marked block at the end of `.env`: the compose project,
  the ports of a free slot, and the addresses that the tools and the tests read. Each run replaces
  the block.
- `stack:up` also writes a new `GABRIEL_OPERATOR_KEY` in the block on each run, so a session stack
  never holds the key of the operator. To let a browser of the session write (Playwright, visual
  QA), open `http://localhost:5173/#operator-key=<the value of the block>` once.
- A second `stack:up` in the same worktree keeps the slot and the containers, and it builds
  `gabriel_test` again from zero.
- The stack holds the database, the read service of the test database and the raw store only.
  The worktree uses the SearXNG of the main stack, because SearXNG keeps no state.
- **The cap.** Two session stacks can run at the same time, because the VPS has 2 CPUs, 7.8 GB of
  RAM and no swap. A third `stack:up` stops, and it lists the stacks that run.
- **The cleanup.** `stack:down` stops each node process of the worktree (the writer, the worker,
  Vite, Vitest), but not its own shell and not a tool server that runs from outside the worktree.
  Then it removes the containers and the volumes. When a session ends (not on `/clear` or
  `/resume`), a hook of `.claude/settings.json` runs `stack:down`. A subagent gets no such event,
  so a subagent runs `stack:down` itself. `stack:up` first removes each session stack whose
  worktree under `.claude/worktrees/` is gone.

## Run a SQL script

```
pnpm db:sql "select count(*) from public.entities"
pnpm db:sql "select 1" gabriel
```

It runs the script in one `psql` session as the superuser `gabriel` (not `postgres`), on the stack
of the current checkout. The target is `gabriel_test`. The second argument `gabriel` names the
record, and only a session stack accepts it, because the record of the main stack is the published
one.

## Rules

- **Never use the `latest` tag.** Every tag here is pinned on purpose.
- **Never make the `raw` bucket anonymously readable.** T3 makes the file evidence, and
  ADR 0002 states what publication does instead.
- The database schema does **not** live here. It lives in `db/`, and
  [ADR 0003](../docs/adr/0003-schema-pipeline-and-read-contract.md) governs it.
