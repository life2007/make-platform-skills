# Configure automations and event subscriptions

“Send the standard order-created event to our ERP” is a subscription. “When an order qualifies, send the purchasing system a request in its own format” is an automation. When either would fit, ask who should apply the business rule and which payload the receiver expects. Do not configure both.

Check `makecli automation --help` or `makecli event --help` first. If the installed release lacks the requested command, explain the limitation; do not call internal APIs. Use the selected profile and the application role explicitly requested by the user. Never infer a live destination from an example. The examples below assume `APP_ROLE` is set to the chosen role.

## Example: purchase order notification

1. Inspect the application's schema. Confirm the order object and the amount field, what counts as a qualifying order, and the recipient or HTTP destination. Do not invent field names or request secrets in chat.
2. Prepare a complete Make.Automation JSON or YAML file. For example, after confirming these fields, a record-created trigger may use the condition `amount > 100000`; an HTTP action can use `{{_trigger.record.orderNo}}` in its body. Sensitive authentication headers take complete Secret references, not plaintext. Store no credentials in the definition.
   For a complete example of the file format, see the [purchase order automation definition](https://github.com/qfeius/makecli/blob/main/docs/automation.md). Use only trigger and action types supported by the user's installed platform.
3. Validate and create the disabled rule:

~~~sh
makecli automation validate -f purchase-alert.yaml --action create --app purchasing --appRole "$APP_ROLE"
makecli automation create -f purchase-alert.yaml --app purchasing --appRole "$APP_ROLE"
makecli automation get purchase_alert --app purchasing --appRole "$APP_ROLE"
~~~

4. To change only one setting, start with the **full definition** returned by get, edit that setting, validate with `--action update`, then run `automation update purchase_alert -f purchase-alert.yaml` with the same app flags. Update replaces the definition, not just the supplied fields. Preserve status, steps and timezone. For an enabled automation, review changed paths and obtain consent before adding `--confirm`. Do not retry an uncertain write without first reading the original key.
5. Only when asked to start delivery, run `automation enable purchase_alert` with the same app flags. A valid definition is not proof of delivery. For an authorized real event, use `automation run list --key purchase_alert`, then `automation run get <run-id>`. Check readiness, final status and the selected steps. An HTTP success is not proof the recipient completed its business process. Use `automation disable purchase_alert` to stop future triggers; history remains readable.

## Example: order changes to ERP

Use `event catalog list`, inspect current subscriptions, then `event subscription create` and `event subscription get <subscription-id>`. Follow installed help for credential input: do not put verification tokens in chat, files, or command arguments. For updates, read the current version and preserve other subscribed objects. Distinguish address verification from business delivery: correlate a real event with `event notification list` and `event notification get <notification-id>`. Do not resend a failed notification without explicit intent.
