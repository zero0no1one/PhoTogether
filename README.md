# Photogether

A standalone QR photo album app. Deploy it under **your own accounts** using Next.js on Vercel (or any Node.js host) and Supabase for authentication, Postgres, and private photo storage. No OpenAI account, ChatGPT sign-in, Sites runtime, or AI API key is required.

## Deploy on Vercel

1. Create a free [Supabase project](https://supabase.com/dashboard). Keep the database password private.
2. In **SQL Editor**, run `supabase/migrations/001_photogether.sql` once. It creates the tables, server-only functions, and private `event-photos` storage bucket. Do not make this bucket public or add anonymous table/storage policies.
3. In Supabase **Project Settings → API / API Keys**, copy the project URL, publishable key, and server secret key. The legacy `anon` and `service_role` keys also work in the corresponding variables below. Never expose the secret/service-role key to the browser or commit it.
4. In [Vercel](https://vercel.com/new), import `zero0no1one/PhoTogether`. Select **Next.js**, use the repository root, keep the default `npm run build` command, and add these environment variables for Production (and Preview if needed):

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Your project URL, such as `https://your-project.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your public/publishable key |
   | `SUPABASE_SECRET_KEY` | Your server secret key; mark sensitive and never prefix with `NEXT_PUBLIC_` |

5. Deploy. In Supabase **Authentication → URL Configuration**, set **Site URL** to the resulting HTTPS address and add the exact `https://your-site.vercel.app/auth/callback` URL to **Redirect URLs**. For local development, also allow `http://localhost:3000/auth/callback`. For preview deployments, add the preview callback URLs you intend to use.
6. In Supabase **Authentication → Providers**, enable **Email**. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) for public signup confirmations and password reset mail. The built-in email sender is restricted and rate-limited, so it is not a general-purpose production mail service. With default settings, only allowed project-team addresses can receive its emails.
7. Open the site, choose **Organizer sign in → Create an account**, confirm the email, then create an event. Share its QR code with guests. They do not need accounts.

If you change public environment variables, redeploy: Next.js embeds those values in the browser build. Never use someone else's example keys.

### Free-tier capacity

- [Vercel Hobby](https://vercel.com/docs/plans/hobby) is for personal, non-commercial projects. Other Node.js hosts can run this app using `npm run build` followed by `npm start`; it is not a static-only GitHub Pages site.
- [Supabase Free](https://supabase.com/pricing) currently includes 1 GB of file storage, plus database/egress/auth limits. Photo storage is finite. The app's 2,000-photo album cap is a software maximum, **not** a promise that every album fits the free plan. Monitor usage, download/delete photos, or change your provider plan when necessary.
- Supabase may pause inactive free projects. Restore them in its dashboard if your app loses access after inactivity.
- Hosting and storage are in your accounts. Photos are uploaded directly to your Supabase bucket and remain there until deleted or removed by you. Account creation, provider setup, and any provider charges are yours to control.

## Run locally

Use Node.js 22 or newer:

```powershell
npm ci
Copy-Item .env.example .env.local
# Fill .env.local with your own Supabase values, then:
npm run dev
```

Open `http://localhost:3000`. The landing page and build work without credentials; login, albums, and uploads require a configured Supabase project. HTTPS is needed for phone camera access outside localhost. A phone's `localhost` points to the phone, so use the deployed HTTPS site for real-device tests.

For a generic Node.js server:

```sh
npm ci
npm run build
npm start
```

Provide the same environment variables at build and runtime. Run behind an HTTPS reverse proxy that preserves the request origin. The app defaults to port 3000; set `PORT` if your host requires another port.

## How uploads and access work

- Organizers use Supabase email/password sessions. The server validates the current user with Supabase and checks event ownership on management operations. Caller-supplied identity headers are not trusted.
- Guests carry an unguessable event token in the QR link. Anyone receiving that link can upload to, view, and download that event's photos; do not post private event links publicly.
- The server reserves a photo and returns a signed upload token restricted to that object. The browser uploads bytes directly to Supabase, avoiding Vercel's function request-body limit. The server verifies the stored size, content type, and file signature before publishing the photo in the album.
- The bucket stays private. Photo viewing and downloads receive short-lived signed URLs after the event token is checked. No service secret is sent to guests.
- Uploads accept JPEG, PNG, or WebP up to 15 MB each. Camera shots are resized and saved as JPEG. Native phone/library HEIC files must be converted or retaken inside the web camera.
- Row locks enforce the 2,000-photo cap and prevent retry duplicates. There is a limit of 50 events per organizer and 300 upload reservation requests per event per minute. Closing an event stops new reservations; already-reserved uploads can finish or retry.
- Failed uploads stay in the browser queue until retried or the page closes. Abandoned reservations count toward album capacity. If needed, an administrator can inspect old `pending` photo records, remove corresponding storage objects through the Supabase Storage API/dashboard, and then remove those records. Do not delete rows directly from `storage.objects`.
- Keep the page open until uploads finish. Photos taken separately in the phone's normal camera app are not collected automatically.

## Checks

```sh
npm run typecheck
npm test
npm run build
```

The tests execute the actual Postgres migration using an embedded Postgres engine. They verify RLS/privileges, event and album limits, closure, retry identity, rate limits, and file validation. They do not contact a hosted Supabase account.

After connecting your own accounts, smoke-test signup/confirmation, password reset, sign-in/out, event creation, a QR scanned on a second phone, camera permission denial, photo upload/retry/download, event separation, organizer deletion, and closing uploads. Verify a photo larger than 4.5 MB uploads directly to Supabase and appears in the gallery. Hosted storage, email delivery, and real iOS/Android cameras require this account/device check.

## Moving from the original hosted prototype

This version starts with your own empty Supabase project. Existing prototype events, photos, organizer identities, and old QR links are **not automatically migrated**. Download any photos you want to keep from the old site before retiring it, recreate events on your new deployment, and distribute the new QR codes. Removing runtime dependencies from this repository does not delete data or unpublish the old deployment.

The database setup file is an initial migration for a fresh project. Future schema changes should be new migrations rather than rerunning the initial file against populated tables.
