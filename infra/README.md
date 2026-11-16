# Pastel Voice Toolbox - Deployment Runbook (Production Launch)

A step-by-step guide for deploying Pastel to production. This document
assumes you're familiar with git repo and Github management, and should teach
you everything you need in order to bootstrap a Pastel server using DigitalOcean (DO). 
Everything Pastel needs on DigitalOcean is described here: the **App Platform** app
(three containers: web/nginx, api/FastAPI, worker/RQ), a **managed Postgres**
database, a **managed Valkey** (Redis-compatible) database, and a **Spaces
bucket** for audio. The code side is done — this is the point-and-click +
git-tag part.

> **Mental model (30 seconds):** GitHub Actions = the factory. Every push to
> `main` runs tests (CI). When you create a git tag like `v0.1.0`, the
> **Release** workflow builds the two docker images, pushes them to DO's
> container registry, and tells App Platform "use these new images". App
> Platform then restarts the three components. Your job: (1) give GitHub a
> token to talk to DO, (2) create the DO resources once, (3) tag releases.

---

## 0. What you need before starting

- A **GitHub account** and access to the Pastel repo (implied, if you're reading this).
- A **DigitalOcean account** (sign up, add a payment method).
- **Local git** working (you already have this — the project is a git repo).
- About an hour, and the ability to follow copy-paste steps.

Costs: App Platform charges per component, and the managed DB/Valkey have their
own small monthly prices. For a tiny alpha the total is roughly a handful of
dollars a month; see DO's pricing pages for current figures.

---

## Phase A — Push the code to GitHub

1. Create the repo at github.com (name it, e.g., `voice-toolbox`; public or
   private — your call). Do **not** initialize it with a README.
2. From your project root, point git at it and push:

   ```bash
   git remote add origin https://github.com/<you>/<repo>.git
   git branch -M main
   git push -u origin main
   ```

   (If the remote already exists or the branch is named differently, skip
   `remote add`/`-M` and just `git push -u`.)

3. Open GitHub → **Actions** tab: the **CI** workflow should be running
   (backend pytest vs. Postgres + SeaweedFS, frontend vitest/tsc/lint). Wait
   for it to go green. *This is your failsafe: if CI is red, don't deploy.*

---

## Phase B — Create the DO Container Registry

1. DigitalOcean console → **Container Registry**.
2. **Create a registry**, pick a name with only lowercase letters/numbers
   (hyphens are fine), e.g., `pastel` for a short name like
   `pastel-registry`. Note the exact name — you'll need it as the GitHub
   secret `DO_REGISTRY`. (Default region settings are fine.)
3. The registry is empty right now — the Release workflow will push images
   into it.

---

## Phase C — Create the Spaces bucket (audio storage)

1. Console → **Spaces** → **Create Spaces bucket**.
2. **Region:** choose the same region you'll pick for the app (this guide
   assumes `NYC1`/`nyc3`; the app-spec says `region: nyc`). Using the same
   region keeps latency and egress cost low. **Do not** tick "Restrict File
   Bucket Access" — the API signs every request; the bucket can stay private.
3. Note the **bucket name** (e.g., `pastel-audio`).
4. Console → **API** (left sidebar) → **Spaces keys** → **Generate new key**.
   Save the **Key** (= access key) and **Secret** somewhere safe now — DO
   only shows the secret once. You'll put these in DO secrets (Phase D-3).

---

## Phase D — Create the App Platform app + secrets

The app-spec ([`infra/app-spec.yml`](../infra/app-spec.yml)) declares
everything: web/api/worker components, the managed Postgres, and the managed
Valkey. On first creation the images don't exist yet (they arrive at first
release), so the components will sit "not deployed" — that's expected.

### D-1. Render the spec with real values

The spec has one placeholder (`${TAG}`) that the release workflow fills in.
For the one-time creation you'll fill it with a placeholder tag; **do NOT edit
`infra/app-spec.yml` itself — always render to a separate file** (the repo copy
must keep the `${TAG}` placeholder or every release would deploy the same
stuck tag). The image components use `registry_type: DOCR` with an **empty
`registry`** field — App Platform resolves the account's linked container
registry automatically, so `DO_REGISTRY` (Phase B) is only needed later as
the GitHub secret that the release workflow uses to build/push images:

