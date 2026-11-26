---
type: request
repos:
  - identifier: przytrzask/suunto-coach
    sha: 81ad797cc0dcf9fccb1bffc5eae84979050d30c5
---

# Original Request: Sign in with an email magic link

Add sign-in so the athlete is a real user, not an anonymous browser cookie. The Suunto connection must not be what identifies the user or holds their session.

- Sign in by email magic link only. No passwords to store. Other methods can come later.
- Keep user sessions in a Cloudflare database.
- Give future features a user to relate to: the user has plans, conversations (if they choose to keep them), and plan edits ("too hard", "wrong days") that change a plan instead of starting over. Plan editing is the most important of these, but it is out of scope here; this task only has to make it possible.

User leanings, to be confirmed in design with a recommendation:

- Use better-auth through the existing rat-stack `@rat-stack/auth` cartridge.
- Send email with Resend.

Open product questions for the user, to settle in design:

- Does anonymous use stay possible after sign-in ships, or must an athlete sign in before connecting Suunto and chatting?
- What does an existing anonymous athlete become at first sign-in: does the account keep the cookie's id, or get its own id with the data moved over?

Flow: research questions, research, design discussion, then outline and implementation.

## Source Pointers

- `packages/auth/` (`@rat-stack/auth`, better-auth `1.7.11`, `@alchemy.run/better-auth`)
- `packages/database/` (`@rat-stack/database`)
- `packages/core/src/coaching/current-athlete.ts` (`CurrentAthlete`)
- `apps/api/src/backend.ts` (`sc_athlete` cookie)
- Resend: https://resend.com
