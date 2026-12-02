import { type Kysely, sql } from "kysely";

export async function up<T>(db: Kysely<T>): Promise<void> {
  await sql`
    CREATE TABLE auth_user (
      id              text PRIMARY KEY,
      name            text NOT NULL,
      email           text NOT NULL UNIQUE,
      email_verified  boolean NOT NULL DEFAULT false,
      image           text,
      role            text NOT NULL DEFAULT 'user',
      banned          boolean NOT NULL DEFAULT false,
      ban_reason      text,
      ban_expires     timestamptz,
      person_id       bigint UNIQUE REFERENCES person (id),
      locale          text NOT NULL CHECK (locale IN ('ru', 'en')),
      created_at      timestamptz NOT NULL DEFAULT now(),
      updated_at      timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db);

  await sql`
    CREATE TABLE auth_session (
      id               text PRIMARY KEY,
      user_id          text NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
      token            text NOT NULL UNIQUE,
      expires_at       timestamptz NOT NULL,
      ip_address       text,
      user_agent       text,
      impersonated_by  text,
      created_at       timestamptz NOT NULL DEFAULT now(),
      updated_at       timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db);

  await sql`
    CREATE INDEX auth_session_user_idx ON auth_session (user_id)
  `.execute(db);

  await sql`
    CREATE TABLE auth_account (
      id                        text PRIMARY KEY,
      user_id                   text NOT NULL REFERENCES auth_user (id) ON DELETE CASCADE,
      provider_id               text NOT NULL,
      account_id                text NOT NULL,
      scope                     text,
      access_token              text,
      refresh_token             text,
      id_token                  text,
      access_token_expires_at   timestamptz,
      refresh_token_expires_at  timestamptz,
      password                  text,
      created_at                timestamptz NOT NULL DEFAULT now(),
      updated_at                timestamptz NOT NULL DEFAULT now(),
      UNIQUE (provider_id, account_id),
      CHECK (num_nonnulls(access_token, refresh_token, id_token, password) = 0)
    )
  `.execute(db);

  await sql`
    CREATE INDEX auth_account_user_idx ON auth_account (user_id)
  `.execute(db);

  await sql`
    CREATE TABLE auth_verification (
      id          text PRIMARY KEY,
      identifier  text NOT NULL,
      value       text NOT NULL,
      expires_at  timestamptz NOT NULL,
      created_at  timestamptz NOT NULL DEFAULT now(),
      updated_at  timestamptz NOT NULL DEFAULT now()
    )
  `.execute(db);

  await sql`
    CREATE INDEX auth_verification_identifier_idx ON auth_verification (identifier)
  `.execute(db);
}

export async function down<T>(db: Kysely<T>): Promise<void> {
  await sql`DROP TABLE IF EXISTS auth_verification`.execute(db);
  await sql`DROP TABLE IF EXISTS auth_account`.execute(db);
  await sql`DROP TABLE IF EXISTS auth_session`.execute(db);
  await sql`DROP TABLE IF EXISTS auth_user`.execute(db);
}
