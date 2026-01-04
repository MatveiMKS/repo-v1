-- =============================================================================
-- SECURE PERSONAL NOTE MANAGEMENT SYSTEM - DATABASE SCHEMA
-- =============================================================================
-- This schema implements multi-tenancy, locking mechanisms, and access control
-- to refute specific abuse cases defined in our security model.
-- =============================================================================

-- Enable UUID extension for secure, non-guessable IDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enable pgcrypto for password hashing
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- USERS TABLE
-- =============================================================================
-- Stores user authentication and profile information
-- REFUTATION: Uses bcrypt via pgcrypto for password hashing (not plaintext)
-- =============================================================================

CREATE TABLE users (
    user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, -- Hashed using bcrypt
    role VARCHAR(50) NOT NULL DEFAULT 'user', -- RBAC: user, admin
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN DEFAULT TRUE,
    
    CONSTRAINT check_username_length CHECK (char_length(username) >= 3),
    CONSTRAINT check_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_email ON users(email);

-- =============================================================================
-- NOTES TABLE
-- =============================================================================
-- Stores individual notes with ownership and locking mechanism
-- REFUTATION: Implements write lock columns to prevent concurrent edits (Bypass Write Lock abuse case)
-- REFUTATION: owner_id enforces ownership for authorization checks (Unauthorized Note Access)
-- =============================================================================

CREATE TABLE notes (
    note_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    title VARCHAR(500) NOT NULL,
    content TEXT,
    
    -- WRITE LOCK MECHANISM (REFUTES: "Bypass Write Lock" Abuse Case)
    locked_by_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    locked_at TIMESTAMP WITH TIME ZONE,
    lock_expires_at TIMESTAMP WITH TIME ZONE, -- Auto-expire locks after timeout
    
    -- Audit trail
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    is_deleted BOOLEAN DEFAULT FALSE, -- Soft delete for audit
    
    CONSTRAINT check_title_not_empty CHECK (char_length(TRIM(title)) > 0)
);

CREATE INDEX idx_notes_owner ON notes(owner_id);
CREATE INDEX idx_notes_locked_by ON notes(locked_by_user_id);
CREATE INDEX idx_notes_created_at ON notes(created_at DESC);

-- =============================================================================
-- SHARED_NOTES TABLE
-- =============================================================================
-- Implements fine-grained access control for note sharing
-- REFUTATION: Explicit permission model prevents unauthorized access (Malicious Insider abuse case)
-- =============================================================================

CREATE TABLE shared_notes (
    share_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    note_id UUID NOT NULL REFERENCES notes(note_id) ON DELETE CASCADE,
    shared_with_user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    permission_level VARCHAR(20) NOT NULL DEFAULT 'read', -- read, write
    shared_by_user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    shared_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP WITH TIME ZONE, -- Optional expiration
    
    CONSTRAINT check_permission_level CHECK (permission_level IN ('read', 'write')),
    CONSTRAINT unique_share UNIQUE (note_id, shared_with_user_id)
);

CREATE INDEX idx_shared_notes_user ON shared_notes(shared_with_user_id);
CREATE INDEX idx_shared_notes_note ON shared_notes(note_id);

-- =============================================================================
-- AUDIT LOG TABLE
-- =============================================================================
-- Tracks all critical operations for forensic analysis
-- REFUTATION: Provides accountability trail (Malicious Insider detection)
-- =============================================================================

CREATE TABLE audit_log (
    log_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL, -- CREATE, READ, UPDATE, DELETE, LOCK, UNLOCK, SHARE
    resource_type VARCHAR(50) NOT NULL, -- note, user, share
    resource_id UUID,
    ip_address INET,
    user_agent TEXT,
    details JSONB, -- Additional context
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_user ON audit_log(user_id, created_at DESC);
CREATE INDEX idx_audit_resource ON audit_log(resource_type, resource_id);

-- =============================================================================
-- STORED PROCEDURES FOR ATOMIC OPERATIONS
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Function: acquire_note_lock
-- Purpose: Atomically acquire a lock on a note
-- REFUTATION: Prevents race conditions in concurrent edit scenarios (Bypass Write Lock)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION acquire_note_lock(
    p_note_id UUID,
    p_user_id UUID,
    p_lock_duration_minutes INTEGER DEFAULT 15
) RETURNS TABLE (
    success BOOLEAN,
    message TEXT,
    locked_by UUID,
    locked_until TIMESTAMP WITH TIME ZONE
) AS $$
DECLARE
    v_owner_id UUID;
    v_current_lock_user UUID;
    v_lock_expires TIMESTAMP WITH TIME ZONE;
    v_has_access BOOLEAN;
BEGIN
    -- Check if note exists and get owner
    SELECT owner_id INTO v_owner_id
    FROM notes
    WHERE note_id = p_note_id AND is_deleted = FALSE;
    
    IF v_owner_id IS NULL THEN
        RETURN QUERY SELECT FALSE, 'Note not found', NULL::UUID, NULL::TIMESTAMP WITH TIME ZONE;
        RETURN;
    END IF;
    
    -- Check if user has access (owner or has write permission)
    SELECT EXISTS(
        SELECT 1 FROM notes WHERE note_id = p_note_id AND owner_id = p_user_id
        UNION
        SELECT 1 FROM shared_notes 
        WHERE note_id = p_note_id 
        AND shared_with_user_id = p_user_id 
        AND permission_level = 'write'
        AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
    ) INTO v_has_access;
    
    IF NOT v_has_access THEN
        RETURN QUERY SELECT FALSE, 'Access denied', NULL::UUID, NULL::TIMESTAMP WITH TIME ZONE;
        RETURN;
    END IF;
    
    -- Check current lock status
    SELECT locked_by_user_id, lock_expires_at INTO v_current_lock_user, v_lock_expires
    FROM notes
    WHERE note_id = p_note_id
    FOR UPDATE; -- Lock the row for update
    
    -- If locked by another user and not expired
    IF v_current_lock_user IS NOT NULL 
       AND v_current_lock_user != p_user_id 
       AND v_lock_expires > CURRENT_TIMESTAMP THEN
        RETURN QUERY SELECT FALSE, 'Note is locked by another user', v_current_lock_user, v_lock_expires;
        RETURN;
    END IF;
    
    -- Acquire or renew lock
    UPDATE notes
    SET locked_by_user_id = p_user_id,
        locked_at = CURRENT_TIMESTAMP,
        lock_expires_at = CURRENT_TIMESTAMP + (p_lock_duration_minutes || ' minutes')::INTERVAL
    WHERE note_id = p_note_id;
    
    RETURN QUERY SELECT TRUE, 'Lock acquired', p_user_id, CURRENT_TIMESTAMP + (p_lock_duration_minutes || ' minutes')::INTERVAL;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- Function: release_note_lock
-- Purpose: Release a lock on a note
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION release_note_lock(
    p_note_id UUID,
    p_user_id UUID
) RETURNS TABLE (
    success BOOLEAN,
    message TEXT
) AS $$
DECLARE
    v_locked_by UUID;
BEGIN
    SELECT locked_by_user_id INTO v_locked_by
    FROM notes
    WHERE note_id = p_note_id
    FOR UPDATE;
    
    IF v_locked_by IS NULL THEN
        RETURN QUERY SELECT TRUE, 'Note was not locked';
        RETURN;
    END IF;
    
    IF v_locked_by != p_user_id THEN
        RETURN QUERY SELECT FALSE, 'Cannot release lock held by another user';
        RETURN;
    END IF;
    
    UPDATE notes
    SET locked_by_user_id = NULL,
        locked_at = NULL,
        lock_expires_at = NULL
    WHERE note_id = p_note_id;
    
    RETURN QUERY SELECT TRUE, 'Lock released';
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- Function: check_note_access
-- Purpose: Verify if a user can access a specific note
-- REFUTATION: Central authorization logic (Unauthorized Note Access)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION check_note_access(
    p_note_id UUID,
    p_user_id UUID,
    p_required_permission VARCHAR(20) DEFAULT 'read'
) RETURNS BOOLEAN AS $$
DECLARE
    v_has_access BOOLEAN;
BEGIN
    -- Check if user is owner
    IF EXISTS (SELECT 1 FROM notes WHERE note_id = p_note_id AND owner_id = p_user_id AND is_deleted = FALSE) THEN
        RETURN TRUE;
    END IF;
    
    -- Check if note is shared with user
    IF p_required_permission = 'read' THEN
        SELECT EXISTS(
            SELECT 1 FROM shared_notes
            WHERE note_id = p_note_id
            AND shared_with_user_id = p_user_id
            AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        ) INTO v_has_access;
    ELSE -- write permission required
        SELECT EXISTS(
            SELECT 1 FROM shared_notes
            WHERE note_id = p_note_id
            AND shared_with_user_id = p_user_id
            AND permission_level = 'write'
            AND (expires_at IS NULL OR expires_at > CURRENT_TIMESTAMP)
        ) INTO v_has_access;
    END IF;
    
    RETURN v_has_access;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Update timestamp trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_notes_updated_at BEFORE UPDATE ON notes
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =============================================================================
-- INITIAL DATA (FOR TESTING)
-- =============================================================================

-- Insert test users (password is 'password123' hashed with bcrypt)
INSERT INTO users (username, email, password_hash, role) VALUES
    ('alice', 'alice@example.com', crypt('password123', gen_salt('bf')), 'user'),
    ('bob', 'bob@example.com', crypt('password123', gen_salt('bf')), 'user'),
    ('admin', 'admin@example.com', crypt('admin123', gen_salt('bf')), 'admin');

-- Insert sample notes
INSERT INTO notes (owner_id, title, content) 
SELECT user_id, 'Welcome Note', 'This is your first secure note!' 
FROM users WHERE username = 'alice';

-- =============================================================================
-- VIEWS FOR CONVENIENT QUERIES
-- =============================================================================

CREATE OR REPLACE VIEW v_user_accessible_notes AS
SELECT 
    n.note_id,
    n.title,
    n.content,
    n.owner_id,
    u.username AS owner_username,
    n.created_at,
    n.updated_at,
    n.locked_by_user_id,
    n.locked_at,
    n.lock_expires_at,
    CASE 
        WHEN n.locked_by_user_id IS NOT NULL AND n.lock_expires_at > CURRENT_TIMESTAMP 
        THEN TRUE 
        ELSE FALSE 
    END AS is_currently_locked
FROM notes n
JOIN users u ON n.owner_id = u.user_id
WHERE n.is_deleted = FALSE;

-- =============================================================================
-- CLEANUP JOB (Run periodically to release expired locks)
-- =============================================================================

CREATE OR REPLACE FUNCTION cleanup_expired_locks()
RETURNS INTEGER AS $$
DECLARE
    v_cleaned_count INTEGER;
BEGIN
    UPDATE notes
    SET locked_by_user_id = NULL,
        locked_at = NULL,
        lock_expires_at = NULL
    WHERE lock_expires_at < CURRENT_TIMESTAMP
    AND locked_by_user_id IS NOT NULL;
    
    GET DIAGNOSTICS v_cleaned_count = ROW_COUNT;
    RETURN v_cleaned_count;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- SECURITY NOTES
-- =============================================================================
-- 1. All passwords are hashed using bcrypt (via pgcrypto)
-- 2. UUIDs are used instead of sequential IDs to prevent enumeration
-- 3. Stored procedures ensure atomic operations for locking
-- 4. Foreign key constraints maintain referential integrity
-- 5. Audit log captures all critical operations
-- 6. Soft deletes preserve data for forensic analysis
-- =============================================================================
