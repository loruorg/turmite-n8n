# n8n-nodes-turmite

[n8n](https://n8n.io) community nodes for [Turmite](https://turmite.com), a free crypto payment gateway that you run on your own server. Customers pay in Bitcoin, Monero, ETH, USDT, USDC and other coins to addresses that belong to you.

- **Turmite** creates invoices and payments, reads payments and payouts, and converts a price to a coin. An AI agent can use it as a tool.
- **Turmite Trigger** starts a workflow when a payment or a payout changes, for example when an order is paid.

The nodes send requests to your Turmite server and to no other address.

## Requirements

- n8n 1.123 or later, or n8n 2.
- A [Turmite server](https://turmite.com/docs/install/) that n8n can reach. For the trigger, Turmite must also reach n8n. On mainnet, Turmite sends webhooks only to public `https` addresses.

## Install

In n8n, open **Settings > Community nodes > Install** and enter `n8n-nodes-turmite`. The [n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/) has more ways.

## Credentials

| Credential | Field | Value |
| --- | --- | --- |
| Turmite API | Turmite URL | The site URL of your server, for example `https://pay.example.com`. It can have a path |
| | API Key | A project key (`tm_...`) from **API keys** in the Turmite dashboard |
| Turmite Webhook API | Signing Secret | The secret of the webhook, see [Turmite Trigger](#turmite-trigger) |

## Turmite node

| Resource | Operation | Result |
| --- | --- | --- |
| Invoice | Create | `invoice_url`, a checkout page where the customer selects the coin |
| Payment | Create | A payment in one coin, with `pay_address` and `pay_amount` for your own page |
| Payment | Get, Get Many | Payments with their status and the amount received |
| Currency | Get Many | The coins that your project accepts now |
| Currency | Estimate Price | A price in a coin at the current rate |
| Payout | Get Batch | The payouts of a batch, one item for each |

`payment_id`, `invoice_id` and `purchase_id` are always text.

To make a payment safe to repeat, set **Idempotency Key** to your order number. Turmite then returns the first payment for a second request with that key.

The node cannot create payouts, because Turmite asks for the login and the two-factor code of an admin.

## Turmite Trigger

Turmite can send events in two ways. Each has its own secret.

| | Endpoint | IPN callback URL |
| --- | --- | --- |
| Sends | All payments and payouts of the project | The payments of the invoices you create with this URL |
| Where you put the URL of the trigger | **Webhooks > Add endpoint** in Turmite | The field **IPN Callback URL** of the Turmite node |
| Signing secret | Shown one time when you add the endpoint | **Settings > General > IPN secret** in Turmite |

1. Add the trigger to a workflow and select the events.
2. Copy its **production URL** to one of the two places.
3. Save the secret in a **Turmite Webhook API** credential.
4. Publish the workflow (n8n 1: turn on **Active**). For an endpoint, select the event **Test Event** and click **Send test** in Turmite.

| Event | Meaning |
| --- | --- |
| Payment Waiting | A payment was created |
| Payment Confirming, Payment Confirmed | A deposit is on the chain, or has its confirmations. Do not ship yet |
| Payment Partially Paid | The customer sent less than the amount and can send the rest |
| Payment Finished | Paid. Ship the order |
| Payment Expired | The payment window closed. A late deposit can still finish the payment |
| Payment Refunded | An admin recorded a refund in Turmite |
| Payout ... | A payout got this [status](https://turmite.com/docs/statuses/#payout-statuses) |

The trigger answers `401` to a wrong signature and to a delivery older than 5 minutes. It starts the workflow one time for each change of a payment: it ignores a repeated delivery, a second Payment Finished after a later deposit, and an old status that arrives after a newer one. It remembers the last 500 payments and payouts.

Before you ship, compare `price_amount` and `price_currency` with your order.

## Examples

Send an invoice for a form:

1. **n8n Form Trigger** with the fields for the product and the email address
2. **Turmite**, Invoice: Create, with the price, the **Order ID** and the **IPN Callback URL**
3. **Send Email** with `{{ $json.invoice_url }}`

Ship a paid order:

1. **Turmite Trigger**, event Payment Finished
2. **Postgres**, a query that reads the order `{{ $json.order_id }}`
3. **If**, the price of the order is equal to `{{ $('Turmite Trigger').item.json.price_amount }}`
4. The node that ships the order

## Test

Turmite has a [demo mode](https://turmite.com/docs/quick-start/) with simulated chains. Create an invoice in n8n, open its URL and pay it with the test buttons of the payment in the Turmite dashboard.

## Help

The [n8n guide on turmite.com](https://turmite.com/docs/n8n/) has all fields and a list of problems. Open an [issue](https://github.com/turmitehq/turmite-n8n/issues) or write to contact@turmite.com. The source of Turmite is at https://github.com/turmitehq/turmite.

[MIT license](LICENSE)
