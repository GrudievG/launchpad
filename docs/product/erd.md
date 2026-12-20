# Launchpad — ERD (M1)

Mermaid source of the M1 data model. Renders on GitHub and in most Markdown viewers. Details, constraints and indexes: data-model.md.

```mermaid
erDiagram
  %% ---------- Auth (Better Auth) ----------
  USER ||--o{ SESSION : has
  USER ||--o{ ACCOUNT : "logs in via"
  ORGANIZATION ||--o{ MEMBER : has
  USER ||--o{ MEMBER : "is staff via"
  ORGANIZATION ||--o{ INVITATION : sends
  USER |o--o{ INVITATION : invites

  %% ---------- Customers ----------
  ORGANIZATION ||--o{ END_USER_PROFILE : has
  USER ||--o{ END_USER_PROFILE : "is customer via"
  ORGANIZATION ||--o{ COMPANY : has
  COMPANY |o--o{ END_USER_PROFILE : groups
  COMPANY ||--o{ COMPANY_DOMAIN : owns

  %% ---------- Board ----------
  ORGANIZATION ||--o{ BOARD : has
  BOARD ||--o{ POST : contains
  USER |o--o{ POST : authors
  POST |o--o{ POST : "merged into"
  POST ||--o{ VOTE : receives
  USER |o--o{ VOTE : casts
  POST ||--o{ COMMENT : has
  USER |o--o{ COMMENT : writes
  POST ||--o{ POST_SUBSCRIPTION : notifies
  USER ||--o{ POST_SUBSCRIPTION : follows
  ORGANIZATION ||--o{ TAG : defines
  TAG ||--o{ POST_TAG : labels
  POST ||--o{ POST_TAG : "tagged with"
  POST ||--o{ POST_STATUS_CHANGE : "history of"
  USER |o--o{ POST_STATUS_CHANGE : changes

  %% ---------- Changelog ----------
  ORGANIZATION ||--o{ CHANGELOG_ENTRY : publishes
  USER |o--o{ CHANGELOG_ENTRY : writes
  CHANGELOG_ENTRY ||--o{ CHANGELOG_ENTRY_POST : links
  POST ||--o{ CHANGELOG_ENTRY_POST : "shipped in"

  %% ---------- Logs ----------
  ORGANIZATION ||--o{ MODERATION_CHECK : logs
  USER |o--o{ MODERATION_CHECK : "moderates (human)"
  ORGANIZATION ||--o{ EMAIL_DELIVERY : logs
  USER |o--o{ EMAIL_DELIVERY : receives

  USER {
    uuid id PK
    text name
    text email UK
    bool email_verified
    text image
    timestamptz created_at
  }
  SESSION {
    uuid id PK
    uuid user_id FK
    text token UK
    uuid active_organization_id
    timestamptz expires_at
  }
  ACCOUNT {
    uuid id PK
    uuid user_id FK
    text provider_id "github | google"
    text account_id
  }
  VERIFICATION {
    uuid id PK
    text identifier "magic-link tokens"
    text value
    timestamptz expires_at
  }
  ORGANIZATION {
    uuid id PK
    text name
    text slug UK "immutable in M1"
    enum moderation_mode "off | auto | approve_all"
    text word_blocklist "text array"
    bool is_demo
    timestamptz created_at
  }
  MEMBER {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    text role "owner | admin | member"
  }
  INVITATION {
    uuid id PK
    uuid organization_id FK
    text email
    text role
    text status
    uuid inviter_id FK
    timestamptz expires_at
  }
  END_USER_PROFILE {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    uuid company_id FK "nullable"
    enum company_link_source "domain | manual"
    timestamptz banned_at
    bool email_notifications
    enum name_moderation_state "published | pending | hidden"
  }
  COMPANY {
    uuid id PK
    uuid organization_id FK
    text name
    text plan
    int mrr_cents
    enum source "manual | identify | import"
    text external_id
  }
  COMPANY_DOMAIN {
    uuid id PK
    uuid organization_id FK
    uuid company_id FK
    text domain "unique per org"
  }
  BOARD {
    uuid id PK
    uuid organization_id FK
    text name
    text slug
    bool is_default
  }
  POST {
    uuid id PK
    text public_id UK
    uuid organization_id FK
    uuid board_id FK
    uuid author_id FK "nullable: deleted user"
    text title
    text body
    enum status "open..shipped, closed, merged"
    enum moderation_state "published | pending | hidden"
    uuid merged_into_id FK "nullable"
    int vote_count "denormalized"
    int comment_count "denormalized"
    text idempotency_key
    enum last_notified_status
    timestamptz status_changed_at
    timestamptz created_at
  }
  VOTE {
    uuid id PK
    uuid organization_id FK
    uuid post_id FK
    uuid user_id FK "nullable: anonymized"
    timestamptz created_at
  }
  COMMENT {
    uuid id PK
    uuid organization_id FK
    uuid post_id FK
    uuid author_id FK "nullable"
    text body
    bool is_official
    enum moderation_state
    timestamptz deleted_at
    text idempotency_key "unique with author_id"
  }
  POST_SUBSCRIPTION {
    uuid post_id PK, FK
    uuid user_id PK, FK
    uuid organization_id FK
    timestamptz created_at
  }
  TAG {
    uuid id PK
    uuid organization_id FK
    text name
    text color
  }
  POST_TAG {
    uuid post_id PK, FK
    uuid tag_id PK, FK
    uuid organization_id FK
  }
  POST_STATUS_CHANGE {
    uuid id PK
    uuid organization_id FK
    uuid post_id FK
    enum from_status
    enum to_status
    text note
    uuid changed_by FK "nullable"
    timestamptz created_at
  }
  CHANGELOG_ENTRY {
    uuid id PK
    text public_id UK
    uuid organization_id FK
    uuid author_id FK "nullable"
    text title
    text body
    enum status "draft | published"
    timestamptz published_at
  }
  CHANGELOG_ENTRY_POST {
    uuid entry_id PK, FK
    uuid post_id PK, FK
    uuid organization_id FK
  }
  MODERATION_CHECK {
    uuid id PK
    uuid organization_id FK
    enum target_type "post | comment | profile"
    uuid target_id "polymorphic, no FK"
    text provider "rules | openai | human"
    uuid actor_id FK "nullable: moderator"
    bool flagged
    jsonb categories
    jsonb scores
    enum decision "publish | hold | error | hide"
    text content_version "version judged"
    timestamptz created_at
  }
  EMAIL_DELIVERY {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK "nullable"
    text event_key "unique with user_id"
    text template
    text status "queued | sent | failed"
    timestamptz created_at
  }
```

## Reading the diagram
- `||--o{` one-to-many (required parent) · `|o--o{` one-to-many with an optional parent (nullable FK, e.g. author of a deleted account).
- Every tenant table carries `organization_id`; child tables use composite FKs `(id, organization_id)` (not drawn — Mermaid shows single relations only).
- `VERIFICATION` has no FK by design (Better Auth keys it by identifier).
- M2+ tables (embeddings, ai_usage, import jobs, GitHub installations) are not in this diagram.
