import "dotenv/config";
import express from "express";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const {
  PAYPAL_CLIENT_ID,
  PAYPAL_CLIENT_SECRET,
  PAYPAL_MODE = "sandbox",
} = process.env;

const PAYPAL_BASE_URL =
  PAYPAL_MODE === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

// ---------- Validation ----------

const ALLOWED_CURRENCIES = new Set(["USD", "EUR", "GBP", "JPY", "CAD", "AUD"]);
const PAYPAL_ORDER_ID_RE = /^[A-Z0-9]{13,20}$/;

function validateAmount(amount, currency) {
  const num = parseFloat(amount);
  if (!Number.isFinite(num) || num <= 0) {
    return "Amount must be a positive number";
  }
  if (num > 1000000) {
    return "Amount exceeds maximum";
  }
  // JPY does not support decimals
  if (currency === "JPY" && !Number.isInteger(num)) {
    return "JPY does not support decimal amounts";
  }
  return null;
}

function validateOrderID(orderID) {
  if (!orderID || !PAYPAL_ORDER_ID_RE.test(orderID)) {
    return "Invalid order ID format";
  }
  return null;
}

// ---------- Rate limiting (simple in-memory) ----------

const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;

function rateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now - entry.start > RATE_LIMIT_WINDOW_MS) {
    rateLimitMap.set(key, { start: now, count: 1 });
    return next();
  }

  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: "Too many requests. Try again later." });
  }

  return next();
}

// Clean up stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitMap) {
    if (now - entry.start > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(key);
    }
  }
}, 5 * 60_000);

// ---------- Middleware ----------
app.use(express.json({ limit: "1kb" }));
app.use(express.static(join(__dirname, "public")));
app.use("/api", rateLimit);

// ---------- PayPal helpers ----------

/** Get an OAuth 2.0 access token from PayPal. */
async function getAccessToken() {
  const credentials = Buffer.from(
    `${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("PayPal auth error:", res.status, text);
    throw new Error("PayPal authentication failed");
  }

  const data = await res.json();
  return data.access_token;
}

/** Create a PayPal order. */
async function createOrder(cart) {
  const accessToken = await getAccessToken();

  // Format amount: JPY has 0 decimals, others have 2
  const value =
    cart.currency === "JPY"
      ? String(Math.round(parseFloat(cart.amount)))
      : parseFloat(cart.amount).toFixed(2);

  const res = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          amount: {
            currency_code: cart.currency,
            value,
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("PayPal create order error:", res.status, text);
    throw new Error("Failed to create PayPal order");
  }

  return res.json();
}

/** Capture payment for an approved order. */
async function captureOrder(orderID) {
  const accessToken = await getAccessToken();

  const res = await fetch(
    `${PAYPAL_BASE_URL}/v2/checkout/orders/${orderID}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
    }
  );

  if (!res.ok) {
    const text = await res.text();
    console.error("PayPal capture error:", res.status, text);
    throw new Error("Failed to capture payment");
  }

  return res.json();
}

// ---------- API Routes ----------

/** Provide the client ID to the frontend (avoids hardcoding in HTML). */
app.get("/api/config", (_req, res) => {
  res.json({ clientId: PAYPAL_CLIENT_ID });
});

/** Create an order on the server when the buyer clicks the PayPal button. */
app.post("/api/orders", async (req, res) => {
  try {
    const { amount = "10.00", currency = "USD" } = req.body;

    // Validate currency
    if (!ALLOWED_CURRENCIES.has(currency)) {
      return res.status(400).json({ error: "Unsupported currency" });
    }

    // Validate amount
    const amountError = validateAmount(amount, currency);
    if (amountError) {
      return res.status(400).json({ error: amountError });
    }

    const order = await createOrder({ amount, currency });
    res.json(order);
  } catch (err) {
    console.error("Create order error:", err.message);
    res.status(500).json({ error: "Failed to create order. Please try again." });
  }
});

/** Capture payment after the buyer approves the order. */
app.post("/api/orders/:orderID/capture", async (req, res) => {
  try {
    const { orderID } = req.params;

    // Validate order ID format to prevent path traversal
    const idError = validateOrderID(orderID);
    if (idError) {
      return res.status(400).json({ error: idError });
    }

    const captureData = await captureOrder(orderID);
    res.json(captureData);
  } catch (err) {
    console.error("Capture order error:", err.message);
    res.status(500).json({ error: "Failed to capture payment. Please try again." });
  }
});

// ---------- Start ----------
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`PayPal mode: ${PAYPAL_MODE}`);
});
