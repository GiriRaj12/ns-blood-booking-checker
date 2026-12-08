# NS Health Appointment Monitor

A small Node.js job that checks the NS Health booking endpoint every 15 minutes and emails you when new response entries appear or when the request fails.

## 1. Create a private GitHub repository

Create a new **private** repository and upload these files.

## 2. Configure Gmail

1. Enable 2-Step Verification on your Google account.
2. Create an App Password at https://myaccount.google.com/apppasswords.
3. Copy the 16-character app password. Do not use your normal Gmail password.

## 3. Add GitHub Actions secrets

In your repository, open **Settings → Secrets and variables → Actions → New repository secret**.

Add:

| Secret name | Value |
|---|---|
| `GMAIL_USER` | Your Gmail address used to send the alerts |
| `GMAIL_APP_PASSWORD` | The Google App Password (not your normal password) |
| `ALERT_EMAIL` | The email address where you want to receive alerts |

The sender Gmail account and recipient can be the same.

## 4. Push the files

Make sure `package-lock.json` is included. Generate it locally by running:

```bash
npm install
```

Then commit and push all files to GitHub.

## 5. Enable and test

1. Open the repository's **Actions** tab.
2. Enable workflows if GitHub prompts you.
3. Select **NS Health Appointment Monitor**.
4. Choose **Run workflow** to test immediately.
5. Check the run logs and your inbox.

After that, GitHub schedules it every 15 minutes. Scheduled runs may be delayed during periods of high GitHub Actions load.

## How alerts work

- A newly appearing array entry triggers an availability email.
- An empty array does not trigger an availability email.
- The first failed check in an outage triggers one failure email.
- Further failures during the same outage do not send repeated emails.
- The first successful check after an outage sends a recovery email.
- The last observed entries and failure status are saved in `state.json` by the workflow.

## Important: confirm the JSON shape

This initial version expects the API response to be a top-level JSON array, matching the assumption that you described. It treats each array entry as an availability item and compares entries between runs.

If the endpoint returns an array of dates with nested slot lists, this still detects new array entries, but it may notify at the date level rather than individual appointment-slot level. Inspect the first successful run's logs and refine the parser if needed.

## Security

- Keep the repository private.
- Never commit Gmail App Passwords, cookies, or session IDs.
- The request intentionally does not send browser cookies.
- Revoke the App Password in your Google Account if it is ever exposed.
