# PayPal Payment App

A lightweight PayPal Standard Checkout integration built with Node.js and Express. Accepts payments via PayPal, credit/debit cards, Venmo, and Pay Later — using the PayPal Orders API v2.

![Screenshot](docs/screenshot.png)

## Features

- **PayPal Standard Checkout** — PayPal, Venmo, Pay Later, Credit/Debit cards
- **Multi-currency** — USD, EUR, GBP, JPY, CAD, AUD
- **Server-side order management** — Create and capture orders via PayPal REST API v2
- **Dynamic SDK loading** — PayPal JS SDK reloads when currency changes
- **Input validation** — Amount, currency, and order ID validated on both client and server
- **Rate limiting** — Per-IP rate limiting on API endpoints
- **XSS protection** — DOM-based rendering (no `innerHTML`)

## Quick Start

### 1. Get PayPal Sandbox Credentials

Sign up at the [PayPal Developer Dashboard](https://developer.paypal.com/dashboard/applications/sandbox) and create a sandbox app to get your **Client ID** and **Client Secret**.

### 2. Install & Configure

```bash
npm install
cp .env.example .env
```

Edit `.env` with your credentials:

```
PAYPAL_CLIENT_ID=your_client_id
PAYPAL_CLIENT_SECRET=your_client_secret
PAYPAL_MODE=sandbox
PORT=3001
```

### 3. Run

```bash
npm start
```

Open `http://localhost:3001` in your browser.

For development with auto-reload:

```bash
npm run dev
```

## Project Structure

```
├── server.js            # Express server, PayPal API integration
├── public/
│   ├── index.html       # Payment page
│   ├── app.js           # PayPal JS SDK loading & button rendering
│   └── style.css        # Styles
├── .env.example         # Environment variable template
├── .gitignore
└── package.json
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/config` | Returns the PayPal client ID for frontend SDK |
| `POST` | `/api/orders` | Creates a PayPal order |
| `POST` | `/api/orders/:orderID/capture` | Captures payment for an approved order |

## How It Works

1. **Frontend** loads the PayPal JS SDK and renders payment buttons
2. **Buyer clicks a button** → frontend calls `POST /api/orders` → server creates an order via PayPal API
3. **Buyer approves** payment in the PayPal popup
4. **Frontend calls** `POST /api/orders/:id/capture` → server captures the payment
5. **Success** is displayed with the transaction ID

## Security

- Credentials are stored in `.env` (excluded from version control via `.gitignore`)
- Server-side OAuth 2.0 authentication — client secret is never exposed to the browser
- Order ID validated with regex to prevent path traversal
- Amount and currency validated with allowlists and range checks
- Error messages are generic — internal details are logged server-side only
- Request body size limited to 1 KB
- Rate limiting: 30 requests per minute per IP

## Going Live

1. Get live credentials from the [PayPal Developer Dashboard](https://developer.paypal.com/dashboard/applications/live)
2. Update `.env`:
   ```
   PAYPAL_CLIENT_ID=your_live_client_id
   PAYPAL_CLIENT_SECRET=your_live_client_secret
   PAYPAL_MODE=live
   ```
3. Restart the server

## License

MIT
