# CareCompare

A static, patient-facing SMART on FHIR R4 sandbox app for preparing a visit. Use fictional information only.

**Start after deployment** at [https://mlh253.github.io/Scan-Compare-Smart-App/launch.html](https://mlh253.github.io/Scan-Compare-Smart-App/launch.html). GitHub Pages serves the deployed revision. Opening that URL during review will still show the previous version.

## Standalone sandbox walkthrough

1. Open the launch link in a regular browser tab with JavaScript, cookies and session storage available. Use HTTPS. No EHR launch parameter, separate SMART Launcher setup or secret is required.
2. On the SMART Health IT patient sign-in screen choose a synthetic patient. For the comparison demo, try Adán Portillo if available. Complete the sandbox login and approve the requested access if prompted. Do not enter real credentials. Sandbox records and prompts can change.
3. Wait for the return to `index.html`. Check the patient name, gender, birth date and age. Compare opens with the lipid group if available. A patient without observations has an empty state.
4. Choose **Lab results**, a group, a test and up to three dates above the graph. The chart keeps the longer history and rings the selected readings. The table compares the selected dates. Click a point or **Ask** for one reading. For a comparison, choose **Ask about this trend**. Review the attached dates and values, or uncheck **Attach selected trend**. Save a priority question and a general question.
5. Open **My questions** and follow **View trend** or **View result**. Changing the chart leaves a saved question unchanged. In **Visit summary**, selections start empty. **Select all** and **Clear all** apply to their labeled scope, including the entire summary, results only, each clinical category, each date or patient questions. Switch from **By test** to **By date** for newest-first selection without losing checks. Check just the priority question and try **Share words only**. Separately selected results are still included. To send only the words, clear all results first.
6. **Preview provider view** shows only the selection. Print it, or confirm review and explicitly choose **Create QR code**. This uses a third-party demo host. Open the new code in a separate browser without a SMART session. Expect a read-only document with the patient's name, checked questions first, selected readings by date and limitations. Compare it with the preview. Sign out when finished.

## Credential 1 — Purpose and improvements

CareCompare helps patients compare changes over time and remember what they want to ask. The original record already supported identity, observations, tabs and encrypted sharing. This revision adds a dated table, interactive trend, exact reading links, priorities, a review step and a smaller shareable document. It replaces automatic whole-history export. The four categories remain available. Use the group selector and **All readings in this group** for older or undated records. These are working features in this branch. Production hosting, clinical validation and EHR integration beyond reads remain future work.

## Credential 2 — Actual FHIR requests and relationships

- `client.patient.read()` reads `Patient/{authorized patient ID}`. A SMART patient context supplies the ID. The app checks that the returned Patient matches.
- `searchResults` calls `client.request` for `Observation?patient={authorized patient ID}&_count=100` with `flat: true` and `pageLimit: 0`. This asks for every page, covering labs, vital signs and other observations the server permits. It follows paging links, checks the subject reference, skips cancelled and entered-in-error rows and deduplicates by resource ID. Missing IDs get local identities and cannot reliably be deduplicated across pages.
- `readings` separates components within each Observation. Blood pressure panels 85354-9 and 55284-4 can supply systolic 8480-6 and diastolic 8462-4. Separate observations remain independent. The app never pairs measurements by date alone. Source ID and component index identify a reading during the session. Methods and units separate series. Direct LDL 18262-6 and calculated LDL 13457-7 are different rows.
- The app requests no other clinical resource types. It writes nothing to the FHIR server. Composition, local Patient and Observation copies are assembled in memory for sharing. No fallback switches a failed request to a public patient.

## Credential 3 — SMART workflow and settings

`launch.html` preserves the original `launchOptions` array. Its leading 3 chooses patient standalone. The app serializes the array to JSON, Base64 encodes it, strips padding and uses URL-safe characters. It places this segment between `https://launch.smarthealthit.org/v/r4/sim/` and `/fhir` for the issuer. The existing launcher can also supply an issuer. Use the standalone link above for this demo.

| Setting | Value or role |
| --- | --- |
| Library | fhirclient 3.0.1 from jsDelivr |
| Client ID | `my_web_app` identifies a public browser client. It cannot prove identity like a secret. Never embed a secret in static files. |
| Redirect | `index.html` resolves to `https://mlh253.github.io/Scan-Compare-Smart-App/index.html` on Pages. The redirect used for exchange must match the authorization request and any registered URL exactly, including scheme, path and case. |
| Requested scope | `launch/patient openid fhirUser patient/Patient.read patient/Observation.read` |

`FHIR.oauth2.authorize()` uses SMART discovery at the issuer to locate authorization and token endpoints. The library handles state and the authorization redirect. The sandbox returns an authorization code. In `loadRecord`, `FHIR.oauth2.ready()` handles the callback and token exchange, including the verifier when PKCE is negotiated. The library uses the access token for authorized requests. Patient context comes from the SMART response. The app does not derive the patient from the user's name or the URL.

`launch/patient` asks for patient context. `openid` requests OpenID Connect identity and `fhirUser` requests the signed-in user's FHIR identity claim. `patient/Patient.read` requests patient demographics and `patient/Observation.read` requests patient observations. These are requests. Actual grants and server policy determine what succeeds. A working login does not guarantee observation access. See [SMART App Launch](https://hl7.org/fhir/smart-app-launch/).

## Credential 4 — Missing information and limitations

The date columns use the calendar day in the source timestamp. Time and offset are retained where supplied. An issued date is labeled when used as a fallback. Periods use the start when available. Complex schedules without an unambiguous event may lack a plotted date. Partial dates and undated results remain available. Repeated results have separate labels. A dash means no reading in that column. Missing numbers never become zeros. Preliminary and other non-final statuses appear beside results.

Only numeric quantities with units and usable dates are plotted. Comparators and text stay in the table. The chart uses elapsed time, leaves gaps and labels closely spaced readings separately. Long decimal quantities may be rounded on screen. The shared structured data keeps the original numeric values at JavaScript number precision. No unit conversion or guessed ranges are used. A range belongs to its source result. Clinical categories are inferred from codes and category metadata. They cannot establish report membership. Unknown tests can appear under other observations. Different methods that the source does not identify cannot be distinguished.

The educational notes draw on MedlinePlus [cholesterol](https://medlineplus.gov/cholesterollevelswhatyouneedtoknow.html), [blood pressure](https://medlineplus.gov/lab-tests/measuring-blood-pressure/), [vital signs](https://medlineplus.gov/vitalsigns.html), [weight](https://medlineplus.gov/bodyweight.html), [A1C](https://medlineplus.gov/lab-tests/hemoglobin-a1c-hba1c-test/), [blood counts](https://medlineplus.gov/lab-tests/complete-blood-count-cbc/) and [metabolic tests](https://medlineplus.gov/lab-tests/comprehensive-metabolic-panel-cmp/). They provide background, without diagnosis or treatment advice.

## Credential 5 — Synthetic data and secret protection

Use only fictional test data and questions. Drafts and selections live in memory for the current patient and tab. Reloading, leaving, switching patients or signing out clears them. Sign-out clears local session storage and may leave the sandbox's own sign-in session active. Never record the address bar during authorization, browser storage, developer network panels, QR images or live links. Treat a printed or saved summary as sensitive.

Only the formatted patient name is selected as identity. No original resource IDs, contacts, birth date, gender, age, narrative notes, credentials or unselected components are copied. Selected clinical fields can include test codes, categories, statuses, methods, timestamps, values, units and provided reference ranges. Questions may mention results even when the clinical link is omitted. Review the words too.

## Credential 6 — Kill the Clipboard sharing

Existing readings become a visit document without retyping measurement values. The patient can include a specific reading, keep just the question text or leave the question out. The recipient needs no patient sign-in and gets no editing, full-record access or EHR writeback. For a PDF use **Print summary** and choose the browser's Save as PDF option. Disable browser-generated headers and footers to keep URLs out of printouts.

`summaryDocument` creates a local R4 document Bundle. The first entry is a patient-authored Composition with a new UUID and a subject pointing to a name-only Patient. Checked results use fresh local references. Each selected component gets a partial panel with only that component. Each checked question has its own Composition section with the patient as author, escaped XHTML narrative and a title indicating patient priority. Single-result questions use section focus. Trend questions use section entries pointing to their selected readings. Words-only questions have neither. This is an app convention, not a standardized urgency flag. No IPS certification or profile validation is claimed.

`review` creates one snapshot. `showReport` renders it for preview, print and recipients. `createLink` requires review confirmation. Web Crypto encrypts the snapshot locally as a compact direct-key AES-256-GCM JWE. Only explicit creation reserves a manifest and uploads ciphertext to the [demo host](https://api.vaxx.link/). The upload management token stays separate. The encryption key travels in the SMART Health Link fragment and is never posted to the hosting API. Local QR generation follows a download and decryption check. See the [SMART Health Links specification](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html).

CareCompare's read-only view renders question priorities and links. Preview and provider charts use only the reviewed document and require at least two comparable, dated numeric measurements per series. Each shared trend question displays its own linked graph when possible. A longer selected series can still appear in the results section. Identical graphs are skipped there. Lists over three items have Show more controls. Collapsing does not change the selection or shorten the printed report. The comparison tables keep original quantities and split longer histories into blocks of up to three dates. Only the chart labels are shortened for quantity readings. The original SMART Health Card Viewer remains an optional PDF link. Its scripts can access the fragment if opened. The viewer displayed priority text and a selected result in a simulated test. Other viewers may ignore narrative, priority, links or partial panels. Use CareCompare print for the reviewed layout. Previously issued links may include older, broader snapshots.

Anyone holding the code or link may read the document. The app checks supplied expiry and availability. It does not promise an expiration, deletion or revocation. A selection change clears the displayed code only. The host can fail, remove files or retain encrypted copies. This workflow does not verify the recipient, the clinical source or a digital signature. It is for a sandbox demonstration only.

## Seven-minute OBS outline

| Time | On screen | Code to explain |
| --- | --- | --- |
| 0–1 min | Purpose, synthetic-only notice and sign-in with capture paused for authorization | `launch.html` and `loadRecord` |
| 1–3 min | Compare two lab tests, change dates, inspect a gap, switch to vital signs | `searchResults`, `classify`, `trend`, `comparison` |
| 3–4 min | Create two questions and prioritize the direct LDL question | `editQuestion`, `questionCard` |
| 4–5 min | Leave the general question unchecked and resolve the linked reading | `prepare`, `summaryDocument` |
| 5–6 min | Review and print. Pause recording before creating or scanning a code. | `review`, `encryptSummary`, `createLink` |
| 6–7 min | Show only the synthetic provider page content and limitations, then sign out | `retrieveSummary`, `viewSharedRecord`, `resetRecord` |

## Review and testing

The trend update changes `index.html`, `carecompare.test.cjs` and this README. The existing `launch.html` and authorization settings are unchanged. No runtime build or backend is needed. The test script is not loaded by the app.

With Node, Playwright, Chromium and Poppler's `pdftotext` available, run `node carecompare.test.cjs` from the root. Set `CHROMIUM` to a local executable if needed. The test can use `CDN_DIR` containing the pinned library files named `fhir.js` and `qr.js`. Set `JSQR` to an installed jsQR browser bundle for independent QR decoding. Do not put those dependencies in the site.

- Automated checks passed in Chromium with synthetic fixtures, a simulated authorization context and mocked FHIR and sharing endpoints. Coverage includes pagination, duplicates, excluded statuses and subjects, zero, date conflicts, missing data, units, keyboard, 320px width, question edits, selection, print text, component isolation, a fresh recipient, invalid and expired links, host failure and sign-out. The QR image was decoded locally.
- Separate development checks exercised the real client library against simulated discovery, authorization and token endpoints. A sandbox read with simulated authorization returned 96 observations and 106 component-level readings for one test patient. These counts can change.
- Still manual: complete interactive SMART sign-in, check the actual host with a new synthetic share, scan on a physical phone, exercise assistive technology and inspect the print layout across browsers. No formal accessibility or FHIR conformance audit has been performed.

## Troubleshooting and deployment

If the wrong version appears, check the deployed commit and reload before starting a new session. [Health check](https://mlh253.github.io/Scan-Compare-Smart-App/health.html) tests static hosting only. For a failed launch, verify the issuer, redirect, allowed CDN and session storage, then start again at the launch URL. For a failed search, check grants and patient context. Empty results may be normal. For a failed share, check HTTPS, demo service availability and the complete link. Request a fresh code or print the reviewed selection. Do not paste links or tokens into issues.

This branch is for review only. After explicit approval, merge the reviewed PR, confirm Pages uses `main` and `/(root)`, retain `.nojekyll`, wait for deployment and repeat the walkthrough. No deployment is part of this review.