```bash
# Any POSIX shell (Git Bash / WSL / macOS/Linux. On Windows: use Git Bash.)
export TAG="0.0.0"                              # placeholder; real tags come later
envsubst '${TAG}' < infra/app-spec.yml > /tmp/pastel-app-spec.yml
cat /tmp/pastel-app-spec.yml                   # sanity-check: placeholder replaced
```

> No `envsubst`? Use Git Bash/WSL, or install [gotion/envsubst](https://github.com/gotion/envsubst),
> or copy `infra/app-spec.yml` and replace `tag: ${TAG}` in the copy.

### D-1b. Push bootstrap images so the spec's image references resolve

`doctl apps create --spec` validates that every DOCR image reference exists in
your registry **at create time** — the app can't be created pointing at images
that don't exist yet. So before creating the app, build and push the two images
once by hand (this is a one-time bootstrap; future deploys go through the
Release workflow):

```bash
export BOOTSTRAP_TAG="0.0.0"          # must match the TAG you render the spec with

docker build -t "registry.digitalocean.com/<registry>/pastel-api:${BOOTSTRAP_TAG}" backend/
docker build -t "registry.digitalocean.com/<registry>/pastel-web:${BOOTSTRAP_TAG}" frontend/

doctl registry login                    # hooks your DO token into docker push
docker push "registry.digitalocean.com/<registry>/pastel-api:${BOOTSTRAP_TAG}"
docker push "registry.digitalocean.com/<registry>/pastel-web:${BOOTSTRAP_TAG}"
```

(Replace `<registry>` with your Container Registry name from Phase B.) Render
D-1 with `TAG="${BOOTSTRAP_TAG}"` so the spec references the images you just
pushed. The worker reuses `pastel-api:<TAG>` from the same push.

> **Prefer to start deployed immediately?** Use your actual first-release
> version (e.g. `0.1.0`) as the bootstrap tag instead of `0.0.0`. Then the app
> becomes live the moment it's created, and the first tagged release simply
> redeploys that same version.

### D-1c. Create the two managed database clusters (required for production DBs)

App Platform **cannot auto-provision production databases** — each must point at
an existing DBaaS cluster via `cluster_name` in the spec. Create these first in
the DO console (they take a few minutes to become ready):

1. Console → **Databases** → **Create Database Cluster**:
   - **PostgreSQL** (version 16), name `pastel-pg`, size `db-s-1vcpu-1gb`,
     region matching the app/Spaces (e.g. NYC1 / nyc3). Production tier.
2. Console → **Databases** → **Create Database Cluster**:
   - **Valkey**, name `pastel-valkey`, default size, same region.
     (DigitalOcean no longer offers Redis — Valkey is its compatible
     replacement and speaks the same RESP protocol, so the RQ worker uses it
     with no code change.)
3. Wait for both to show **Running** before creating the app.

> The spec references them by name (`cluster_name: pastel-pg` /
> `pastel-valkey`, engine `VALKEY`). If you chose different names, update the
> rendered copy of the spec to match (never edit `infra/app-spec.yml` to
> diverge — keep the repo spec aligned with what you actually provisioned).
>
> **App Platform attaches these clusters** to the app and injects
> `${pastel-pg.DATABASE_URL}` / `${pastel-valkey.REDIS_URL}` automatically —
> you do NOT put the connection string in the spec by hand.

### D-2. Create the app from the spec (doctl)

App Platform has no graphical "create from spec" flow, so create it with the
DO CLI. Install `doctl` (DigitalOcean's CLI) first:
<https://docs.digitalocean.com/reference/doctl/how-to/install/>, then:

```bash
doctl auth init -t <your-personal-access-token>   # the same PAT from Phase E
doctl apps create --spec /tmp/pastel-app-spec.yml
```

1. On success, doctl prints the new app's ID/name and the app appears in the
   console (**Apps**).
2. In the console, confirm: 3 components (web, api, worker), 2 databases
   (PG + Valkey), region NYC, and the routing (ingress): `/api` → api,
   everything else → web.
3. Don't worry that components show "not deployed" — there are no images yet.

> **Why the spec declares ingress explicitly:** with an `http_port`, App
> Platform would auto-create a `/` route for each service — `web` and `api`
> would both claim `/` and the spec would be rejected with
> `rule matching path prefix "/" already in use`. The `ingress` block pins
> the routing: `/api` → api (prefix preserved, because FastAPI's routes live
> under `/api`), `/` → web.
>
> **Who owns the databases going forward:** after creation, DO attaches the
> database clusters with internal identifiers. **Do NOT re-run
> `doctl apps update --spec infra/app-spec.yml`** — re-submitting the
> `databases` block can't match those attachments by name and App Platform
> rejects it with `cannot create and delete a database in a single spec
> change`. And **do NOT submit a spec that OMITS the `databases` block
> either** — App Platform treats the omission as "detach all databases",
> which breaks every `${pastel-pg.*}` / `${pastel-valkey.*}` bindable (they
> resolve to empty). The Release workflow sidesteps both by fetching DO's own
> current
> spec and only changing image tags. For manual env-var fixes (like the
> bindable-name correction in this ticket), edit them in the console (App →
> component → Settings → Environment Variables) rather than re-submitting the
> spec.
>
> **If the databases ever get detached** (e.g. by a spec update that omitted
> the `databases` block), re-attach them in the console: **Databases** →
> `pastel-pg` → **Apps** tab → attach to the app, and the same for
> `pastel-valkey`. The bindables resolve again as soon as they're attached.
>
> **Bindable prefix = the database COMPONENT name (the `name` field in the
> app's `databases` array), and it can change.** This app's components are
> named `pastel-pg` and `pastel-valkey` (matching the clusters — the console
> names components after the cluster when you attach via the UI), so the
> bindables are `${pastel-pg.DATABASE_URL}` and
> `${pastel-valkey.REDIS_URL}`. If the databases are ever detached and
> re-attached, re-check the names with `doctl apps get <app-id> -o json`
> (the `spec.databases[].name` field) — a console re-attach can rename them
> and silently break every `${...}` env var that used the old prefix.

> If create complains about missing `${secret.*}` references, create the
> secrets at the prompt (D-3 values) and retry. Otherwise create the app,
> then add secrets in step D-3.

### D-3. Create the DO secrets

The app-spec ([`infra/app-spec.yml`](../infra/app-spec.yml)) defines these as
**app-level** environment variables (the top-level `envs:` block) that
reference `${secret.*}` — so DO injects them into **every** component (api and
worker) at runtime. You only create the secret *values* here; the wiring lives
in the spec.

Inside the app you just made: **Settings → Secrets → Create Secret** (or the
**Environment Variables → as encrypted secrets** if that's what the console
offers). Create exactly these seven:

| Secret key             | Value |
|---|---|
| `S3_ENDPOINT_URL`      | `https://<region>.digitaloceanspaces.com` (e.g., `https://nyc3.digitaloceanspaces.com`) |
| `S3_REGION`            | the Spaces region slug, e.g., `nyc3` |
| `S3_BUCKET`            | the bucket name from Phase C |
| `S3_ACCESS_KEY`        | the Spaces Key from Phase C |
| `S3_SECRET_KEY`        | the Spaces Secret from Phase C |
| `JWT_SECRET`           | a long random string (see below) |
| `ENCRYPTION_KEY`       | a different long random string (see below) |

Generate the two random secrets:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"   # JWT_SECRET
python -c "import secrets; print(secrets.token_urlsafe(48))"   # ENCRYPTION_KEY (different)
```

> The app-spec marks these as `scope: RUN_TIME` app-level env vars — DO
> injects them into every running container without putting them in the repo
> or the app spec itself.

---

## Phase E — GitHub secrets (the DO → GitHub bridge)

The Release workflow needs a DigitalOcean personal access token plus the
registry name and app id.

1. Console → **API** (left sidebar) → **Tokens/Keys** → **Personal Access
   Tokens** → **Generate New Token**.
   - Select exactly these scopes (the release flow logs into the registry,
     updates the app, and reads the app id):
     - **actions** (1): `read`
     - **app** (5): `create`, `read`, `update`, `delete`, `access_console`
     - **database** (5): `create`, `read`, `view_credentials`, `update`, `delete`
     - **regions** (1): `read`
     - **registry** (4): `create`, `read`, `update`, `delete`
     - **sizes** (1): `read`
     - **spaces** (2): `read`, `update`
   - Copy the token now (shown once).
2. GitHub → your repo → **Settings → Secrets and variables → Actions →
   New repository secret**, create three:

   | Name          | Value |
   |---|---|
   | `DO_PAT`      | the PAT from step 1 |
   | `DO_REGISTRY` | the container registry name from Phase B |
   | `DO_APP_ID`   | the App Platform app's id — on the app page in the DO console, the URL is `https://cloud.digitalocean.com/apps/<long-id>`; copy that part (or the app slug if the console shows it) |

---

## Phase F — First release (tag → deploy)

The backend's version is currently `0.1.0` in
[`backend/pyproject.toml`](../backend/pyproject.toml), and the Release
workflow **requires** the tag to match it (`v0.1.0` ↔ `0.1.0`).

```bash
# From the repo root, after committing any pending changes:
git add -A && git commit -m "Prepare v0.1.0 release"
git push origin main
git tag v0.1.0
git push origin v0.1.0
```

Watch GitHub → **Actions**: the **Release** workflow should run — build both
images → push to your DO registry → `doctl apps update` with the rendered
spec. That last step triggers an App Platform deployment.

**What happens on App Platform while you watch:** the api container starts,
its run command invokes the image entrypoint (`docker-entrypoint.sh`), which
runs `alembic upgrade head` (creates the schema in your managed Postgres —
gated behind `VOICE_TOOLBOX_RUN_MIGRATIONS=true`, which only the api component
sets), then starts uvicorn; the web container starts nginx; the worker starts
RQ **without** running migrations (it sets `VOICE_TOOLBOX_RUN_MIGRATIONS=false`,
so it can start even if the DB is unreachable). Health checks must pass before
the app becomes live.

> **Why the run commands start with `docker-entrypoint.sh`:** App Platform's
> `run_command` **overrides the Dockerfile's ENTRYPOINT** (per DO docs). If the
> run command were just `uvicorn ...` / `python -m ...`, the entrypoint would
> never run and migrations would never be applied. The spec's run commands
> therefore invoke the entrypoint explicitly.

---

## Phase G — Verify the deployment

1. **Find the URL.** App → your app → **Settings** (or the app homepage):
   the default domain is `https://<appname>.ondigitalocean.app` (so if the
   app is named `pastel`, it's `https://pastel.ondigitalocean.app`).
2. **Health endpoints** (just click them in a browser):
   - `https://<appname>.ondigitalocean.app/api/health` → `{"status":"ok"}`
   - The app root → the Pastel home page loads.
3. **Full API smoke test.** The e2e script targets the local Vite proxy by
   default; point it at prod with the `--base-url` flag (or the
   `PASTEL_E2E_BASE_URL` env var). No local backend or frontend is needed for
   the production test:

   ```powershell
   # PowerShell (flag — simplest):
   python e2e/e2e_check.py --base-url https://<appname>.ondigitalocean.app/api

   # PowerShell (env var — session-scoped, so set it in the same command):
   $env:PASTEL_E2E_BASE_URL="https://<appname>.ondigitalocean.app/api"; python e2e/e2e_check.py
   ```

   This walks register → consent → goal → session → audio upload → analysis →
   contour **against the real production stack** (including Spaces). This is
   also the M7 definition-of-done deploy smoke test. On failure the script
   prints the HTTP status and the base URL it was hitting, so a
   `connection refused` against `localhost:5173` means the flag/env var didn't
   take effect.

4. **Browser walkthrough:** register a real account, go through onboarding,
   start a session, record (allow mic), review the report. Confirm the report
   shows the contour chart (that exercises the Spaces read path + worker).

---

## Phase H — Day-2 operations (the short version)

- **New release:** bump the version in `backend/pyproject.toml` (e.g. to
  `0.2.0`), commit, push, then `git tag v0.2.0 && git push origin v0.2.0`.
  The tag must equal the new version. **Hotfixes are releases too** — branch
  from the last release tag, fix, bump patch, tag.
- **Rollback:** deploy the previous tag. Easiest via the console: App →
  component → **deployments** → find the previous successful deploy → **roll
  back**, or retag as a release. Because deploys are tag-pinned, the previous
  image is still in your registry.
- **Migrations:** the api entrypoint runs `alembic upgrade head` at every
  container start (only when `VOICE_TOOLBOX_RUN_MIGRATIONS=true` — set on the
  api component; the worker sets it false so a DB hiccup can't crash RQ before
  it connects), so a release that adds a migration applies it at deploy.
  Schema rollback = `alembic downgrade` (documented in
  [`../backend/README.md`](../backend/README.md)); data-rollback = DO managed
  Postgres **point-in-time recovery** (console → Databases → your DB →
  backups/restore). Keep DO's default 7-day backups.
- **Secrets rotation:** change the value in DO app **Settings → Secrets**, then
  trigger a redeploy so containers pick it up.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Release workflow fails at "Log in to DO Container Registry" | `DO_PAT` missing or wrong scope | Regenerate the PAT with the Phase E scopes; update the GitHub secret |
| Release fails "tag does not match app version" | `v0.2.0` vs `pyproject.toml` 0.1.0 | Bump `backend/pyproject.toml` to match the tag (or retag) |
| `doctl apps create/update` → `rule matching path prefix "/" already in use by rule with component: "web"` | Two services each declare an `http_port`, so App Platform auto-creates a `/` route per service | The spec declares an explicit `ingress` block that pins `/api` → api and `/` → web; re-render and retry |
| `doctl apps create/update` → image/registry error | The tag or registry doesn't exist yet (first create) or the placeholder wasn't rendered | Render the spec with `envsubst` (D-1) so `${TAG}` is a real value; images arrive at first release |
| api never becomes healthy | Migration failed or env wrong | Check app → component → **Logs**; the entrypoint prints migration errors before starting. Verify `VOICE_TOOLBOX_DATABASE_URL` resolved (`${pastel-pg.DATABASE_URL}` requires the DB component) |
| `/api/health` 404 | wrong env injection / old image | Confirm the api component envs and that a release actually deployed (deployments tab) |
| Upload fails (500) | Spaces creds wrong | The api/worker logs show the boto3 error; double-check `S3_*` secrets match the Spaces keys and that the bucket region matches `S3_REGION` |
| cookie/auth broken after login | `allowed_origins`/secure-cookie mismatch | It defaults to `https://${APP_HOSTNAME}` — if you're testing on the default domain this is already correct |
| worker not analyzing, or **deploy fails with "container exited with a non-zero exit code" (worker only, api/web healthy)** | (a) The worker image predates the migration gate, so its entrypoint ran `alembic upgrade head` and died on a Postgres connection error before RQ started; or (b) `VOICE_TOOLBOX_REDIS_URL` didn't resolve to the Valkey cluster | (a) Rebuild + re-push the backend image (the entrypoint now skips migrations unless `VOICE_TOOLBOX_RUN_MIGRATIONS=true`, which only the api sets) and redeploy. (b) The worker MUST reach Valkey at startup (RQ handshake) and exits non-zero on failure — unlike the api, which falls back to in-process when Redis is down (so api/web stay healthy while the worker crashes). Check: (1) app → **Environment Variables** show a real connection string, not `${pastel-valkey.REDIS_URL}`; (2) the cluster is actually **attached** (console → Databases → your cluster → Apps tab, or `doctl apps get <app-id>`). Also try `doctl apps list-deployments <app-id>` then `doctl apps logs <app-id> worker --deployment <id> --type run` if current-deployment logs return nothing |
| worker logs show `Error 111 connecting to localhost:6379` | `VOICE_TOOLBOX_REDIS_URL` is missing, empty, or using the wrong bindable on the worker, so it falls back to the config default (`redis://localhost:6379/0`) | The value must use the database **component** name — for this app `${pastel-valkey.REDIS_URL}` (check `doctl apps get <app-id> -o json` → `spec.databases[].name`; a console re-attach can rename the components). Add/fix it in the console: **Components → worker → Environment Variables** → `VOICE_TOOLBOX_REDIS_URL` = `${pastel-valkey.REDIS_URL}`, save (triggers redeploy). Do the same on the api component (and set `VOICE_TOOLBOX_DATABASE_URL` = `${pastel-pg.DATABASE_URL}`). If the databases were detached (bindables resolve to empty), re-attach them first: **Databases** → cluster → **Apps** tab → attach to the app. Verify with the app's **Console** tab: `echo $VOICE_TOOLBOX_REDIS_URL` |
| worker/api fail with `error finding executable "python"/"uvicorn" in PATH` | The pushed image is the WRONG one (e.g. the nginx/Alpine frontend image tagged as `pastel-api`) — it has no Python at all | Verify the image: `docker run --rm <image> sh -c "which python uvicorn"` (should print `/usr/local/bin/...`; an Alpine image with no Python means the tag was built from the wrong Dockerfile/context). Rebuild with the correct command: `docker build -t registry.digitalocean.com/<registry>/pastel-api:<tag> -f backend/Dockerfile backend/`, push, then force a fresh pull with `doctl apps create-deployment <app-id>` (spec changes alone reuse the cached image) |
| api healthy but schema missing / migrations never ran | The `run_command` overrides the Dockerfile ENTRYPOINT, so `alembic upgrade head` never runs | The run command must invoke the entrypoint explicitly: api = `docker-entrypoint.sh uvicorn voice_toolbox.api.app:app --host 0.0.0.0 --port 8000`, worker = `docker-entrypoint.sh /usr/local/bin/python3 -m voice_toolbox.workers.rq_worker` (see infra/app-spec.yml) |
| "unknown: unauthorized" pushing to registry | `doctl registry login` needs the PAT with registry scope | See first row |

---

## Reading analysis-failure logs (issue #39)

When a session's analysis fails, the worker logs the full exception (via
`logger.exception` in `run_analysis`) **before** marking the session `failed`.
On App Platform that record lands in the **worker** component's captured
stderr. To read it:

- **Console:** App → **worker** component → **Logs** tab (filter for
  `Analysis failed`).
- **CLI:** `doctl apps logs <app-id> worker --type run` (add
  `--deployment <id>` if current-deployment logs return nothing).

The log line includes the session id, so you can correlate a failed session
(its `status` is `failed` via `GET /sessions/{id}`) with its traceback. For the
local (non-DO) equivalent, see the "Reading analysis-failure logs" section in
[`backend/README.md`](../backend/README.md).

### Scheduled purge sweep (issue #33)

The **worker** component also runs a periodic purge sweep (APScheduler) that
removes soft-deleted recordings past the 15-minute grace period every
`VOICE_TOOLBOX_PURGE_SWEEP_INTERVAL_MINUTES` minutes (default 5). It runs in
the same process as the RQ worker, so no extra component is needed; its logs
appear in the worker component's logs alongside the analysis worker's.

---

## What this runbook does NOT cover

- A custom domain (`allowed_origins`, the M6 `og:image` URL, and the app
  spec's routing would need updates). Default DO domain is fine for alpha.
- Backups automation beyond DO's managed defaults; the migration-failure
  runbook; the CI downgrade test — all backlogged in
  [`plans/backlog.md`](plans/backlog.md).
- Scaling (component sizes are `basic-xxs`; bump the worker if analysis is
  slow).