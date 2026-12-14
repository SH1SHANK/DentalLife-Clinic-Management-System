# Permissions reference

One matrix, three enforcement layers. Frontend capabilities
(`src/features/auth/model/capabilities.ts`) only shape presentation;
PostgreSQL RLS/RPC checks and Edge re-authorization enforce everything.

| Capability | Staff | Admin | Super Admin | Enforced by |
| --- | --- | --- | --- | --- |
| `dashboard.view` | ✓ | ✓ | ✓ | Route guard + RLS |
| `patients.view` | ✓ | ✓ | ✓ | RLS (active staff reads) |
| `patients.manage` | ✓ | ✓ | ✓ | `save_patient_tx` |
| `patients.change_op_number` | — | ✓ | ✓ | `save_patient_tx` |
| `appointments.view` | ✓ | ✓ | ✓ | RLS + RPC checks |
| `patient-files.delete_saved` | — | ✓ | ✓ | `patient-files-r2` + `patient_file_action` |
| `team.view` | — | ✓ | ✓ | Team queries (admin directory) |
| `team.manage` | — | ✓ | ✓ | Invitations/requests RPCs |
| `team.manage_roles` | — | — | ✓ | `change_staff` |
| `team.manage_admins` | — | — | ✓ | `change_staff`, invitation role gate |
| `settings.manage` | — | ✓ | ✓ | `update_clinic_settings`, Google status |
| `profile.view` | ✓ | ✓ | ✓ | Self-service column grants |

## Structural rules (not capabilities)

- **Exactly one Super Admin** exists at any time (partial unique index);
  `change_staff` refuses `super_admin` targets and self-targets.
- **Authentication ≠ authorization:** a Supabase Auth user with no active
  `staff` row can sign in but reads/writes nothing clinical (RLS denies;
  UI shows the restricted screen).
- **Invitations:** `staff` role needs admin+ to invite; `admin` needs
  Super Admin; `super_admin` is never invitable.
- **Deactivation is immediate:** staff status + Auth ban + session
  revocation in `change_staff`; the next request from any device is denied.

The canonical narrative (including the session-theft residual risk and
break-glass recovery) lives in [SECURITY.md](../SECURITY.md).
