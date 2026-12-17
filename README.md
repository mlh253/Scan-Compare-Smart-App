# CareCompare

CareCompare helps patients prepare for a healthcare visit. They can compare lab results and vital signs over time, attach a question to a specific reading or trend, and choose what to share with a provider.

[Launch CareCompare](https://mlh253.github.io/Scan-Compare-Smart-App/launch.html) · [View the GitHub repository](https://github.com/mlh253/Scan-Compare-Smart-App)

**Use synthetic patients and fictional questions only.** This educational app runs on GitHub Pages and connects to the SMART Health IT R4 sandbox.

## Launch instructions

| Item | What to use |
|---|---|
| First URL to open | https://mlh253.github.io/Scan-Compare-Smart-App/launch.html |
| Sandbox | [SMART Health IT](https://launch.smarthealthit.org/), FHIR R4 |
| Launch mode | Patient standalone, sandbox launch type 3 |
| Settings to enter | None. The app includes the sandbox settings. No separate launcher setup or installation is needed. |

1. Open the launch URL in a browser with JavaScript and session storage enabled. **Starting patient sign-in…** appears briefly before the browser takes you to the sandbox.
2. On **Patient Login**, choose a synthetic patient. Try **Adán Pulido** if available. Complete the simulated login and approve access if prompted. Do not enter real credentials.
3. Confirm that CareCompare opens on **Compare** and displays the selected patient’s name and available demographics. The app displays available results after the search finishes. Available tests and dates vary by patient.
4. Under **Lab results**, choose **Cholesterol and lipids**, then **LDL (direct)** if available. Choose two or three dates with results. If that test has too few readings, choose another test with measurements on multiple dates.
5. Select **Ask about this trend**. Leave **Attach selected trend** checked, review the attached values, mark the question as a priority and save it. For example, “What might explain the change in my LDL between these visits?”
6. In **My questions**, add a second, general question such as “When should I schedule my next visit?” Follow **View trend** to check that the first question still points to the readings you chose.
7. Open **Visit summary**. Select only the priority question and choose **Include linked readings** if prompted. Leave the general question unchecked. Select **Preview provider view**.
8. Check that the preview contains the patient’s name, the priority question and the selected readings. The second question should be absent. Follow [Requirement 6](#requirement-6-kill-the-clipboard) to test sharing before signing out.

**Troubleshooting.** If the app does not open, try the [hosting check](https://mlh253.github.io/Scan-Compare-Smart-App/health.html). This checks whether GitHub Pages serves the site. To restart authorization, open the launch URL in a fresh tab. If the patient’s name appears but results fail to load, sign out and try again. Save a printed copy of any fictional questions you want to keep first.

## Requirement 1. Working app and clear purpose

A patient may remember that a lab result changed but forget the dates, values or question they wanted to discuss. CareCompare keeps the question with the readings that prompted it.

The starter app displayed a patient record and supported sharing a summary. CareCompare adds side-by-side comparisons, interactive graphs, priority questions and a preview that lets the patient decide which information the provider receives. A patient can change the graph later without changing the readings attached to a saved question.

## Requirement 2. FHIR data retrieval and use

CareCompare reads two types of records from the SMART Health IT R4 sandbox. Both requests use the patient ID returned during authorization.

| FHIR resource | Request | How CareCompare uses it |
|---|---|---|
| Patient | `GET Patient/{id}` | `client.patient.read()` retrieves the selected patient’s name, gender and birth date. CareCompare calculates age from the birth date. |
| Observation | `GET Observation?patient={id}&_count=100` | `searchResults()` requests the patient’s observations in pages of up to 100. The client follows the remaining pages and combines the results. |

The app checks that the Patient ID matches the authorized patient and that each Observation’s `subject.reference` points to that patient. It skips repeated resource IDs and results marked canceled or entered in error.

For example, `classify()` uses LOINC codes to distinguish directly measured LDL (`18262-6`) from calculated LDL (`13457-7`). The app keeps them in separate comparisons. For a blood pressure panel, `readings()` looks inside `component` for the systolic and diastolic readings. The graph and table use the recorded dates, values and units.

The app groups related tests for browsing. A group does not establish that all the tests came from the same lab order. CareCompare does not write questions or results back to the FHIR server.

### Follow one result from the server to the graph

In [loadRecord()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L1515-L1540), the app waits for SMART authorization before reading the patient record. These are the key calls, in order, with error checks omitted here.

```javascript
client = await FHIR.oauth2.ready();
const person = await client.patient.read();
await searchResults(client);
```

[searchResults()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L426-L444) uses the ID from that same authorized session. Selecting a different patient at sign-in changes the search automatically.

```javascript
const id = client.patient.id;
const query = new URLSearchParams({ patient:id, _count:100 });
const rows = await client.request("Observation?" + query, { flat:true, pageLimit:0 });
```

The server returns a FHIR Bundle, a collection of search results. `_count=100` requests up to 100 results per page. `pageLimit:0` tells the library to follow all available pages, and `flat:true` returns the resources as one list.

To trace an LDL result, follow these fields in an Observation.

| Field | What it tells CareCompare |
|---|---|
| `subject.reference` | Does the reading belong to the patient who signed in? |
| `code.coding` | Which test was performed? For example, LOINC `18262-6` identifies direct LDL. |
| `valueQuantity.value` and `valueQuantity.unit` | What was the result and how was it measured? |
| `effectiveDateTime` | When was it measured, if this field is available? |

[readings()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L386-L408) prepares each reading. [comparison()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L532) displays the selected dates side by side, and [trend()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L596) plots comparable measurements over time.

## Requirement 3. SMART workflow and settings

CareCompare uses the SMART JavaScript client, **fhirclient 3.0.1**, to handle sign-in and authorized requests. The two files to follow are [launch.html](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/launch.html) and [index.html](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html).

| Component | How it works in CareCompare |
|---|---|
| Launch type | The patient opens the app directly. The first value in `launchOptions`, 3, selects patient standalone mode. The patient chooses a record during sandbox sign-in. |
| FHIR server base URL (`iss`) | `launch.html` builds `sandboxIss` as `https://launch.smarthealthit.org/v/r4/sim/{encoded launch options}/fhir`. The library uses this address to discover where to send the browser for approval and where to exchange the code for a token. |
| Client ID | `my_web_app` identifies this public browser app. Anyone can see the ID. It cannot grant access to a patient record. |
| Scopes | The app requests the five permissions explained below. The server decides which permissions to grant. |
| Redirect URI | The relative address `index.html` resolves to `https://mlh253.github.io/Scan-Compare-Smart-App/index.html`. It tells the server where to return the browser. The address must match the one accepted for this client and used in the code exchange. |
| Start authorization | `FHIR.oauth2.authorize()` in `launch.html` starts sign-in with the server address, client ID, requested scopes and redirect URI. |
| Complete authorization | `loadRecord()` in `index.html` calls `FHIR.oauth2.ready()`. On return, the library checks that the response belongs to the sign-in it started and exchanges the short-lived authorization code for an access token. |

### What each scope requests

| Scope | Purpose |
|---|---|
| `launch/patient` | Ask the sandbox to identify the patient selected during sign-in. |
| `openid` | Request an ID token identifying the signed-in user. |
| `fhirUser` | Ask for a reference to the signed-in user’s FHIR record. |
| `patient/Patient.read` | Read the selected patient’s demographics. |
| `patient/Observation.read` | Search and read the selected patient’s observations. |

### From sign-in to the first authorized request

[Launch settings and authorization call excerpt](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/launch.html#L21-L43)

```javascript
FHIR.oauth2.authorize({
  clientId: "my_web_app",
  scope: "launch/patient openid fhirUser patient/Patient.read patient/Observation.read",
  redirectUri: "index.html",
  iss: sandboxIss
});
```

1. **Discover the server settings.** The library uses `iss` to find the sandbox’s authorization and token endpoints. The app redirects the browser to the sandbox for patient selection and approval.
2. **Return to CareCompare.** After approval, the sandbox redirects the browser to `index.html` with a temporary authorization code and a value called `state`. The library checks `state` to match the response to the original sign-in.
3. **Exchange the code.** [FHIR.oauth2.ready()](https://github.com/mlh253/Scan-Compare-Smart-App/blob/main/index.html#L1515-L1524) handles the return. The library exchanges the code at the token endpoint and prepares an authorized client. A client secret would be a private credential for the application. CareCompare runs in the browser as a public client and uses no client secret.
4. **Request the record.** The access token authorizes the requests within the granted permissions. The patient ID returned in the SMART response tells the app whose record to request. The library sends the token with the Patient and Observation requests described in Requirement 2.

If the server grants demographic access but denies observation access, the patient’s identity can still appear alongside a results error.

## Requirement 4. Accurate and understandable information

- The table compares up to three selected dates. The patient’s graph can show a longer history, with the selected readings highlighted. Repeated readings on the same day remain separate.
- The app uses the recorded measurement date when available. If it uses the date the result was issued, it labels that date. It identifies preliminary results and values rounded for display.
- Only dated numeric measurements with usable units can be plotted. Text results and values such as “less than 5” remain in the table. Missing readings leave gaps.
- **Not recorded** means a value is unavailable. An empty search and a failed request have different messages. Neither establishes that a result was normal or that a test was never performed.
- CareCompare displays reference ranges when the source provides them. It does not supply its own thresholds, diagnose a condition or recommend treatment.

## Requirement 5. Responsible development

Use fictional information throughout the app, including free-text questions. Questions and selections stay in the current page’s memory. Reloading, leaving the page or signing out can clear them.

The browser app uses a public client ID and has no embedded client secret. Keep passwords, authorization codes, access tokens, sharing keys and working links out of GitHub and submission materials. When recording, hide the address bar, developer storage, network details and scannable codes. Show the relevant source code and the synthetic results instead.

This demonstration depends on the sandbox and a third-party sharing service. It does not connect to a production EHR, verify a recipient’s professional identity or import results into a provider’s chart.

## Requirement 6. Kill the Clipboard

Patients can share selected results with their questions without copying values onto an intake form or recalling dates from memory. The provider can see which results prompted the question.

### Test the recipient view

1. In **Visit summary**, review the selected readings and questions. If you choose **Share words only**, the app removes the question’s links to readings. Separately selected results still appear. Clear those results too if you want to share only the question. Check the wording for any values you typed yourself.
2. Select **Preview provider view**. The patient’s name is included. Birth date, age, gender and the original record ID are excluded from the identity section.
3. To test electronic sharing, check **I reviewed this selection and want to share it.** Select **Create QR code**. This sends an encrypted copy to a third-party demo service. Printing the preview does not require that upload.
4. Scan the code with a second device without an active SMART session. The recipient should see a read-only summary with the selected questions, priorities and results. A graph appears when the shared data includes at least two comparable dated numeric readings. Check that the unselected general question is absent.
5. Compare the recipient screen with the preview, then sign out of the patient app. If the sharing service is unavailable, use print for a copy and retry the live sharing test before demonstrating it.

### How sharing works

`summaryDocument()` builds a FHIR document Bundle in the browser. It contains a Composition that organizes the patient’s questions, a name-only Patient and copies of the selected readings. The questions are labeled as the patient’s own words. `showReport()` uses the same document for preview, printing and the recipient view.

After confirmation, `createLink()` encrypts the document in the browser and uploads the encrypted copy to the [SMART Health Link demo host](https://api.vaxx.link/). The key travels in the part of the link after the # symbol, which the browser does not send to the demo host. The QR code carries the link. The recipient’s browser uses the key to open the summary without the patient’s SMART access token.

**Anyone who has the QR code or link may be able to read the summary.** Changing a selection or signing out does not revoke previously shared copies. Other viewers may display questions or graphs differently. Automatic EHR import and guaranteed revocation are outside the current app’s capabilities.
