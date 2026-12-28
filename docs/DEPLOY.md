# Deploy RecruitAI

RecruitAI has two parts. The web app is a set of static files, for example on Vercel. The API is a Node.js server with background workers, for example on Render. It also needs MongoDB, Redis and a place to keep files.

## 1. Before you start

- Back up MongoDB. In Atlas, take a snapshot or run `mongodump`.
- Plan to deploy the API and the web app together. The new web app needs the new API.
- Tell your team that everyone has to sign in again once.

## 2. API settings

Set these in your host's environment settings. Never put them in the repository.

### Always needed

| Name               | Value                                                                              |
| ------------------ | ---------------------------------------------------------------------------------- |
| `NODE_ENV`         | `production`                                                                       |
| `MONGODB_URI`      | Your MongoDB connection string, with the database name in it                       |
| `JWT_SECRET`       | At least 32 random characters: `openssl rand -base64 48`                           |
| `METRICS_TOKEN`    | At least 24 random characters: `openssl rand -hex 24`                              |
| `FRONTEND_URL`     | The web address people open, such as `https://recruitai.example.com`, no `/` after |
| `FRONTEND_URLS`    | The same address. Add others, such as a second domain, separated by commas         |
| `TRUST_PROXY`      | `true` behind Render, Vercel, nginx or any other proxy                             |
| `EMBEDDED_WORKERS` | `true`, unless you run the worker as its own service                               |

The API refuses to start, and names the setting, when one of the required ones is missing.

### Email

Password reset, team invites, messages to candidates and interview invites need real email. Without it people have to copy messages and links by hand, and nobody can reset a password.

| Name                                  | Value                                                              |
| ------------------------------------- | ------------------------------------------------------------------ |
| `EMAIL_DELIVERY_MODE`                 | `smtp`                                                             |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | From your email provider                                           |
| `SMTP_PORT`                           | `587`, or `2525` on a free Render service                          |
| `EMAIL_FROM`                          | The sender address. Your provider has to have verified it          |
| `EMAIL_WEBHOOK_SECRET`                | At least 24 random characters: `openssl rand -hex 24`              |
| `ALERT_EMAIL_TO`                      | Your inbox. Contact and demo requests from the website arrive here |

A free Render web service [cannot send on ports 25, 465 or 587](https://render.com/docs/free). Use a provider that also offers port 2525, such as [Brevo](https://help.brevo.com/hc/en-us/articles/10905415650322), or a paid Render service.

After the deploy, open **Settings, Workspace** and choose **Send test email**.

### Files

Resumes and recordings are lost at every restart on hosts without a permanent disk. Use one of these:

- Cloudinary: `STORAGE_PROVIDER=cloudinary`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- S3 or anything compatible: `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` when it is not AWS

### Redis

Set `REDIS_URL` to a managed Redis. Without it, the Docker image starts a small Redis inside the container. That works for one instance, but work in progress is lost when it restarts.

### AI, search and sign-in

| Name                                               | What it turns on                                              |
| -------------------------------------------------- | ------------------------------------------------------------- |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY` | AI scores, drafts and analysis. One is enough                 |
| `SERPER_API_KEY`                                   | "Find candidates". Remove `SOURCING_PROVIDER=mock` if present |
| `GOOGLE_CLIENT_ID`                                 | Sign in with Google                                           |

Without an AI key, scores come from matching keywords and the app says so. Without a search key, "Find candidates" says that it is not set up.

## 3. API on Render

1. Create a **Web Service** from the repository, with **Docker** as the language.
2. Set the Dockerfile path to `apps/api/Dockerfile` and leave the root directory empty.
3. Set the health check path to `/health/ready`.
4. Add the settings above and deploy.

The image includes Chromium, which makes the PDF reports. On another host without Docker, use Node.js 20.19 or newer, install Chromium, set `PUPPETEER_EXECUTABLE_PATH`, and run:

```bash
pnpm install --frozen-lockfile
pnpm --filter @recruiting/api build
pnpm --filter @recruiting/api start
```

A free Render service stops after 15 minutes without visitors and takes about a minute to wake up. Background work stops with it, so use a paid service for a real team.

## 4. Web app on Vercel

`vercel.json` already has the build settings. In **Project Settings, Environment Variables**, set:

- `VITE_API_URL`: the address of the API, such as `https://api.example.com`, no `/` after
- `VITE_GOOGLE_CLIENT_ID`: the same value as `GOOGLE_CLIENT_ID`, if you use it

These are built into the files, so deploy again after you change them. For Google, also add the web address under **Authorized JavaScript origins** in Google Cloud.

## 5. Everything on one server with Docker

```bash
cp .env.example .env   # fill in the settings from step 2
docker compose --env-file .env -f docker-compose.prod.yml up -d --build
```

Put a proxy with HTTPS, such as Caddy or nginx, in front of ports 80 and 5000.

## 6. Check it

```bash
curl https://your-api.example.com/health/ready
```

The answer has to say `ready`, with `mongodb`, `redis` and `worker` all `true`. Then try this in the browser:

1. Sign in, and open **Settings, Workspace** to see what is connected.
2. Send a test email.
3. Add a candidate from a resume and wait for the score.
4. Download the resume, and create a PDF report.
5. Invite a colleague and open the link in a private window.
6. Ask for a password reset.
7. Reload a page such as `/candidates`. It must not show a 404.

## 7. Go back

Deploy the previous version of both parts again from the Render and Vercel dashboards. This version adds fields to the database and does not remove any. Restore the backup only if data itself went wrong.

## 8. Good to know

- API documentation is off in production unless `API_DOCS_ENABLED=true`. When it is on, anyone can read it.
- `/metrics` needs `Authorization: Bearer <METRICS_TOKEN>`.
- Never run `pnpm seed` against real data. It creates a demo account with a public password.
- To charge for plans, set `BILLING_PROVIDER=stripe` and the `STRIPE_` values from `.env.example`. Point the Stripe webhook to `/api/billing/webhook`.
