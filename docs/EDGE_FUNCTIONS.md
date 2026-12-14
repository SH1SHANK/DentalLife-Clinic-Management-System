# Edge Functions

| Endpoint | Responsibility |
| --- | --- |
| `manage-staff` | Legacy staff provisioning (superseded by `clinic-invitations`; retained for rollback window) |
| `clinic-invitations` | Invitation create/regenerate/revoke/send/record-delivery (admin-gated; role authority enforced in RPCs called with the caller's JWT) |
| `google-calendar` | Fixed-connection status and staff appointment invitations |
| `patient-files-r2` | Private clinical files and profile avatars |
| `submit-access-request` | Public staff access requests: password-free, quota-checked RPC via service role (the only JWT-exempt endpoint). Approval issues a clinic invitation; credentials are created during onboarding |

Authenticated handlers verify the user and current staff access before privileged operations. Set `DENTALLIFE_APP_URL` to the exact frontend origin and `DENTALLIFE_ALLOWED_ORIGINS` only for additional approved origins. Keep service credentials in Edge secrets, never in Vite, logs or source control. See [Google configuration](GOOGLE_CALENDAR.md).

## R2

Use one private Standard bucket per environment with public development URLs and custom domains disabled. Supply `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` on the backend. Limit credentials to object read/write on this bucket. Allow only the exact frontend origins, GET and PUT, and headers `Content-Type`, `Content-Length`, `If-None-Match`. Expire only `staging/` objects after one day.

A reservation authorizes a short-lived staging PUT. The server checks the stored object before promotion to a separate opaque key. A staging URL cannot write the permanent file. Retrieve previews through newly authorized, short-lived GETs; never persist them in a service worker or local storage. Archive retained records. When permanent deletion is authorized, keep the pending marker until R2 deletion is confirmed and retry failures explicitly.

`scripts/deploy-edge-functions.sh` deploys these five endpoints and requires an explicit `SUPABASE_PROJECT_REF`.

Optional invitation email delivery: set `RESEND_API_KEY` and `RESEND_FROM` Edge secrets to send branded invitation emails via Resend (templates in `supabase/functions/_shared/invitation-email.ts`). Without them, creation succeeds with `delivery: "manual"` and administrators share the link via the app (copy / WhatsApp / native share) — never reported as sent. `DENTALLIFE_APP_URL` must be the exact frontend origin or invitation links cannot be built. Locally, these variables belong in `supabase/functions/.env` (gitignored). The Phase 12/12.2 cutovers on the primary project are complete; legacy sync, worker, access-request and OAuth-callback endpoints were retired (see [Phase 12 report](archive/PHASE_12_REPORT.md) and [Phase 12.2 report](archive/PHASE_12_2_REPORT.md)).
