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