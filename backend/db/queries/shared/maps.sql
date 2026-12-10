-- maps: queries shared by BOTH dialects.
--
-- ============================================================================
-- ASCII-ONLY FILE. See the header of queries/shared/users.sql for why
-- non-ASCII characters break sqlc's placeholder rewrite.
-- ============================================================================
--
-- Every query carries an owner_id predicate: data isolation is enforced at
-- the type level, not by the caller remembering to add it. A cross-user
-- access returns "not found" rather than "forbidden" (docs/01).
--
-- Time is always a parameter, never now(). `version` is the optimistic lock:
-- UpdateMapWithVersion writes only if the client-held version still matches.

-- name: CreateMap :one
INSERT INTO maps (
  uid, owner_id, title, document, version, thumbnail_url,
  node_count, size_bytes, created_at, updated_at
) VALUES (
  sqlc.arg(uid), sqlc.arg(owner_id), sqlc.arg(title), sqlc.arg(document), 1, sqlc.arg(thumbnail_url),
  sqlc.arg(node_count), sqlc.arg(size_bytes), sqlc.arg(created_at), sqlc.arg(updated_at)
)
RETURNING *;

-- name: GetMapByUID :one
SELECT * FROM maps
WHERE uid = sqlc.arg(uid)
  AND owner_id = sqlc.arg(owner_id)
  AND deleted_at IS NULL;

-- Sorting gets one query per order rather than a single parameterised ORDER BY.
--
-- sqlc's SQLite engine does not rewrite named arguments that appear inside an
-- ORDER BY expression: `CASE WHEN sqlc.arg(sort) = 'title' THEN ...` comes out
-- in the generated Go with the literal text `sqlc.arg(sort)` still in the SQL,
-- which then fails at prepare time. Parameterised ordering also defeats every
-- index, so three plain queries are both the working option and the faster one.
--
-- `id DESC` is not decoration. updated_at only has millisecond resolution, so a
-- bulk import (dozens of maps written in the same millisecond) produces ties and
-- LIMIT/OFFSET pagination then silently repeats or skips rows between pages.
-- A unique tiebreaker makes the order total.
--
-- name: ListMapsByOwner :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL
ORDER BY updated_at DESC, id DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(row_offset);

-- name: ListMapsByOwnerName :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL
ORDER BY title ASC, id DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(row_offset);

-- name: ListMapsByOwnerCreated :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(row_offset);

-- name: CountMapsByOwner :one
SELECT COUNT(*) FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL;

-- Optimistic-lock update: writes only when the version still matches.
-- Content saves advance the version and timestamp; view saves retain both.
-- On mismatch the :one query returns sql.ErrNoRows; the repository layer
-- then decides between "map not found" and "version conflict".
--
-- thumbnail_url is deliberately NOT in the SET list. The editor's autosave has
-- no thumbnail to send, so including the column meant every save silently wiped
-- whatever the thumbnail pipeline had written moments earlier. Thumbnails get
-- their own statement (UpdateMapThumbnail) and their own endpoint.
-- name: UpdateMapWithVersion :one
UPDATE maps
SET title = CASE WHEN CAST(sqlc.arg(view_only) AS BOOLEAN) THEN title ELSE sqlc.arg(title) END,
    document = sqlc.arg(document),
    node_count = sqlc.arg(node_count),
    size_bytes = sqlc.arg(size_bytes),
    version = CASE WHEN CAST(sqlc.arg(view_only) AS BOOLEAN) THEN version ELSE version + 1 END,
    updated_at = CASE WHEN CAST(sqlc.arg(view_only) AS BOOLEAN) THEN updated_at ELSE sqlc.arg(updated_at) END
WHERE uid = sqlc.arg(uid)
  AND owner_id = sqlc.arg(owner_id)
  AND version = sqlc.arg(expected_version)
  AND deleted_at IS NULL
RETURNING *;

-- name: UpdateMapMeta :one
UPDATE maps
SET title = sqlc.arg(title),
    updated_at = sqlc.arg(updated_at)
WHERE uid = sqlc.arg(uid) AND owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL
RETURNING *;

-- Thumbnail writes deliberately leave updated_at alone: a thumbnail is a
-- rendering of the content, not a change to it. Bumping updated_at here made
-- "open a map and close it" look like an edit in the list and in sync cursors.
-- name: UpdateMapThumbnail :execrows
UPDATE maps
SET thumbnail_url = sqlc.arg(thumbnail_url)
WHERE uid = sqlc.arg(uid) AND owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL;

-- name: SoftDeleteMap :execrows
UPDATE maps
SET deleted_at = sqlc.arg(deleted_at), updated_at = sqlc.arg(updated_at)
WHERE uid = sqlc.arg(uid) AND owner_id = sqlc.arg(owner_id) AND deleted_at IS NULL;

-- name: RestoreMap :one
UPDATE maps
SET deleted_at = NULL, updated_at = sqlc.arg(updated_at)
WHERE uid = sqlc.arg(uid) AND owner_id = sqlc.arg(owner_id) AND deleted_at IS NOT NULL
RETURNING *;

-- name: ListTrashedMaps :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NOT NULL
ORDER BY deleted_at DESC
LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(row_offset);

-- name: CountTrashedMaps :one
SELECT COUNT(*) FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NOT NULL;

-- name: HardDeleteMap :execrows
DELETE FROM maps
WHERE uid = sqlc.arg(uid) AND owner_id = sqlc.arg(owner_id);

-- name: HardDeleteTrashedMaps :exec
DELETE FROM maps
WHERE owner_id = sqlc.arg(owner_id) AND deleted_at IS NOT NULL;

-- name: ListAllMapsByOwnerIncludingDeleted :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id)
ORDER BY created_at ASC;

-- ---------------------------------------------------------------------------
-- Client sync (docs/11 section 5).
--
-- ASCII-ONLY: see the header of queries/shared/users.sql -- a non-ASCII byte
-- anywhere in a statement shifts sqlc's placeholder splice and corrupts the
-- generated SQL.
-- ---------------------------------------------------------------------------

-- Incremental pull: maps changed at or after updated_since, TRASHED ONES
-- INCLUDED. Soft delete and restore both bump updated_at (SoftDeleteMap,
-- RestoreMap), so a deletion is itself a change the client can see. A hard
-- delete (empty trash) leaves no trace: the client must treat 404 on push as
-- "remotely purged" instead of retrying.
--
-- name: ListMapsChangedSince :many
SELECT * FROM maps
WHERE owner_id = sqlc.arg(owner_id)
  AND updated_at >= sqlc.arg(updated_since)
ORDER BY updated_at ASC, id ASC;

-- Idempotency check for an upload that brings its own uid: INCLUDING deleted
-- rows, otherwise re-uploading a uid that was deleted trips the unique index
-- and the client gets an error that names the wrong cause.
--
-- name: GetMapByUIDIncludingDeleted :one
SELECT * FROM maps
WHERE uid = sqlc.arg(uid)
  AND owner_id = sqlc.arg(owner_id);
