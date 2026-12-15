# Spec: Optional accounts

## Overview

PodiumPanda users can optionally create an account to find their visited groups and concerts, standalone drafts, and personal app settings across devices. Anonymous use and existing shared-link access remain available. Standalone drafts are stored online for anonymous users too; offline editing is not a goal.

## Users & roles

- **Anonymous user:** Uses the app and shared links without signing in.
- **Account user:** Signs in to access personal saved data across devices. An account does not grant additional access to groups or concerts.

## User stories

- As an anonymous user, I want to keep using and sharing the app without an account.
- As a user, I want to create and access an account with my email and password.
- As an account user, I want my shortcuts, drafts and settings available across devices.
- As an account user, I want to choose whether existing anonymous data is imported when I sign in.
- As a user, I want to edit the same online draft rather than manage separate device copies.
- As an account user, I want my personal data private and removed from the device when I sign out.
- As an account user, I want to delete my account and personal saved data without deleting shared groups or concerts.

## Acceptance criteria

1. [ ] Creating, viewing, editing and sharing groups and concerts remain available without an account; existing links retain their current access and permissions.
2. [ ] Users can register with email and password, verify their email, sign in, sign out and reset a forgotten password. Verification is delivered in a welcoming email styled for PodiumPanda.
3. [ ] When signed in, visited group and concert shortcuts, including the access needed to reopen them, are saved to the account and available after sign-in on another device. Their existing permissions are unchanged.
4. [ ] Standalone stage planner and run-sheet drafts and persisted personal app settings are available across devices when signed in. Settings include language, theme and saved musician-tool settings and data.
5. [ ] Anonymous standalone drafts are stored online and remain accessible when the user returns on the same browser, without requiring an account.
6. [ ] Editing requires an online connection. When saving fails or the connection is unavailable, the user is told that the change was not saved; offline edits are not silently queued.
7. [ ] Devices signed in to the same account edit the same online draft. If saves conflict, the last successfully saved change wins.
8. [ ] On sign-in, users are asked whether to import existing anonymous shortcuts, drafts and settings. Declining does not import them. On acceptance, non-conflicting data is imported and existing account values win conflicts.
9. [ ] Personal account data and saved link access are available only to that account; signing in does not change who can use an existing shared link.
10. [ ] Signing out removes account data from the device's anonymous workspace without deleting the account's online data or shared groups and concerts.
11. [ ] Users can delete their own account and its personal shortcuts, drafts and settings. Shared groups and concerts remain available through their existing links.
12. [ ] Anonymous users are warned that clearing browser storage or losing their device can make online drafts inaccessible and that an account enables access across devices.

## Out of scope

- Mandatory accounts, account-based group membership or changes to shared-link permissions.
- Passwordless sign-in or magic links in the first release.
- Offline editing and a separate anonymous draft recovery link.

## Open questions

- How long may deleted personal data remain in backups, and how will this be communicated?
