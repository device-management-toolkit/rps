# Console contract test

RPS's console-mode code against a real Console, PostgreSQL and Vault; no RPS server, not in `npm test`.

## Build the Console image and run

From a checkout of the Console branch under test (`feat/rps-console-mode`, which must include the
`proxyconfigs` and `profiles_proxyconfigs` tables), at its root:

```sh
DOCKER_BUILDKIT=1 docker build --file Dockerfile --tag console:rps-contract .
```

Then, in this repo (needs Docker Compose v2.17 or later, for `--wait-timeout`; `curl` for the key check):

```sh
mkdir -p /tmp/contract-run
CONSOLE_IMAGE=console:rps-contract test/console-contract/run.sh /tmp/contract-run
```

`run.sh` starts the stack (`docker-compose.yml`), waits for every healthcheck (Console's is
`/app --health`), checks that Console wrote its key to Vault, runs `npm run test:contract`, writes
timestamped `docker compose logs` into the work directory on failure and always runs
`docker compose down -v` for its own project. It deletes no files and overwrites no log.
`npm run typecheck:contract` type-checks the test and its vitest config (`tsconfig.contract.json`).

| Variable                 | Default                | Purpose                                            |
| ------------------------ | ---------------------- | -------------------------------------------------- |
| `CONSOLE_IMAGE`          | (required)             | Console image built from the branch under test     |
| `CONTRACT_PROJECT`       | `rps-console-contract` | Compose project name; must start with that default |
| `CONTRACT_POSTGRES_PORT` | `55432`                | Host port (127.0.0.1) for PostgreSQL               |
| `CONTRACT_VAULT_PORT`    | `58200`                | Host port (127.0.0.1) for Vault                    |
| `CONTRACT_CONSOLE_PORT`  | `58181`                | Host port (127.0.0.1) for Console's HTTP API       |
| `CONTRACT_VAULT_TOKEN`   | `contract-root-token`  | Dev-mode Vault root token                          |

Console runs with `DB_PROVIDER=postgres`, a `postgres://` DSN, `AUTH_DISABLED=true`, CIRA enabled, the
test vector key in `APP_ENCRYPTION_KEY` and `SECRETS_PATH=secret/data/`, so it writes the key to Vault at
`secret/data/keys`, field `default-security-key`. RPS gets `RPS_CONSOLE_MODE`, `RPS_CONNECTION_STRING`,
`RPS_VAULT_ADDRESS`, `RPS_VAULT_TOKEN` and `RPS_SECRETS_PATH=secret/data/`. Proxies: Console gets
`NO_PROXY`/`no_proxy` for `vault` and `postgres` (a host proxy would otherwise leave Vault without the
key), and `run.sh` appends `localhost,127.0.0.1` to both for the test process.

## What each test proves

Configuration is read as RPS reads it in console mode: the postgres tables from `DbCreatorFactory`, and the
secrets through the console secrets provider's existing paths (`profiles/`, `CIRAConfigs/`, `Wireless/`,
`certs/`) with the record's tenant. Every configuration test runs under its own random tenant.

1. RPS reads Console's encryption key from Vault at the path Console wrote it.
2. A CIRA config (static password), a wireless config and a profile using both, created through Console,
   read back through the tables (username, SSID, tags, CIRA config name, wifiConfigs, no proxy configs);
   the provider answers the plaintext MPS password, PSK and AMT/MEBx passwords. Another tenant reads none
   of them.
3. A CIRA config created with password generation on: the provider answers no MPS password (RPS generates).
4. A profile created with tags `[]` reads back as `[]`.
5. A profile with no wireless config and no proxy reads back (the profile query joins Console's
   `profiles_proxyconfigs`, which must exist; the startup schema check also requires `proxyconfigs`).
6. A profile with random AMT and MEBx passwords and an 802.1X Wi-Fi config: the 802.1X config reads back,
   and the provider answers `null` passwords and a `null` PSK.
7. A domain with a generated PFX, read as activation reads it (`DomainCredentialManager` with the device's
   FQDN), comes back with the same PFX bytes and password; another tenant finds no domain.
8. A device RPS upserts, with the deviceInfo and mode RPS's own mapping (`toConsoleDeviceInfo`,
   `finalCurrentMode`) builds, is returned by Console's get (hostname, tags, `mpsusername`, deviceInfo
   `discovered` false, `currentMode`, `features`, `upid`, `lastSynced`) and list endpoints; the
   `currentmode` and `discovered` columns hold the mode and `false`.
9. A row written as a CIRA activation writes it (upsert, then credentials with the MPS password) shows
   that `mpsusername` in Console.
10. A Console `PATCH` of `friendlyName` (which decrypts and re-encrypts every password column) keeps the
    AMT, MEBx, MPS and pending passwords and the TLS certificate, and the `currentmode` and `discovered`
    columns. Console's API never returns a password, so they are read back through RPS.
11. The three new columns exist; a Console `PATCH` of the AMT password keeps RPS's pending values, and
    RPS decrypts Console's new password.
12. Console-created device fields an RPS upsert does not send survive; RPS reads Console's AMT password.
13. RPS's console secrets provider reads Console's CIRA root (`certs/root`) as `MPSCerts`; the
    certificate and key parse with the parsers RPS's TLS code uses, and the key matches the certificate.
14. An upsert under tenant `t2` of a `t1` device throws `ConsoleDeviceTenantError`; the row is unchanged.
15. RPS's `delete` removes the row and Console then answers 404 for the guid.
16. A device RPS registers has, in Console's GET, an `id` of the form Console generates (a v4 UUID), and a
    `createdDate` and `lastUpdated` in Console's timestamp format; `connectionType` is `Direct`.
17. An RPS edit refreshes `lastUpdated`, keeps `id` and `createdDate`, and a new CIRA username makes the
    `connectionType` `CIRA`.
18. With Console's soft delete on (`APP_SOFT_DELETE_DEVICES=true` in the compose file), a device deleted
    through Console's API is no device to RPS's `getByGuid` and `getCredentials`; RPS
    registering it again makes it show in Console's GET and list with the same `id` and `createdDate`.
19. A guid soft-deleted by one tenant is refused to another, by Console's POST and by RPS's writes alike.
