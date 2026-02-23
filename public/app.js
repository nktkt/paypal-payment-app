/** PayPal Payment App – Frontend */

const amountInput = document.getElementById("amount");
const currencySelect = document.getElementById("currency");
const displayPrice = document.getElementById("display-price");
const resultDiv = document.getElementById("result");
const spinner = document.getElementById("spinner");

// Currency symbol map
const symbols = { USD: "$", EUR: "\u20ac", GBP: "\u00a3", JPY: "\u00a5", CAD: "CA$", AUD: "A$" };

function updateDisplayPrice() {
  const sym = symbols[currencySelect.value] || "";
  const val = parseFloat(amountInput.value) || 0;
  const formatted =
    currencySelect.value === "JPY" ? val.toFixed(0) : val.toFixed(2);
  displayPrice.textContent = `${sym}${formatted}`;
}

amountInput.addEventListener("input", updateDisplayPrice);
currencySelect.addEventListener("change", updateDisplayPrice);

/** Safely set result message using textContent (no XSS). */
function showResult(type, title, detail) {
  resultDiv.className = `result ${type}`;
  resultDiv.textContent = "";

  const strong = document.createElement("strong");
  strong.textContent = title;
  resultDiv.appendChild(strong);

  if (detail) {
    resultDiv.appendChild(document.createElement("br"));
    const span = document.createElement("span");
    span.textContent = detail;
    resultDiv.appendChild(span);
  }
}

function hideResult() {
  resultDiv.className = "result";
  resultDiv.textContent = "";
}

/** Currently loaded SDK currency – used to detect when we need to reload. */
let loadedCurrency = null;
let paypalReady = false;

/** Load the PayPal JS SDK dynamically after fetching the client ID from the server. */
async function initPayPal() {
  try {
    const configRes = await fetch("/api/config");
    if (!configRes.ok) throw new Error("Failed to load PayPal config");
    const { clientId } = await configRes.json();

    if (!clientId || clientId === "your_sandbox_client_id_here") {
      showResult(
        "error",
        "Setup required:",
        "Set your PayPal credentials in the .env file. Get sandbox credentials at https://developer.paypal.com/dashboard/applications/sandbox"
      );
      return;
    }

    window.__paypalClientId = clientId;
    await loadPayPalSDK(clientId, currencySelect.value);

    // Reload SDK when currency changes
    currencySelect.addEventListener("change", async () => {
      const newCurrency = currencySelect.value;
      if (newCurrency !== loadedCurrency) {
        await loadPayPalSDK(window.__paypalClientId, newCurrency);
      }
    });
  } catch (err) {
    console.error("Init error:", err);
    showResult("error", "Initialization error:", err.message);
  }
}

/** Load (or reload) the PayPal JS SDK for a given currency and render buttons. */
async function loadPayPalSDK(clientId, currency) {
  // Remove old SDK script if reloading
  const oldScript = document.getElementById("paypal-sdk");
  if (oldScript) {
    oldScript.remove();
    // PayPal SDK registers global – clear button container
    document.getElementById("paypal-button-container").textContent = "";
  }

  await loadScript(
    `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=${encodeURIComponent(currency)}&components=buttons&enable-funding=venmo,paylater,card`,
    "paypal-sdk"
  );

  loadedCurrency = currency;
  paypalReady = true;
  renderButtons();
}

function renderButtons() {
  paypal
    .Buttons({
      style: {
        layout: "vertical",
        color: "gold",
        shape: "rect",
        label: "paypal",
      },

      createOrder: async () => {
        hideResult();
        const amount = amountInput.value;
        const currency = currencySelect.value;

        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount, currency }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Could not create order");
        }

        const order = await res.json();
        return order.id;
      },

      onApprove: async (data) => {
        spinner.classList.add("active");

        try {
          const res = await fetch(`/api/orders/${encodeURIComponent(data.orderID)}/capture`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          });

          spinner.classList.remove("active");

          if (!res.ok) {
            const err = await res.json();
            showResult("error", "Capture failed:", err.error);
            return;
          }

          const orderData = await res.json();
          const capture =
            orderData?.purchase_units?.[0]?.payments?.captures?.[0];

          if (capture?.status === "COMPLETED") {
            showResult(
              "success",
              "Payment successful!",
              `Transaction ID: ${capture.id} | Amount: ${capture.amount.currency_code} ${capture.amount.value}`
            );
          } else {
            showResult(
              "success",
              `Order ${orderData.status}`,
              `Order ID: ${orderData.id}`
            );
          }
        } catch (err) {
          spinner.classList.remove("active");
          showResult("error", "Error:", err.message);
        }
      },

      onCancel: () => {
        showResult("error", "Payment was cancelled.", "");
      },

      onError: (err) => {
        console.error("PayPal error:", err);
        showResult("error", "Error:", err.message || String(err));
      },
    })
    .render("#paypal-button-container");
}

/** Helper: load an external script and return a promise. */
function loadScript(src, id) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    if (id) script.id = id;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Failed to load PayPal SDK"));
    document.head.appendChild(script);
  });
}

// Go
initPayPal();
