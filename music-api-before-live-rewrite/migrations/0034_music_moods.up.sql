BEGIN;

CREATE TABLE moods (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (length(trim(name)) > 0),
    CHECK (length(trim(slug)) > 0)
);

CREATE UNIQUE INDEX idx_moods_name_lower
ON moods (lower(name));

CREATE INDEX idx_moods_active_sort
ON moods (is_active, sort_order, name);


CREATE TABLE music_moods (
    music_id INTEGER NOT NULL
        REFERENCES music(id)
        ON DELETE CASCADE,

    mood_id BIGINT NOT NULL
        REFERENCES moods(id)
        ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (music_id, mood_id)
);

CREATE INDEX idx_music_moods_mood
ON music_moods (mood_id, music_id);


INSERT INTO moods (
    name,
    slug,
    description,
    sort_order
)
VALUES
    ('Happy', 'happy', 'Bright and uplifting music.', 10),
    ('Sad', 'sad', 'Reflective or melancholic music.', 20),
    ('Heartbroken', 'heartbroken', 'Songs centered on heartbreak and loss.', 30),
    ('Romantic', 'romantic', 'Love, affection and intimate moments.', 40),
    ('Chill', 'chill', 'Easygoing and laid-back listening.', 50),
    ('Relaxed', 'relaxed', 'Calm music for unwinding.', 60),
    ('Excited', 'excited', 'High-energy and uplifting music.', 70),
    ('Celebration', 'celebration', 'Music for wins, milestones and celebrations.', 80),
    ('Party', 'party', 'Upbeat music for parties and nightlife.', 90),
    ('Workout', 'workout', 'High-energy music for training and exercise.', 100),
    ('Motivational', 'motivational', 'Music built around drive and confidence.', 110),
    ('Focus', 'focus', 'Music suited for study, work and concentration.', 120),
    ('Sleep', 'sleep', 'Soft and low-intensity music for rest.', 130),
    ('Energetic', 'energetic', 'Fast, powerful and energetic music.', 140),
    ('Calm', 'calm', 'Peaceful and soothing music.', 150),
    ('Reflective', 'reflective', 'Thoughtful and introspective music.', 160),
    ('Spiritual', 'spiritual', 'Worshipful, devotional or spiritually reflective music.', 170),
    ('Emotional', 'emotional', 'Emotionally expressive and moving music.', 180),
    ('Aggressive', 'aggressive', 'Hard-hitting and intense music.', 190),
    ('Dance', 'dance', 'Rhythm-forward music made for dancing.', 200),
    ('Road Trip', 'road-trip', 'Music suited for travel and long drives.', 210)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
