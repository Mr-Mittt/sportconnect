-- SESSION-GL-64: H2 stand-in for Postgres's immutable_unaccent() (migration V090); the name search calls it.
CREATE ALIAS IF NOT EXISTS immutable_unaccent FOR "com.sportconnect.integration.H2Functions.immutableUnaccent";

-- Create users table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) UNIQUE,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    username VARCHAR(50) UNIQUE,
    phone_number VARCHAR(20),
    phone_status VARCHAR(10),
    date_of_birth DATE,
    gender VARCHAR(20) CONSTRAINT chk_users_gender CHECK (gender IN ('MALE', 'FEMALE')),
    bio TEXT,
    avatar_url VARCHAR(500),
    cover_url VARCHAR(500),
    avatar_media_id UUID,
    cover_media_id UUID,
    location GEOMETRY(Point, 4326),
    city VARCHAR(100),
    country VARCHAR(100),
    country_id BIGINT,
    region_id BIGINT,
    is_email_verified BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMP WITH TIME ZONE,
    google_avatar_checked_at TIMESTAMP WITH TIME ZONE,
    height_cm INTEGER,
    weight_kg NUMERIC(5,2),
    shoe_size_mm INTEGER,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE,
    -- U23/U25: mirrors V079/V080. H2 has no partial unique index, so uq_users_phone_number here is a plain unique on phone_number:
    -- two INVALID rows with the same text are the one case it cannot mirror.
    CONSTRAINT uq_users_phone_number UNIQUE (phone_number),
    CONSTRAINT chk_users_phone_status CHECK ((phone_number IS NULL AND phone_status IS NULL) OR (phone_number IS NOT NULL AND phone_status IS NOT NULL AND phone_status IN ('INVALID', 'VALID', 'VERIFIED'))),
    CONSTRAINT chk_users_email_or_phone CHECK (email IS NOT NULL OR (phone_number IS NOT NULL AND phone_status <> 'INVALID'))
);

-- U16: user_preferences (language is now validated against the reference languages). Mirrors the V001 table.
CREATE TABLE IF NOT EXISTS user_preferences (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE,
    language VARCHAR(35) DEFAULT 'en',
    timezone VARCHAR(50) DEFAULT 'UTC',
    distance_unit VARCHAR(10) DEFAULT 'km',
    notification_email BOOLEAN DEFAULT TRUE,
    notification_push BOOLEAN DEFAULT TRUE,
    notification_sms BOOLEAN DEFAULT FALSE,
    privacy_profile VARCHAR(20) DEFAULT 'public',
    privacy_location VARCHAR(20) DEFAULT 'friends',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE
);

-- Create sports table (needed once PostServiceImpl started querying it directly — A9,
-- modules/social/post-impl/docs/BACKLOG_MVP.md)
CREATE TABLE IF NOT EXISTS sports (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    category VARCHAR(50),
    icon_url VARCHAR(500),
    min_players INTEGER,
    max_players INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    -- A9 (sport-impl): per-sport attribute definition tree. H2 JSON rather than Postgres JSONB
    -- (V059), the same substitution this file already makes for user_sport_profiles.attributes.
    attributes_schema JSON,
    -- A17 (sport-impl): per-sport SESSION attribute definition tree (V062). Same H2 JSON / Postgres
    -- JSONB substitution as attributes_schema above.
    session_attributes_schema JSON,
    -- SESSION-50 (sport-impl): per-sport RESULT schema (V089). Same H2 JSON / Postgres JSONB substitution.
    result_schema JSON,
    -- SESSION-53 rework (sport-impl): statistics and ranking switched on or off for the sport (V105).
    statistics_enabled BOOLEAN DEFAULT FALSE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE
);

