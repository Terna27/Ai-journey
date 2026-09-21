BEGIN;

CREATE TABLE auth_identities (
    id BIGSERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL
        REFERENCES users(id)
        ON DELETE CASCADE,

    provider TEXT NOT NULL,
    provider_subject TEXT NOT NULL,
    provider_email TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT auth_identities_provider_check
        CHECK (provider IN ('GOOGLE')),

    CONSTRAINT auth_identities_provider_subject_unique
        UNIQUE (provider, provider_subject),

    CONSTRAINT auth_identities_user_provider_unique
        UNIQUE (user_id, provider)
);

CREATE INDEX idx_auth_identities_user_id
    ON auth_identities(user_id);

COMMIT;
