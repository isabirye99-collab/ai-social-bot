# CIU CRM Mobile App

Expo / React Native application for Android and iOS. It connects to the existing CIU CRM Supabase project and uses the same Supabase Auth identities. It does not create a second CRM database.

## Current mobile features
- Existing CRM email/password sign-in
- Secure session persistence with Expo SecureStore
- Lead list and search
- Task list and mark-task-complete action
- Overview dashboard with loaded leads, open tasks, overdue tasks and completed tasks
- Optional fingerprint / Face ID app unlock
- Push-token registration flow for Expo notifications
- Green CIU-inspired interface

All CRM reads and writes are subject to the existing Supabase Row Level Security policies. The mobile client does not contain a service-role key.

## Configure
1. Install Node.js LTS and run `npm install` in this directory.
2. Copy `.env.example` to `.env`.
3. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the same public client values used by the existing CRM. Never use a Supabase service-role key in a mobile app.
4. Create/link an Expo EAS project and set `EXPO_PUBLIC_EAS_PROJECT_ID` and `expo.extra.eas.projectId` in `app.json`.
5. Run `npx expo install --check`, then `npx expo start` to test on a device.

## Push notification setup
Apply `../supabase/migrations/202612220001_mobile_push_tokens.sql` to the existing Supabase project after reviewing it. Configure Expo push credentials and verify token registration on physical Android and iOS devices. A saved token is only a delivery address; actual CRM event notifications require a trusted server-side sender and event triggers. Do not send pushes directly from the mobile client.

## Android and iOS distribution
- Test with Expo Go where supported, then use EAS development/preview builds for device testing.
- Build Android with `eas build --platform android --profile production`.
- Build iOS with `eas build --platform ios --profile production`.
- Publishing requires the university's approved Google Play Console and Apple Developer accounts, signing credentials, privacy disclosures and store review. These builds and publication are not complete until run and verified by an authorized account owner.

## Important
The app is a first implementation and still needs a build/test cycle against CIU's actual Supabase policies and schema. Confirm all table permissions, notification delivery, biometrics on physical devices, and both platform builds before rollout.

## Push delivery backend

The mobile push pipeline is implemented as additive migration `../supabase/migrations/202612220002_mobile_notification_queue.sql` plus Edge Function `../supabase/functions/send-mobile-notifications/index.ts`. The migration queues generic alerts when a lead or task is assigned. The function claims queued items, looks up each assignee's registered Expo tokens, sends Expo push messages, and retries transient failures.

Before enabling this in production:
1. Review and apply both mobile migrations in order through the university's approved Supabase migration process.
2. Deploy the Edge Function with the project's Supabase CLI and configure `MOBILE_PUSH_CRON_SECRET` as a long, random secret. The function has gateway JWT verification disabled in config because it validates this separate secret itself; never expose that secret in the app or website.
3. Set the same secret in the trusted scheduler that invokes the function with POST and `Authorization: Bearer <secret>`. Schedule it at an appropriate interval, for example every minute, after validating load and billing implications.
4. Set the Expo project ID and configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the Expo EAS build environment. The URL and publishable key must match the existing CIU CRM Supabase project; never use a service-role key in the app.
5. Test assignment notifications on real Android and iOS devices, including revoked permission, invalid token, and retry scenarios.

The mobile push-token and notification-queue migrations and the notification Edge Function have been applied/deployed to the CIU CRM Supabase project. The EAS native app builds still require the Expo account token and iOS distribution credentials.

## Automated checks and builds

- Repository workflow `.github/workflows/ciu-mobile-check.yml` validates the app and exports Android/iOS bundles on changes.
- Manual workflow `.github/workflows/ciu-mobile-build.yml` uses an `EXPO_TOKEN` GitHub Actions secret and EAS Build. The default preview profile builds installable test packages; iOS installation requires valid Apple provisioning. Production profile targets store distribution.
- Store distribution requires the university's Google Play Console and Apple Developer accounts. An iOS App Store build requires Apple signing credentials; direct iPhone installation has additional provisioning requirements.
