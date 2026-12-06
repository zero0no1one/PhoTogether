<div align="center">

# PhoTogether

### Every angle. One album.

Collect everyone’s event photos with a single QR code.

**Scan · Snap · Share**

[Getting started](#getting-started) · [Deploy to Vercel](#deploy-to-vercel) · [Configuration](#configuration) · [Troubleshooting](#troubleshooting)

</div>

---

PhoTogether is a mobile-friendly photo sharing app for parties, reunions, weddings, and everyday get-togethers. An organizer creates an event and shares its QR code. Guests scan it, take photos or upload existing pictures, and see everyone’s contributions in one shared album.

You host the app and own the storage accounts. It runs on **Next.js + Supabase**, with no ChatGPT sign-in, OpenAI hosting, or AI API key required.

> **Deployment status:** This repository contains the standalone application. To use accounts and photo uploads, connect your own Supabase project and deploy to an HTTPS host. The landing page can run without credentials.

## Features

| For organizers | For guests |
| --- | --- |
| Create a separate album for each event | Join by scanning a QR code—no account needed |
| Download or print an event QR code | Take photos with the in-browser camera |
| Copy and share invitation links | Upload existing JPEG, PNG, or WebP pictures |
| View and download individual photos | Browse and download the shared album |
| Delete photos and close or reopen uploads | See upload status and retry failed uploads |
| Sign in with email and password | Use the app without installing anything |

Camera shots taken inside PhoTogether upload automatically. Pictures taken separately in the phone’s normal camera app must be selected and uploaded manually.

## How it works

1. **Create an event.** Sign in as an organizer and give your gathering a name.
2. **Share the QR code.** Print it, display it at the venue, or send the invite link.
3. **Capture the moment.** Guests open the event and take or upload photos.
4. **Enjoy the album.** Everyone with the event link can view and download the photos.

```mermaid
flowchart LR
    A[Organizer creates event] --> B[QR code or invite link]
    B --> C[Guests open event]
    C --> D[Camera or photo selection]
    D --> E[Private Supabase storage]
    E --> F[Shared event album]
```

## Technology

| Layer | Technology |
| --- | --- |
| Application | Next.js App Router, React, TypeScript |
| Organizer accounts | Supabase Auth with email/password |
| Event and photo records | Supabase Postgres |
| Photo files | Private Supabase Storage bucket |
| QR generation | `qrcode` |
| Tests | Node.js test runner and PGlite embedded Postgres |
| Hosting | Vercel or another Node.js host |

Photo bytes travel **directly from the guest’s browser to Supabase Storage**. The app server issues a scoped upload token and verifies the stored photo before it appears in the album. Large files do not need to pass through a Vercel function’s request body.

## Getting started

### Prerequisites

- **Node.js 22 or newer** and npm.
- A [Supabase account](https://supabase.com/dashboard) and a new project.
- A [Vercel account](https://vercel.com/new), or another Node.js hosting service, for deployment.

### 1. Clone and install

```sh
git clone https://github.com/zero0no1one/PhoTogether.git
cd PhoTogether
npm ci
```

### 2. Set up the database and storage

In your Supabase project, open **SQL Editor** and run:

[`supabase/migrations/001_photogether.sql`](supabase/migrations/001_photogether.sql)

The migration creates the event/photo tables, upload reservation functions, access restrictions, and the private `event-photos` storage bucket.

> Run this initial migration once against a fresh project. For future schema changes, add a new migration. Keep the bucket private and do not add public table or storage policies.

### 3. Configure environment variables

Copy [`.env.example`](.env.example) to `.env.local`:

**macOS / Linux**

```sh
cp .env.example .env.local
```

**Windows PowerShell**

```powershell
Copy-Item .env.example .env.local
```

Fill it with values from your Supabase project’s **API / API Keys** settings. See [Configuration](#configuration) below.

### 4. Configure organizer authentication

In Supabase:

1. Enable the **Email** provider under **Authentication → Providers**.
2. Set **Site URL** to `http://localhost:3000` while developing locally.
3. Add `http://localhost:3000/auth/callback` to the allowed **Redirect URLs**.
4. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for public signup confirmations and password reset emails.

Supabase’s built-in email sender is restricted to project-team addresses and has tight rate limits. It is suitable for initial testing, but public accounts need an appropriate email delivery setup.

### 5. Start the app

```sh
npm run dev
```

Open [localhost:3000](http://localhost:3000). Choose **Organizer sign in → Create an account**, confirm your email, then create your first event.

## Configuration

| Variable | Where it is used | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Your project URL, such as `https://your-project.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser and server | Supabase publishable key; the legacy `anon` key also works |
| `SUPABASE_SECRET_KEY` | Server only | Supabase secret key; the legacy `service_role` key also works |

**Keep the server secret private.** Never prefix it with `NEXT_PUBLIC_`, include it in browser code, or commit it to Git. `.env.local` is ignored; `.env.example` contains placeholders only.

Next.js embeds public environment variables during the build. After changing them on your host, redeploy the app.

## Deploy to Vercel

1. Complete the Supabase setup above.
2. Open [Vercel’s new project page](https://vercel.com/new) and import `zero0no1one/PhoTogether`.
3. Select **Next.js** and use the repository root. Keep the default build command, `npm run build`.
4. Add all three [environment variables](#configuration) to the deployment environment. Configure Preview separately if you use it.
5. Deploy and copy the resulting HTTPS URL.
6. In Supabase **Authentication → URL Configuration**, set **Site URL** to that URL and allow its exact callback URL:

   ```text
   https://your-site.vercel.app/auth/callback
   ```

7. Test account creation, email confirmation, and an event upload from a second phone.

For a custom domain, update both the Site URL and allowed callback URL. Add preview callback URLs only for the preview deployments you intend to use.

### Other hosting services

Any compatible Node.js host can run the app:

```sh
npm ci
npm run build
npm start
```

Provide the environment variables at build and runtime, use HTTPS, and preserve the request origin when configuring a reverse proxy. The default port is `3000`; set `PORT` if required by the host.

This application needs server routes, authentication, and persistent storage. It is **not a static-only GitHub Pages site**.

### Free hosting and storage

- [Vercel Hobby](https://vercel.com/docs/plans/hobby) is intended for personal, non-commercial use. Check its current terms before deploying a business service.
- [Supabase’s plans](https://supabase.com/pricing) have storage, database, authentication, and bandwidth quotas. The app’s album limit does not guarantee that all photos fit in a free plan.
- Monitor usage in your own dashboards. If an inactive free Supabase project is paused, restore it before using the app again.

## Privacy and access

- **Organizers must sign in.** Management requests validate the account and event ownership on the server.
- **Guests use the event link.** Anyone with that link can upload, view, and download that event’s photos. Forwarding the link forwards access.
- **Files stay in a private bucket.** The server checks the event token before issuing short-lived viewing/download URLs.
- **Database access is restricted.** Guests cannot directly enumerate event or photo tables. Privileged operations run through the server.
- **Retries reuse the upload identity.** An interrupted request can resume without publishing the same upload twice.
- **Photos belong in your storage account.** Manage retention, exports, and deletion through the app and your Supabase project.

## Limits and supported files

| Setting | Current limit or behavior |
| --- | --- |
| Photo formats | JPEG, PNG, WebP |
| File size | Up to 15 MB per photo |
| Album capacity | Up to 2,000 photo reservations, including unfinished uploads |
| Organizer capacity | Up to 50 events per account |
| Upload reservation rate | Up to 300 requests per event per minute |
| Camera captures | Resized to a maximum 2,560-pixel long edge and saved as JPEG |
| Closed events | New upload reservations stop; already-reserved uploads can finish |
| Upload queue | Kept in the current page; keep it open until uploads finish |
| Internet connection | Required |

HEIC, video, offline uploads, background capture, ZIP downloads, and automatic collection from the phone’s normal camera app are not implemented.

Abandoned uploads reserve album space. If cleanup is needed, inspect old `pending` photo records, remove the corresponding files through the Supabase Storage API/dashboard, then remove those records. Do not delete rows directly from `storage.objects`.

## Development and testing

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start local development |
| `npm run build` | Build the production application and check TypeScript |
| `npm start` | Serve the production build |
| `npm run typecheck` | Run TypeScript checks |
| `npm test` | Run the automated test suite |

The tests cover database privileges, event/album caps, upload closure, retry deduplication, rate limits, file validation, and direct-to-storage upload behavior. Database tests run the actual migration in embedded Postgres; they do not connect to a hosted Supabase account.

Before using a deployment at an event, test:

- Signup, confirmation email, password reset, and sign-in/out.
- A QR scanned from another phone and photo visibility across devices.
- Camera permission denial, camera switching, and library uploads.
- A photo larger than 4.5 MB, upload retries, and individual downloads.
- Event isolation, organizer-only deletion, and closing/reopening uploads.

Hosted email delivery, storage integration, and iOS/Android camera behavior require your configured accounts and real-device testing.

## Project structure

```text
app/                   Pages, organizer account screens, and API routes
lib/                   Supabase clients, file validation, and upload helpers
public/                Static assets
supabase/migrations/   Database and private storage setup
tests/                 Database, validation, and upload tests
.env.example           Environment variable template
```

## Troubleshooting

| Problem | What to check |
| --- | --- |
| “Configure Supabase” or setup-related errors | Set all three environment variables and redeploy after changes |
| Account confirmation or reset email does not arrive | Check SMTP configuration, allowed recipients, spam folder, and Supabase Auth logs |
| Email link expires or returns to the wrong site | Verify the Site URL and exact `/auth/callback` redirect URL; request a new link |
| Phone camera is unavailable | Use HTTPS, allow camera permission, or use the phone camera/upload fallback |
| A QR works on a computer but not on a phone | Generate it on the deployed site; the phone’s `localhost` refers to the phone |
| Upload fails | Check internet access, supported format, 15 MB limit, album capacity, and provider quotas; keep the page open to retry |
| Cloud requests fail after inactivity | Check whether Supabase paused the project |
| A closed event finishes an upload | Already-reserved uploads are allowed to complete; new reservations are blocked |

## Migrating from the original prototype

The standalone app starts with your own Supabase project. Previous prototype events, photos, organizer identities, and QR links are not migrated automatically.

Download photos you want to retain before retiring the old deployment, create events on your new deployment, and distribute its new QR codes. Updating this repository does not delete old cloud data or unpublish an existing site.
