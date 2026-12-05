# Chrome Web Store listing

Copy-paste material for the developer dashboard. **Before you zip `dist/`:** set the production domain in
`public/manifest.json` (`host_permissions`) and `src/shared.ts` (`DEFAULT_BASE_URL`), bump `version`, then
`npm run build`. A changed host permission later means another review, so do this first.

## Store listing

**Name:** Trackr Autofill

**Summary (≤132 chars):**
Fill Greenhouse, Lever and Ashby job applications from your Trackr profile. You review every answer and press Submit.

**Category:** Productivity (Workflow & Planning)

**Description:**

Trackr Autofill fills job applications for you from your Trackr profile, so you stop retyping your name, school, links and work authorization on every form.

On Greenhouse, Lever and Ashby application pages:
• Click "Fill with Trackr" to fill contact details, links, education, work authorization and logistics from your profile.
• Attach your résumé PDF in one click.
• Use the answers from your Trackr apply kit for screener questions. Dropdowns only ever pick one of the form's own options.
• You review everything and press Submit yourself. Trackr never submits an application for you.
• After you submit, the application is saved to your Trackr board as Applied, with a copy of what you sent.

On any other job site, the side panel shows copy-ready answers you can paste.

Requires a free Trackr account and an API token from your Trackr profile (Extension & API tokens).

## Single purpose

Fill job application forms with the user's own Trackr profile and apply-kit answers, and record the application in the user's Trackr tracker after the user submits it.

## Permission justifications

- **storage:** Saves the user's Trackr API token, the Trackr site address and the résumé PDF they choose to attach, on this device only.
- **sidePanel:** Shows copy-ready application answers next to job sites the extension doesn't fill automatically.
- **activeTab:** Reads the job posting's URL in the current tab when the user opens the side panel, to load the matching apply kit.
- **Host permission (Trackr domain):** Calls the user's Trackr account API to load profile answers and save the submitted-application receipt.
- **Content scripts (greenhouse.io, lever.co, ashbyhq.com):** Add the "Fill with Trackr" button and fill the form the user is looking at.
- **Optional host permissions:** Requested only if the user points the extension at a different Trackr address (for example a local development server).
- **Remote code:** No. All code ships in the package.

## Privacy practices (data usage form)

Collected: **Personally identifiable information** (name, email, phone, address from the user's own profile, used to fill forms), **Website content** (the questions and answers on an application form the user submitted, saved to their own Trackr account as a receipt), **Authentication information** (the user's Trackr API token, stored locally). The résumé PDF the user picks is stored locally and only attached to forms the user fills.

Certify: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used for creditworthiness or lending.

**Privacy policy URL:** `https://<domain>/privacy`

## Assets

- Icon: `public/icons/icon-128.png`
- Screenshots (1280×800, at least 1): a filled Greenhouse form (fill only, never submitted), the side panel, the options page with a token.
- Small promo tile (440×280): optional.
