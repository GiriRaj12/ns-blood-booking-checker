const fs = require("node:fs/promises");
const path = require("node:path");
const nodemailer = require("nodemailer");

const API_URL =
  "https://booking.nshealth.ca/qmaticwebbooking/rest/schedule/branches/7c6f6e569ba117c6a0c6e85558c43b7b24408081718ec70705147502c7f4277c/dates;servicePublicId=fd57ef8854a2d75c6cb1eb65e9ed21eca6e4b6ac9d43bcbf59ec01845568f56a;customSlotLength=10";

const STATE_PATH = path.join(__dirname, "..", "state.json");

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function getTransport() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: requiredEnv("GMAIL_USER"),
      pass: requiredEnv("GMAIL_APP_PASSWORD").replace(/\s/g, ""),
    },
  });
}

async function sendEmail(subject, text) {
  const transporter = getTransport();
  await transporter.sendMail({
    from: `"NS Health Monitor" <${requiredEnv("GMAIL_USER")}>`,
    to: requiredEnv("ALERT_EMAIL"),
    subject,
    text,
  });
}

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_PATH, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") {
      return { knownSlots: [], failureNotified: false };
    }
    throw error;
  }
}

async function writeState(state) {
  await fs.writeFile(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

// Stable serialization helps avoid alerts caused only by JSON property order.
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(
      key => `${JSON.stringify(key)}:${stableStringify(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function main() {
  const state = await readState();

  try {
    const response = await fetch(API_URL, {
      method: "GET",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
        Referer: "https://booking.nshealth.ca/qmaticwebbooking/",
        "User-Agent": "Mozilla/5.0 (compatible; NSHealthAppointmentMonitor/1.0)",
      },
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      throw new Error(`NS Health API returned HTTP ${response.status}`);
    }

    const data = await response.json();

    // This version expects the endpoint to return a top-level JSON array.
    // If the response is an object, update this extraction after inspecting it.
    if (!Array.isArray(data)) {
      throw new Error(
        `Unexpected response: expected a JSON array, received ${typeof data}. ` +
        `Inspect the API response and update the availability parser.`
      );
    }

    const currentSlots = data.map(stableStringify);
    const previousSlots = new Set(state.knownSlots || []);
    const newSlots = currentSlots.filter(slot => !previousSlots.has(slot));

    if (newSlots.length > 0) {
      const readable = newSlots.map(slot => {
        try { return JSON.stringify(JSON.parse(slot), null, 2); }
        catch { return slot; }
      }).join("\n\n--------------------\n\n");

      await sendEmail(
        `NS Health: ${newSlots.length} new availability item(s)`,
        `The NS Health booking API returned ${data.length} item(s).\n` +
        `${newSlots.length} item(s) were not present in the previous check.\n\n` +
        `${readable}\n\nCheck the official booking page to confirm and book.`
      );
      console.log(`Sent availability email for ${newSlots.length} new item(s).`);
    } else {
      console.log(`No new availability. API returned ${data.length} item(s).`);
    }

    // Replace the remembered set with the latest result. If an item disappears
    // and later returns, it will trigger a new notification.
    state.knownSlots = currentSlots;

    if (state.failureNotified) {
      await sendEmail(
        "NS Health Monitor: service recovered",
        "The NS Health booking API is responding successfully again."
      );
      console.log("Sent recovery email.");
    }

    state.failureNotified = false;
    await writeState(state);
  } catch (error) {
    console.error("Monitoring check failed:", error);

    if (!state.failureNotified) {
      // Set the flag only after the email is successfully sent.
      await sendEmail(
        "NS Health Monitor: request failed",
        `The appointment availability check failed.\n\n` +
        `Time: ${new Date().toISOString()}\n` +
        `Error: ${error.stack || error.message}`
      );
      state.failureNotified = true;
      await writeState(state);
      console.log("Sent first failure notification.");
    } else {
      console.log("Failure notification already sent for this outage; suppressing duplicate.");
    }

    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error("Fatal monitor error:", error);
  process.exitCode = 1;
});