-- user_sport_profiles (added by A7, for SportActiveGateIntegrationTest). Mirrors V003 minus the
-- cross-domain FK into users (A8 is removing that in the real schema anyway) and with attributes
-- as H2 JSON rather than Postgres JSONB (V025). The UNIQUE(user_id, sport_id) constraint IS
-- mirrored: it is load-bearing for the soft-delete case, since a soft-deleted row still occupies
-- the pair.
CREATE TABLE IF NOT EXISTS user_sport_profiles (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    skill_level VARCHAR(50),
    years_of_experience INTEGER,
    bio TEXT,
    attributes JSON,
    is_active BOOLEAN DEFAULT TRUE,
    -- A26 (V139): the owner's users.region_id, copied here so the per-region count stays inside the sport domain.
    region_id BIGINT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, sport_id)
);

-- group_types / group_settings (added by A7): createGroup writes a settings row against the
-- DEFAULT tier, so the success case cannot complete without both. Seed rows mirror V026.
CREATE TABLE IF NOT EXISTS group_types (
    id BIGSERIAL PRIMARY KEY,
    type_name VARCHAR(50) UNIQUE NOT NULL,
    max_members INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_settings (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT UNIQUE NOT NULL,
    group_type_id BIGINT,
    allow_member_posts BOOLEAN DEFAULT TRUE,
    require_post_approval BOOLEAN DEFAULT FALSE,
    allow_member_invites BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

MERGE INTO group_types (id, type_name, max_members) KEY(id) VALUES (1, 'DEFAULT', 50);
MERGE INTO group_types (id, type_name, max_members) KEY(id) VALUES (2, 'STANDARD', 100);
MERGE INTO group_types (id, type_name, max_members) KEY(id) VALUES (3, 'PREMIUM', 500);

-- Create group_roles / groups / group_members tables (needed once a real
-- @SpringBootTest first exercised an authenticated GroupService call for real
-- instead of mocking it — A10, modules/social/post-impl/docs/BACKLOG_MVP.md;
-- PostServiceImpl.getPostsByHashtag calls groupService.getGroupIdsForMember()
-- for any authenticated caller, which queries group_members directly)
CREATE TABLE IF NOT EXISTS group_roles (
    id INTEGER PRIMARY KEY,
    role_name VARCHAR(50) UNIQUE NOT NULL,
    description VARCHAR(500),
    level INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

MERGE INTO group_roles (id, role_name, description, level) KEY(id) VALUES
    (1, 'group_owner', 'Group creator with full control', 3),
    (2, 'group_admin', 'Group administrator with elevated permissions', 2),
    (3, 'group_member', 'Regular group member', 1);

CREATE TABLE IF NOT EXISTS groups (
    id BIGSERIAL PRIMARY KEY,
    group_name VARCHAR(100) UNIQUE NOT NULL,
    description VARCHAR(500),
    avatar_url VARCHAR(500),
    cover_url VARCHAR(500),
    avatar_media_id UUID,
    cover_media_id UUID,
    is_private BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    rules VARCHAR(2000) NOT NULL DEFAULT '',
    schedule VARCHAR(2000) NOT NULL DEFAULT '',
    sport_id BIGINT,
    country_id BIGINT NOT NULL,
    region_id BIGINT NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS group_members (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    role_id INTEGER NOT NULL,
    joined_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_group_user UNIQUE(group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES groups(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (role_id) REFERENCES group_roles(id)
);

-- A11: group_join_requests / group_invitations / group_invitation_inviters / group_pinned_posts —
-- needed for GroupErrorCodesIntegrationTest to exercise the join-request, invitation and pin paths
-- through the real GroupServiceImpl (and for getGroup, whose response mapping reads the pins).
-- Mirror the entities; the real migrations' cross-domain FKs were dropped in B17, so none here.
CREATE TABLE IF NOT EXISTS group_join_requests (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    message TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by UUID,
    reviewed_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS group_invitations (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    inviter_id UUID NOT NULL,
    invitee_id UUID NOT NULL,
    status VARCHAR(25) NOT NULL DEFAULT 'pending_owner',
    reviewed_by UUID,
    reviewed_at TIMESTAMP WITH TIME ZONE,
    reject_reason VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS group_invitation_inviters (
    id BIGSERIAL PRIMARY KEY,
    invitation_id BIGINT NOT NULL,
    inviter_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_invitation_inviter UNIQUE(invitation_id, inviter_id)
);

CREATE TABLE IF NOT EXISTS group_pinned_posts (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    pinned_by UUID NOT NULL,
    pinned_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_group_pinned_post UNIQUE(group_id, post_id)
);

-- Two rows per friendship pair, mirrors V019 — needed for a real @SpringBootTest to exercise
-- PostGate's friends-visibility branch (A14, modules/social/post-impl/docs/MVP/A14_POST_RESOURCE_GATE.md),
-- which calls UserFriendService.areFriends() for real.
CREATE TABLE IF NOT EXISTS friendships (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    friend_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_friendship_pair UNIQUE(user_id, friend_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (friend_id) REFERENCES users(id)
);

-- U16: friend_requests — GET /api/users/search resolves the caller's friendship state through it. Mirrors the entity.
CREATE TABLE IF NOT EXISTS friend_requests (
    id UUID PRIMARY KEY,
    sender_id UUID NOT NULL,
    receiver_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE
);

-- Create posts table
CREATE TABLE IF NOT EXISTS posts (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    group_id BIGINT,
    content TEXT NOT NULL,
    location GEOMETRY(Point, 4326),
    location_name VARCHAR(255),
    sport_id BIGINT,
    target_country_id BIGINT,
    target_region_id BIGINT,
    visibility VARCHAR(20) DEFAULT 'public',
    is_active BOOLEAN DEFAULT TRUE,
    post_type VARCHAR(20) NOT NULL DEFAULT 'USER_FEED',
    system_code VARCHAR(40),
    system_params JSON,
    source_session_id BIGINT,
    last_interaction_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
    broadcast_end_time TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE,
    FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_posts_source_session_id ON posts (source_session_id);

-- Create comments table
CREATE TABLE IF NOT EXISTS comments (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    parent_comment_id BIGINT,
    content TEXT NOT NULL,
    comment_type VARCHAR(32) DEFAULT 'USER',
    system_code VARCHAR(40),
    system_params JSON,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE,
    FOREIGN KEY (post_id) REFERENCES posts(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (parent_comment_id) REFERENCES comments(id)
);

-- Create hashtags table
CREATE TABLE IF NOT EXISTS hashtags (
    id BIGSERIAL PRIMARY KEY,
    tag VARCHAR(100) UNIQUE NOT NULL,
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

-- Create post_hashtags table
CREATE TABLE IF NOT EXISTS post_hashtags (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL,
    hashtag_id BIGINT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id),
    FOREIGN KEY (hashtag_id) REFERENCES hashtags(id)
);

-- Create post_media table
CREATE TABLE IF NOT EXISTS post_media (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL,
    media_type VARCHAR(20) NOT NULL,
    media_url VARCHAR(500),
    media_id UUID,
    thumbnail_url VARCHAR(500),
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id)
);

-- Create post_likes table
CREATE TABLE IF NOT EXISTS post_likes (
    id BIGSERIAL PRIMARY KEY,
    post_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE (post_id, user_id)
);

-- Create comment_likes table (needed once a real @SpringBootTest first exercised
-- likeComment/unlikeComment for real — A14, modules/social/post-impl/docs/MVP/A14_POST_RESOURCE_GATE.md)
CREATE TABLE IF NOT EXISTS comment_likes (
    id BIGSERIAL PRIMARY KEY,
    comment_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    FOREIGN KEY (comment_id) REFERENCES comments(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE (comment_id, user_id)
);

-- locations (LOC-1, V030) — the sport-scoped venue directory Session.location_id points at.
-- Added when SESSION-23's IT first drove PUT /api/sessions end to end: that endpoint returns a
-- SessionResponse, whose mapper batch-resolves location_id via LocationService.getLocationsByIds
-- (a real locations query) — the earlier session ITs only hit void/comment endpoints and never
-- needed this table. GEOMETRY(Point, 4326) rather than Postgres GEOGRAPHY, same substitution the
-- users/posts tables above make; no GIST index (H2).
CREATE TABLE IF NOT EXISTS locations (
    id BIGSERIAL PRIMARY KEY,
    sport_id BIGINT NOT NULL,
    name VARCHAR(200) NOT NULL,
    address VARCHAR(500),
    location GEOMETRY(Point, 4326),
    source_maps_url VARCHAR(1000),
    claimed_by_vendor_id BIGINT,
    -- LOC-4: nullable, best-effort IANA zone id derived from lat/lng at creation (V068)
    timezone VARCHAR(64),
    -- LOC-5: nullable reference ids derived from lat/lng (V102); no FK, cross-domain
    country_id BIGINT,
    region_id BIGINT,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- LOC-6: user_favorite_locations (V038), first needed when LocationErrorCodesIntegrationTest drove
-- favorite/unfavorite end to end. Cross-domain user_id carries no FK here (V045 dropped it in
-- production); location_id is in-domain and keeps its FK.
CREATE TABLE IF NOT EXISTS user_favorite_locations (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, location_id)
);

-- Create sessions / session_participants tables (needed once a real @SpringBootTest first
-- exercised PostGate's SESSION_POST case for real — SESSION-10/A17,
-- documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md §7's supersession note). Cross-domain columns
-- (created_by, cancelled_by, location_id, sport_id, group_id, post_id) carry no FK, mirroring
-- SESSION-11/A15's production drop of those constraints — session_id on session_participants is
-- in-domain and keeps its FK.
CREATE TABLE IF NOT EXISTS sessions (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT,
    -- SESSION-37 (V071): standalone (group_id IS NULL) vs group-linked, as a real stored column.
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    post_id BIGINT NOT NULL UNIQUE,
    session_type VARCHAR(30) NOT NULL,
    created_by UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT,
    -- SESSION-24 (V065): nullable in production — a session missing either this or fee_type
    -- starts PREPARING instead of SCHEDULED. This mirror was still NOT NULL until SESSION-27
    -- needed to insert a PREPARING session (no location/fee) in a real IT for the first time.
    location_id BIGINT,
    location_note VARCHAR(500),
    -- SESSION-33 (V069): TIMESTAMPTZ, not TIMESTAMP — a real UTC instant, not an implicitly
    -- server-zoned wall-clock value.
    scheduled_start TIMESTAMP WITH TIME ZONE NOT NULL,
    scheduled_end_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED',
    capacity INTEGER NOT NULL DEFAULT 9999,
    fee_type VARCHAR(10),
    fee_amount_vnd BIGINT,
    initial_slot INTEGER NOT NULL DEFAULT 0,
    auto_approve BOOLEAN NOT NULL DEFAULT FALSE,
    -- SESSION-46 (V085-V087): per-gender slots, game mood, fee note.
    male_slots INTEGER,
    female_slots INTEGER,
    game_mood INTEGER NOT NULL DEFAULT 5,
    fee_note VARCHAR(300),
    cancel_reason VARCHAR(500),
    cancelled_by UUID,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    -- SESSION-23 (V064): per-session structured attributes. H2 JSON rather than Postgres JSONB,
    -- the same substitution this file already makes for user_sport_profiles.attributes.
    attributes JSON,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE,
    -- SESSION-GROUP-1 (V094): who a group session was made for; the unique (group_id, scheduled_start) key is gone.
    group_audience VARCHAR(20),
    -- Review (V098): the chosen members of a SPECIFIC audience, comma-separated UUIDs (session_audience_members is gone).
    group_audience_user_ids TEXT,
    -- SESSION-GROUP-5 (V096): the recurrence and local date a regular session was generated for (NULLs never collide).
    recurrence_id BIGINT,
    occurrence_date DATE,
    CONSTRAINT unique_session_recurrence_occurrence UNIQUE (recurrence_id, occurrence_date)
);

-- SESSION-GROUP-4 (V095): a group's regular-session settings and recurrence configurations. H2 JSON stands in for JSONB.
CREATE TABLE IF NOT EXISTS group_session_settings (
    group_id BIGINT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mode VARCHAR(10) NOT NULL DEFAULT 'WEEKLY',
    statistics_enabled BOOLEAN NOT NULL DEFAULT FALSE,   -- SESSION-78 (V106)
    stats_config JSON,                                   -- SESSION-83 (V109)
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- SESSION-81 (V107): a permanent number for every member of a group, and the last number handed out.
CREATE TABLE IF NOT EXISTS group_member_numbers (
    group_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    member_no INTEGER NOT NULL,
    PRIMARY KEY (group_id, user_id),
    CONSTRAINT unique_group_member_no UNIQUE (group_id, member_no)
);

CREATE TABLE IF NOT EXISTS group_member_number_counters (
    group_id BIGINT PRIMARY KEY,
    last_no INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS group_session_recurrences (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    mode VARCHAR(10) NOT NULL,
    day_key INTEGER NOT NULL,
    start_time TIME NOT NULL,
    duration_minutes INTEGER,
    location_id BIGINT,
    location_note VARCHAR(500),
    audience VARCHAR(20) NOT NULL DEFAULT 'ALL_MEMBERS',
    -- Review (V099): the chosen members of a SPECIFIC audience, comma-separated UUIDs (group_session_recurrence_members is gone).
    audience_user_ids TEXT,
    fee_type VARCHAR(10),
    fee_amount_vnd BIGINT,
    fee_note VARCHAR(300),
    game_mood INTEGER NOT NULL DEFAULT 5,
    attributes JSON,
    is_draft BOOLEAN NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE
);

-- SESSION-GROUP-5 (V096): the slots still to be generated, drained in target_start order.
CREATE TABLE IF NOT EXISTS group_session_generation_queue (
    id BIGSERIAL PRIMARY KEY,
    recurrence_id BIGINT NOT NULL,
    occurrence_date DATE NOT NULL,
    target_start TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_error VARCHAR(500),
    -- SESSION-GROUP-5 review (V100): why a slot was skipped (IGNORED), and when it was last tried.
    ignored_reason VARCHAR(30),
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE,
    FOREIGN KEY (recurrence_id) REFERENCES group_session_recurrences(id) ON DELETE CASCADE,
    CONSTRAINT unique_group_session_queue_item UNIQUE (recurrence_id, occurrence_date)
);

CREATE TABLE IF NOT EXISTS session_participants (
    id BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'JOINED',
    reject_reason VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE,
    FOREIGN KEY (session_id) REFERENCES sessions(id),
    CONSTRAINT unique_session_user UNIQUE (session_id, user_id)
);

-- SESSION-50 (session-impl, V089): result records. JSON for JSONB; no FKs (domain-scoped).
CREATE TABLE IF NOT EXISTS session_records (
    id BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL,
    data JSON NOT NULL,
    client_request_id UUID NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by UUID NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- SESSION-72 (V103): the proposal as a ranking game, and the revision confirmations are tied to
    ranking_requested_by UUID,
    ranking_requested_at TIMESTAMP WITH TIME ZONE,
    revision INTEGER NOT NULL DEFAULT 1,
    -- SESSION-88 (V114): the stored ranked-game status, and whether the game was logged as a ranked game
    is_ranked BOOLEAN NOT NULL DEFAULT FALSE,
    ranking_status VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
    CONSTRAINT uq_session_records_request UNIQUE (session_id, client_request_id)
);

-- SESSION-72 (V103): one confirmation per player per record; deleting a record deletes its confirmations
CREATE TABLE IF NOT EXISTS session_record_verifications (
    record_id BIGINT NOT NULL REFERENCES session_records (id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    revision INTEGER NOT NULL,
    verified_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (record_id, user_id)
);

-- SESSION-53 (V104): the statistics engine. JSON for JSONB; no FKs (domain-scoped); no partial or DESC NULLS LAST indexes (H2).
CREATE TABLE IF NOT EXISTS session_stats_jobs (
    session_id BIGINT PRIMARY KEY,
    status VARCHAR(10) NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMP WITH TIME ZONE,
    claimed_at TIMESTAMP WITH TIME ZONE,
    last_error VARCHAR(500),
    counted INTEGER NOT NULL DEFAULT 0,
    ignored INTEGER NOT NULL DEFAULT 0,
    result JSON,
    finished_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_sport_stats (
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    personal JSON NOT NULL,
    groupings JSON NOT NULL,
    scopes JSON NOT NULL,
    history JSON NOT NULL,
    version INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, sport_id)
);

CREATE TABLE IF NOT EXISTS group_member_stats (
    group_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    stats JSON NOT NULL,
    history JSON NOT NULL,
    h2h JSON NOT NULL DEFAULT '{}',
    current_stats JSON,
    reset_token BIGINT,
    version INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (group_id, user_id, sport_id)
);

-- SESSION-105 (V134)
CREATE TABLE IF NOT EXISTS group_stats_reset (
    group_id BIGINT PRIMARY KEY,
    applied_at TIMESTAMP WITH TIME ZONE,
    target_at TIMESTAMP WITH TIME ZONE,
    clearing BOOLEAN NOT NULL DEFAULT FALSE,
    rebuild BOOLEAN NOT NULL DEFAULT FALSE,
    state VARCHAR(10) NOT NULL DEFAULT 'READY',
    token BIGINT NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMP WITH TIME ZONE,
    cursor_user UUID,
    last_error VARCHAR(500),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- SESSION-54 (V108): one row per board (a tree keyed by the sport's sort values), the engine's change rows, the server-only
-- sort rules, and the board runs (V104 + V108 columns).
CREATE TABLE IF NOT EXISTS leaderboard_entry (
    sport_id BIGINT NOT NULL,
    scope_type VARCHAR(10) NOT NULL,
    scope_id BIGINT NOT NULL,
    kind VARCHAR(10) NOT NULL,
    tree JSON NOT NULL,
    entries INTEGER NOT NULL DEFAULT 0,
    rules_version INTEGER NOT NULL DEFAULT 0,
    computed_at TIMESTAMP WITH TIME ZONE NOT NULL,
    PRIMARY KEY (sport_id, scope_type, scope_id, kind)
);

CREATE TABLE IF NOT EXISTS stat_board_changes (
    id BIGSERIAL PRIMARY KEY,
    sport_id BIGINT NOT NULL,
    scope_type VARCHAR(10) NOT NULL,
    scope_id BIGINT NOT NULL,
    user_id UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sport_ranking_rules (
    sport_id BIGINT NOT NULL,
    scope_type VARCHAR(10) NOT NULL,
    scope_id BIGINT NOT NULL,
    kind VARCHAR(10) NOT NULL,
    sort JSON NOT NULL,
    conditions JSON NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_by UUID,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (sport_id, scope_type, scope_id, kind)
);

CREATE TABLE IF NOT EXISTS stat_board_runs (
    sport_id BIGINT NOT NULL,
    scope_type VARCHAR(10) NOT NULL,
    scope_id BIGINT NOT NULL,
    dirty BOOLEAN NOT NULL DEFAULT FALSE,
    dirty_at TIMESTAMP WITH TIME ZONE,
    status VARCHAR(10) NOT NULL DEFAULT 'IDLE',
    claimed_at TIMESTAMP WITH TIME ZONE,
    computed_at TIMESTAMP WITH TIME ZONE,
    country_id BIGINT,
    rules_version INTEGER NOT NULL DEFAULT 0,
    full_rebuild BOOLEAN NOT NULL DEFAULT FALSE,
    last_error VARCHAR(500),
    next_attempt_at TIMESTAMP WITH TIME ZONE,
    PRIMARY KEY (sport_id, scope_type, scope_id)
);

CREATE TABLE IF NOT EXISTS notifications (
    id BIGSERIAL PRIMARY KEY,
    recipient_user_id UUID NOT NULL,
    type VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id VARCHAR(100) NOT NULL,
    actor_ids VARCHAR(500),
    actor_count INTEGER NOT NULL DEFAULT 0,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    message VARCHAR(500),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS web_push_subscriptions (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    endpoint VARCHAR(1000) NOT NULL,
    p256dh VARCHAR(255) NOT NULL,
    auth VARCHAR(255) NOT NULL,
    locale VARCHAR(10),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_web_push_subscriptions_endpoint UNIQUE (endpoint)
);

CREATE TABLE IF NOT EXISTS session_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS user_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS post_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS group_outbox_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL,
    payload TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    attempt_count INTEGER NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS processed_messages (
    message_id VARCHAR(255) PRIMARY KEY,
    processed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- REF-1 (reference-impl): the three reference tables (V072). Deliberately NO seed rows here — the seed
-- lives in V073__seed_reference_data.sql and ReferenceApiIntegrationTest runs that real file, so the
-- mirror cannot drift from what the migration inserts.
CREATE TABLE IF NOT EXISTS languages (
    id BIGSERIAL PRIMARY KEY,
    code VARCHAR(35) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    native_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS countries (
    id BIGSERIAL PRIMARY KEY,
    iso2 VARCHAR(2) NOT NULL UNIQUE,
    iso3 VARCHAR(3) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    -- V074: default language per country. V074 itself is run by ReferenceApiIntegrationTest
    -- (ADD COLUMN IF NOT EXISTS), so the column being here already is safe.
    default_language_code VARCHAR(35) REFERENCES languages (code),
    timezone VARCHAR(64)
);

CREATE TABLE IF NOT EXISTS regions (
    id BIGSERIAL PRIMARY KEY,
    country_id BIGINT NOT NULL REFERENCES countries (id),
    iso_code VARCHAR(10) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    native_name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    timezone VARCHAR(64)
);

-- SESSION-55 (V111): group seasons and the sessions linked to a MANUAL season. (The partial index and the posts check constraint of V111 are PostgreSQL-only; H2 has neither.)
CREATE TABLE IF NOT EXISTS group_seasons (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    sport_id BIGINT NOT NULL,
    name VARCHAR(100) NOT NULL,
    start_at TIMESTAMP WITH TIME ZONE NOT NULL,
    end_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status VARCHAR(12) NOT NULL,
    collection_mode VARCHAR(8) NOT NULL,
    inherit_ranks BOOLEAN NOT NULL DEFAULT FALSE,
    stats_config JSON NOT NULL,
    ranking_rule JSON NOT NULL,
    post_id BIGINT NOT NULL UNIQUE,
    created_by UUID NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_by UUID,
    cancelled_at TIMESTAMP WITH TIME ZONE,
    finalised_at TIMESTAMP WITH TIME ZONE,
    last_error VARCHAR(500)
);

CREATE TABLE IF NOT EXISTS group_season_sessions (
    season_id BIGINT NOT NULL REFERENCES group_seasons (id) ON DELETE CASCADE,
    session_id BIGINT NOT NULL,
    linked_by UUID NOT NULL,
    linked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (season_id, session_id)
);

-- SESSION-91 (V115): LINKED (a MANUAL link) or UNLINKED (a session an AUTO season does not count).
ALTER TABLE group_season_sessions ADD COLUMN IF NOT EXISTS state VARCHAR(10) NOT NULL DEFAULT 'LINKED';

-- SESSION-55 slice 2 (V112): what a season counts.
ALTER TABLE group_seasons ADD COLUMN IF NOT EXISTS counted_sessions JSON NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS season_member_stats (
    season_id BIGINT NOT NULL REFERENCES group_seasons (id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    stats JSON NOT NULL,
    history JSON NOT NULL,
    h2h JSON NOT NULL DEFAULT '{}',
    version INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (season_id, user_id)
);

-- SESSION-55 slice 3 (V113): the ranks a season board starts from.
ALTER TABLE group_seasons ADD COLUMN IF NOT EXISTS init_ranks JSON;

-- B29 (V128): the group fund's two tables. Mirrors the migration's columns and the constraints a test can trip (the unique group,
-- the status and kind lists, the amount range, the direct-expense rule); the partial history index is PostgreSQL-only and left out.
CREATE TABLE IF NOT EXISTS group_funds (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    enabled BOOLEAN NOT NULL,
    treasurer_id UUID NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    opening_balance BIGINT NOT NULL DEFAULT 0,
    balance BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    payment_qr_media_id UUID,
    payment_bank_name VARCHAR(100),
    payment_account_number VARCHAR(50),
    payment_account_holder VARCHAR(100),
    payment_note VARCHAR(500),
    payment_updated_by UUID,
    payment_updated_at TIMESTAMP WITH TIME ZONE,
    CONSTRAINT uq_group_funds_group UNIQUE (group_id),
    CONSTRAINT chk_group_funds_currency CHECK (currency = 'VND'),
    CONSTRAINT chk_group_funds_opening CHECK (opening_balance BETWEEN 0 AND 1000000000000)
);

CREATE TABLE IF NOT EXISTS group_fund_tasks (
    id BIGSERIAL PRIMARY KEY,
    group_id BIGINT NOT NULL,
    kind VARCHAR(12) NOT NULL,
    author_id UUID NOT NULL,
    assignee_id UUID,
    amount BIGINT NOT NULL,
    message VARCHAR(500),
    deadline TIMESTAMP WITH TIME ZONE,
    status VARCHAR(10) NOT NULL,
    author_action VARCHAR(10),
    author_comment VARCHAR(500),
    assignee_action VARCHAR(10),
    assignee_comment VARCHAR(500),
    is_direct BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_group_fund_tasks_kind CHECK (kind IN ('IN', 'OUT', 'CONTRIBUTION')),
    CONSTRAINT chk_group_fund_tasks_status CHECK (status IN ('OPEN', 'DONE', 'DECLINED', 'VERIFIED', 'CANCELLED')),
    CONSTRAINT chk_group_fund_tasks_amount CHECK (amount BETWEEN 1 AND 1000000000000),
    CONSTRAINT chk_group_fund_tasks_direct CHECK (NOT is_direct OR (status = 'VERIFIED' AND message IS NOT NULL AND message <> ''))
);

-- MEDIA-1: mirror of V131__create_media.sql
CREATE TABLE IF NOT EXISTS media (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    bucket VARCHAR(7) NOT NULL,
    status VARCHAR(10) NOT NULL,
    content_type VARCHAR(20) NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INTEGER,
    height INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0,
    failure_reason VARCHAR(20),
    cleanup_bucket VARCHAR(7),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL,
    confirmed_at TIMESTAMP WITH TIME ZONE,
    status_changed_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_status_changed ON media (status, status_changed_at);
CREATE INDEX IF NOT EXISTS idx_media_owner_status ON media (owner_user_id, status, created_at);

-- FEEDBACK-1: mirror of V135__create_feedback.sql
CREATE TABLE IF NOT EXISTS feedback (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    message VARCHAR(2000) NOT NULL,
    page_path VARCHAR(200) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_user_created ON feedback (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_created_id ON feedback (created_at DESC, id);

-- SESSION-110: a player's reminders for a future session (mirror of V138).
CREATE TABLE IF NOT EXISTS session_reminders (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    sport_id BIGINT NOT NULL,
    area_type VARCHAR(20) NOT NULL,
    location_id BIGINT,
    time_mode VARCHAR(10) NOT NULL,
    zone_id VARCHAR(64) NOT NULL,
    from_at TIMESTAMP WITH TIME ZONE NOT NULL,
    to_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_session_reminders_match ON session_reminders (sport_id, to_at);
CREATE INDEX IF NOT EXISTS idx_session_reminders_user ON session_reminders (user_id, to_at);
CREATE INDEX IF NOT EXISTS idx_session_reminders_prune ON session_reminders (zone_id, to_at);
