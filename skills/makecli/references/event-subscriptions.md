# Subscribe to record changes

Example: “Send each new purchase order to our ERP.” Make delivers its standard event; the ERP decides how to process it. If Make must check an amount, run on a schedule, or send a custom payload instead, use an [automation](automation.md).

## Choose the source and receiver

Check `makecli event --help` and the installed subcommand help. If unavailable, report that limitation rather than calling internal APIs. Use the main App key with `--app`. Keep the same profile and app environment throughout: beta by default (use explicit `--appRole beta` with older clients); add `--appRole prod` to every command only when production was requested. Beta sends real callbacks too.

```sh
makecli event catalog list --app purchasing --output json
makecli event subscription list --app purchasing --output json
```

Use an object and event type returned by the catalog. Inspect existing subscriptions before creating one: the same object can legitimately feed multiple receivers. Confirm the intended HTTPS receiver can answer Make's address verification. Do not infer the destination from the example.

## Create and check delivery

For a confirmed `purchase_order` object, the public configuration in `subscription.json` looks like:

```json
{
  "name": "采购订单同步到 ERP",
  "callback": {"url": "https://erp.example.com/events"},
  "eventSubscriptions": [
    {"entityKey": "purchase_order", "eventTypes": ["make.record.created"]}
  ]
}
```

```sh
makecli event subscription create --app purchasing --json subscription.json
makecli event subscription get "$SUBSCRIPTION_ID" --app purchasing --output json
makecli event notification list --subscription-id "$SUBSCRIPTION_ID" --app purchasing --output json
makecli event notification get "$NOTIFICATION_ID" --app purchasing --output json
```

Creation requires event-group management and Secret write permission. In an interactive terminal the operator enters the Verification Token at the prompt; add `--encrypt` to prompt for an Encrypt Key too.

Without a terminal, add `--from-stdin` to the create command and pipe one JSON object directly from a user-authorized secret source. Its required field is `verificationToken`; include `encryptKey` only for encrypted delivery. Do not combine this mode with `--encrypt`. Never put credential values in chat, arguments, configuration files or logs. If no authorized source is available, stop and ask the operator to complete the interactive step; do not invent a credential.

Use the returned `subscriptionId` for the readback. Address verification proves reachability, not delivery: after an authorized matching change, take the `notificationId` from the list and check its status and attempts. Report the environment and distinguish delivery from downstream business success.

## Modify or retry

- Before modifying or deleting, fetch the subscription and use its current `configVersion` as `--expected-version`. Changing `eventSubscriptions` replaces the list: preserve unrelated selections and confirm removals. Do not delete and recreate to make an edit.
- If create/update times out with an unknown result, keep the original environment, configuration and `--client-request-id`; for updates keep the original expected version. Do not issue a fresh create blindly.
- To investigate a failure, read the notification first. Retry only when requested and allowed: for `BLOCKED` use the observed `attemptCount` with `--expected-attempt-count`; for `PROCESS_BLOCKED` use `processAttemptCount` with `--expected-process-attempt-count`. Supply a reason. A retry receipt means scheduled, not delivered; read the same notification again to confirm.
