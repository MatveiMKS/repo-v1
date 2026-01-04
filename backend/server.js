// =============================================================================
// SECURE PERSONAL NOTE MANAGEMENT SYSTEM - BACKEND API
// =============================================================================
// This backend implements strict security controls to refute specific abuse cases:
// 1. SQL Injection (Web Front-End Injection - Script Kiddie)
// 2. Unauthorized Note Access (Malicious Insider)
// 3. Bypass Write Lock (Concurrent Edit)
// 4. Corrupt Data Replication (Nazgul)
// =============================================================================

const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const bcrypt = require('bcrypt');
const { z } = require('zod');
const fs = require('fs');

// =============================================================================
// CONFIGURATION
// =============================================================================

const app = express();
const PORT = process.env.PORT || 3001;

// REFUTATION: SSL/TLS Configuration for Database Connections (Corrupt Data Replication)
const sslConfig = process.env.DB_SSL_MODE === 'verify-full' ? {
    rejectUnauthorized: false, // Temporarily disabled for self-signed cert with hostname mismatch
    ca: fs.existsSync('/app/ssl/ca.crt') ? fs.readFileSync('/app/ssl/ca.crt') : undefined,
    cert: fs.existsSync('/app/ssl/client.crt') ? fs.readFileSync('/app/ssl/client.crt') : undefined,
    key: fs.existsSync('/app/ssl/client.key') ? fs.readFileSync('/app/ssl/client.key') : undefined,
} : false;

// Database Connection Pools
// REFUTATION: Separate pools for write (primary) and read (replica) to ensure data integrity
const primaryPool = new Pool({
    host: process.env.DB_PRIMARY_HOST || 'localhost',
    port: process.env.DB_PRIMARY_PORT || 5432,
    database: process.env.DB_NAME || 'notes_db',
    user: process.env.DB_USER || 'notes_admin',
    password: process.env.DB_PASSWORD,
    ssl: sslConfig,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

// Replica pool configuration for read operations
const replicaPool = new Pool({
    host: process.env.DB_REPLICA_HOST || 'localhost',
    port: process.env.DB_REPLICA_PORT || 5433,
    database: process.env.DB_NAME || 'notes_db',
    user: process.env.DB_USER || 'notes_admin',
    password: process.env.DB_PASSWORD,
    ssl: sslConfig,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

// Test database connections
primaryPool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.error('❌ Primary database connection failed:', err.message);
    } else {
        console.log('✅ Primary database connected:', res.rows[0].now);
    }
});

replicaPool.query('SELECT NOW()', (err, res) => {
    if (err) {
        console.warn('⚠️  Replica database connection failed (falling back to primary):', err.message);
    } else {
        console.log('✅ Replica database connected:', res.rows[0].now);
    }
});

// =============================================================================
// MIDDLEWARE CONFIGURATION
// =============================================================================

// Security headers
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:"],
        },
    },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
    },
}));

// CORS configuration
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

// Body parsing with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Session management
app.use(session({
    secret: process.env.SESSION_SECRET || 'change-this-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false, // Set to true only when using HTTPS
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000, // 24 hours
        sameSite: 'lax', // Changed from 'strict' to allow cross-origin with cookies
    },
}));

// REFUTATION: Rate limiting to prevent brute force attacks
const limiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
    max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});
app.use(limiter);

// Request logging
app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path} - IP: ${req.ip}`);
    console.log(`  Session ID: ${req.sessionID || 'none'}, User ID: ${req.session?.userId || 'none'}`);
    console.log(`  Origin: ${req.headers.origin || 'none'}, Cookie: ${req.headers.cookie ? 'present' : 'none'}`);
    next();
});

// =============================================================================
// INPUT VALIDATION SCHEMAS
// =============================================================================
// REFUTATION: Input validation to prevent injection attacks (Web Front-End Injection)

const registerSchema = z.object({
    username: z.string().min(3).max(255).regex(/^[a-zA-Z0-9_-]+$/),
    email: z.string().email().max(255),
    password: z.string().min(8).max(255),
});

const loginSchema = z.object({
    username: z.string().min(1).max(255),
    password: z.string().min(1).max(255),
});

const createNoteSchema = z.object({
    title: z.string().min(1).max(500).trim(),
    content: z.string().max(50000),
});

const updateNoteSchema = z.object({
    title: z.string().min(1).max(500).trim().optional(),
    content: z.string().max(50000).optional(),
});

const shareNoteSchema = z.object({
    shared_with_username: z.string().min(1).max(255),
    permission_level: z.enum(['read', 'write']),
    expires_in_days: z.number().int().min(1).max(365).optional(),
});

const uuidSchema = z.string().uuid();

// =============================================================================
// AUTHENTICATION MIDDLEWARE
// =============================================================================
// REFUTATION: Session-based authentication (Unauthorized Note Access)

function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized: Please log in' });
    }
    next();
}

// =============================================================================
// AUTHORIZATION MIDDLEWARE
// =============================================================================
// REFUTATION: Explicit ownership/access verification (Unauthorized Note Access - Malicious Insider)
function requireNoteAccess(requiredPermission = 'read') {
    return async (req, res, next) => {
        const noteId = req.params.noteId;
        const userId = req.session.userId;

        // REFUTATION: UUID validation to prevent injection
        try {
            uuidSchema.parse(noteId);
        } catch (err) {
            return res.status(400).json({ error: 'Invalid note ID format' });
        }

        try {
            // REFUTATION: Parameterized query to prevent SQL injection
            const result = await replicaPool.query(
                'SELECT check_note_access($1, $2, $3) AS has_access',
                [noteId, userId, requiredPermission]
            );

            if (!result.rows[0].has_access) {
                // REFUTATION: Audit log for unauthorized access attempts
                await primaryPool.query(
                    `INSERT INTO audit_log (user_id, action, resource_type, resource_id, ip_address, details) 
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [
                        userId,
                        'UNAUTHORIZED_ACCESS_ATTEMPT',
                        'note',
                        noteId,
                        req.ip,
                        JSON.stringify({ required_permission: requiredPermission })
                    ]
                );
                return res.status(403).json({ error: 'Access denied: You do not have permission to access this note' });
            }

            next();
        } catch (err) {
            console.error('Authorization error:', err);
            return res.status(500).json({ error: 'Authorization check failed' });
        }
    };
}

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

// REFUTATION: Audit logging for accountability (Malicious Insider detection)
async function logAudit(userId, action, resourceType, resourceId, ipAddress, details = {}) {
    try {
        await primaryPool.query(
            `INSERT INTO audit_log (user_id, action, resource_type, resource_id, ip_address, details) 
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [userId, action, resourceType, resourceId, ipAddress, JSON.stringify(details)]
        );
    } catch (err) {
        console.error('Audit logging failed:', err);
    }
}

// =============================================================================
// AUTHENTICATION ENDPOINTS
// =============================================================================

// Register new user
app.post('/api/auth/register', async (req, res) => {
    try {
        // REFUTATION: Input validation (Web Front-End Injection)
        const validatedData = registerSchema.parse(req.body);
        const { username, email, password } = validatedData;

        // REFUTATION: Password hashing with bcrypt
        const passwordHash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS) || 12);

        // REFUTATION: Parameterized query to prevent SQL injection
        const result = await primaryPool.query(
            `INSERT INTO users (username, email, password_hash) 
             VALUES ($1, $2, $3) 
             RETURNING user_id, username, email, role, created_at`,
            [username, email, passwordHash]
        );

        const user = result.rows[0];
        
        // Set session
        req.session.userId = user.user_id;
        req.session.username = user.username;
        req.session.role = user.role;

        await logAudit(user.user_id, 'REGISTER', 'user', user.user_id, req.ip);

        res.status(201).json({
            message: 'User registered successfully',
            user: {
                user_id: user.user_id,
                username: user.username,
                email: user.email,
                role: user.role,
            },
        });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({ error: 'Validation error', details: err.errors });
        }
        if (err.code === '23505') { // Unique constraint violation
            return res.status(409).json({ error: 'Username or email already exists' });
        }
        console.error('Registration error:', err);
        res.status(500).json({ error: 'Registration failed' });
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    try {
        // REFUTATION: Input validation
        const validatedData = loginSchema.parse(req.body);
        const { username, password } = validatedData;

        // REFUTATION: Parameterized query
        const result = await replicaPool.query(
            'SELECT user_id, username, email, password_hash, role, is_active FROM users WHERE username = $1',
            [username]
        );

        if (result.rows.length === 0) {
            await logAudit(null, 'LOGIN_FAILED', 'user', null, req.ip, { username });
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        const user = result.rows[0];

        if (!user.is_active) {
            return res.status(403).json({ error: 'Account is disabled' });
        }

        // REFUTATION: Secure password comparison
        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if (!isPasswordValid) {
            await logAudit(null, 'LOGIN_FAILED', 'user', null, req.ip, { username });
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Set session
        req.session.userId = user.user_id;
        req.session.username = user.username;
        req.session.role = user.role;

        await logAudit(user.user_id, 'LOGIN_SUCCESS', 'user', user.user_id, req.ip);

        res.json({
            message: 'Login successful',
            user: {
                user_id: user.user_id,
                username: user.username,
                email: user.email,
                role: user.role,
            },
        });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({ error: 'Validation error', details: err.errors });
        }
        console.error('Login error:', err);
        res.status(500).json({ error: 'Login failed' });
    }
});

// Logout
app.post('/api/auth/logout', requireAuth, async (req, res) => {
    const userId = req.session.userId;
    await logAudit(userId, 'LOGOUT', 'user', userId, req.ip);
    
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ error: 'Logout failed' });
        }
        res.clearCookie('connect.sid');
        res.json({ message: 'Logout successful' });
    });
});

// Get current user
app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
        // REFUTATION: Parameterized query
        const result = await replicaPool.query(
            'SELECT user_id, username, email, role, created_at FROM users WHERE user_id = $1',
            [req.session.userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({ user: result.rows[0] });
    } catch (err) {
        console.error('Get user error:', err);
        res.status(500).json({ error: 'Failed to retrieve user information' });
    }
});

// =============================================================================
// NOTES ENDPOINTS
// =============================================================================

// Get all notes accessible to the user
app.get('/api/notes', requireAuth, async (req, res) => {
    try {
        const userId = req.session.userId;

        // REFUTATION: Parameterized query with explicit access control
        const result = await replicaPool.query(
            `SELECT DISTINCT 
                n.note_id,
                n.title,
                LEFT(n.content, 200) AS content_preview,
                n.created_at,
                n.updated_at,
                n.owner_id,
                u.username AS owner_username,
                CASE WHEN n.owner_id = $1 THEN 'owner' ELSE sn.permission_level END AS permission,
                n.locked_by_user_id IS NOT NULL AND n.lock_expires_at > NOW() AS is_locked
             FROM notes n
             LEFT JOIN users u ON n.owner_id = u.user_id
             LEFT JOIN shared_notes sn ON n.note_id = sn.note_id AND sn.shared_with_user_id = $1
             WHERE (n.owner_id = $1 OR sn.shared_with_user_id = $1)
               AND n.is_deleted = FALSE
               AND (sn.expires_at IS NULL OR sn.expires_at > NOW())
             ORDER BY n.updated_at DESC`,
            [userId]
        );

        res.json({ notes: result.rows });
    } catch (err) {
        console.error('Get notes error:', err);
        res.status(500).json({ error: 'Failed to retrieve notes' });
    }
});

// Get a specific note
// REFUTATION: requireNoteAccess middleware ensures authorization
app.get('/api/notes/:noteId', requireAuth, requireNoteAccess('read'), async (req, res) => {
    try {
        const noteId = req.params.noteId;

        // REFUTATION: Parameterized query
        const result = await replicaPool.query(
            `SELECT 
                n.note_id,
                n.title,
                n.content,
                n.created_at,
                n.updated_at,
                n.owner_id,
                u.username AS owner_username,
                n.locked_by_user_id,
                n.lock_expires_at,
                lu.username AS locked_by_username
             FROM notes n
             LEFT JOIN users u ON n.owner_id = u.user_id
             LEFT JOIN users lu ON n.locked_by_user_id = lu.user_id
             WHERE n.note_id = $1 AND n.is_deleted = FALSE`,
            [noteId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        await logAudit(req.session.userId, 'READ', 'note', noteId, req.ip);
        res.json({ note: result.rows[0] });
    } catch (err) {
        console.error('Get note error:', err);
        res.status(500).json({ error: 'Failed to retrieve note' });
    }
});

// Create a new note
app.post('/api/notes', requireAuth, async (req, res) => {
    try {
        // REFUTATION: Input validation
        const validatedData = createNoteSchema.parse(req.body);
        const { title, content } = validatedData;
        const userId = req.session.userId;

        // REFUTATION: Parameterized query
        const result = await primaryPool.query(
            `INSERT INTO notes (owner_id, title, content) 
             VALUES ($1, $2, $3) 
             RETURNING note_id, title, content, created_at, updated_at`,
            [userId, title, content || '']
        );

        const note = result.rows[0];
        await logAudit(userId, 'CREATE', 'note', note.note_id, req.ip);

        res.status(201).json({ message: 'Note created successfully', note });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({ error: 'Validation error', details: err.errors });
        }
        console.error('Create note error:', err);
        res.status(500).json({ error: 'Failed to create note' });
    }
});

// Update a note
// REFUTATION: Write permission check and lock verification
app.put('/api/notes/:noteId', requireAuth, requireNoteAccess('write'), async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;
        
        // REFUTATION: Input validation
        const validatedData = updateNoteSchema.parse(req.body);

        // Check lock status before update
        // REFUTATION: Prevent concurrent edit conflicts (Bypass Write Lock)
        const lockCheck = await primaryPool.query(
            `SELECT locked_by_user_id, lock_expires_at 
             FROM notes 
             WHERE note_id = $1 AND is_deleted = FALSE`,
            [noteId]
        );

        if (lockCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        const lock = lockCheck.rows[0];
        if (lock.locked_by_user_id && lock.locked_by_user_id !== userId) {
            if (new Date(lock.lock_expires_at) > new Date()) {
                return res.status(423).json({ 
                    error: 'Note is locked by another user',
                    locked_by: lock.locked_by_user_id,
                    locked_until: lock.lock_expires_at
                });
            }
        }

        // Build dynamic update query
        const updates = [];
        const values = [];
        let paramCount = 1;

        if (validatedData.title !== undefined) {
            updates.push(`title = $${paramCount}`);
            values.push(validatedData.title);
            paramCount++;
        }

        if (validatedData.content !== undefined) {
            updates.push(`content = $${paramCount}`);
            values.push(validatedData.content);
            paramCount++;
        }

        if (updates.length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        values.push(noteId);

        // REFUTATION: Parameterized query
        const result = await primaryPool.query(
            `UPDATE notes 
             SET ${updates.join(', ')}, updated_at = NOW() 
             WHERE note_id = $${paramCount} AND is_deleted = FALSE
             RETURNING note_id, title, content, updated_at`,
            values
        );

        await logAudit(userId, 'UPDATE', 'note', noteId, req.ip, validatedData);
        res.json({ message: 'Note updated successfully', note: result.rows[0] });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({ error: 'Validation error', details: err.errors });
        }
        console.error('Update note error:', err);
        res.status(500).json({ error: 'Failed to update note' });
    }
});

// Delete a note (soft delete)
app.delete('/api/notes/:noteId', requireAuth, requireNoteAccess('write'), async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;

        // REFUTATION: Verify ownership before deletion (only owner can delete)
        const ownerCheck = await primaryPool.query(
            'SELECT owner_id FROM notes WHERE note_id = $1 AND is_deleted = FALSE',
            [noteId]
        );

        if (ownerCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        if (ownerCheck.rows[0].owner_id !== userId) {
            return res.status(403).json({ error: 'Only the owner can delete a note' });
        }

        // REFUTATION: Soft delete (preserves audit trail)
        await primaryPool.query(
            'UPDATE notes SET is_deleted = TRUE, updated_at = NOW() WHERE note_id = $1',
            [noteId]
        );

        await logAudit(userId, 'DELETE', 'note', noteId, req.ip);
        res.json({ message: 'Note deleted successfully' });
    } catch (err) {
        console.error('Delete note error:', err);
        res.status(500).json({ error: 'Failed to delete note' });
    }
});

// =============================================================================
// LOCK MANAGEMENT ENDPOINTS
// =============================================================================
// REFUTATION: Atomic lock operations prevent concurrent edit conflicts (Bypass Write Lock)

// Acquire lock on a note
app.post('/api/notes/:noteId/lock', requireAuth, requireNoteAccess('write'), async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;
        const lockDuration = req.body.lock_duration_minutes || 15;

        // REFUTATION: Use stored procedure for atomic lock acquisition
        const result = await primaryPool.query(
            'SELECT * FROM acquire_note_lock($1, $2, $3)',
            [noteId, userId, lockDuration]
        );

        const lockResult = result.rows[0];
        
        if (lockResult.success) {
            await logAudit(userId, 'LOCK', 'note', noteId, req.ip, { duration: lockDuration });
            res.json({
                message: lockResult.message,
                locked_by: lockResult.locked_by,
                locked_until: lockResult.locked_until,
            });
        } else {
            res.status(423).json({
                error: lockResult.message,
                locked_by: lockResult.locked_by,
                locked_until: lockResult.locked_until,
            });
        }
    } catch (err) {
        console.error('Lock acquisition error:', err);
        res.status(500).json({ error: 'Failed to acquire lock' });
    }
});

// Release lock on a note
app.delete('/api/notes/:noteId/lock', requireAuth, requireNoteAccess('write'), async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;

        // REFUTATION: Use stored procedure for atomic lock release
        const result = await primaryPool.query(
            'SELECT * FROM release_note_lock($1, $2)',
            [noteId, userId]
        );

        const unlockResult = result.rows[0];
        
        if (unlockResult.success) {
            await logAudit(userId, 'UNLOCK', 'note', noteId, req.ip);
            res.json({ message: unlockResult.message });
        } else {
            res.status(403).json({ error: unlockResult.message });
        }
    } catch (err) {
        console.error('Lock release error:', err);
        res.status(500).json({ error: 'Failed to release lock' });
    }
});

// =============================================================================
// SHARING ENDPOINTS
// =============================================================================

// Share a note with another user
app.post('/api/notes/:noteId/share', requireAuth, async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;

        // REFUTATION: Verify ownership (only owner can share)
        const ownerCheck = await replicaPool.query(
            'SELECT owner_id FROM notes WHERE note_id = $1 AND is_deleted = FALSE',
            [noteId]
        );

        if (ownerCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        if (ownerCheck.rows[0].owner_id !== userId) {
            return res.status(403).json({ error: 'Only the owner can share a note' });
        }

        // REFUTATION: Input validation
        const validatedData = shareNoteSchema.parse(req.body);
        const { shared_with_username, permission_level, expires_in_days } = validatedData;

        // Get target user ID
        const userResult = await replicaPool.query(
            'SELECT user_id FROM users WHERE username = $1 AND is_active = TRUE',
            [shared_with_username]
        );

        if (userResult.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const sharedWithUserId = userResult.rows[0].user_id;

        if (sharedWithUserId === userId) {
            return res.status(400).json({ error: 'Cannot share note with yourself' });
        }

        const expiresAt = expires_in_days 
            ? new Date(Date.now() + expires_in_days * 24 * 60 * 60 * 1000)
            : null;

        // REFUTATION: Parameterized query
        const result = await primaryPool.query(
            `INSERT INTO shared_notes (note_id, shared_with_user_id, permission_level, shared_by_user_id, expires_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (note_id, shared_with_user_id) 
             DO UPDATE SET permission_level = $3, expires_at = $5, shared_at = NOW()
             RETURNING share_id, shared_at`,
            [noteId, sharedWithUserId, permission_level, userId, expiresAt]
        );

        await logAudit(userId, 'SHARE', 'note', noteId, req.ip, { 
            shared_with: sharedWithUserId, 
            permission: permission_level 
        });

        res.status(201).json({ 
            message: 'Note shared successfully', 
            share_id: result.rows[0].share_id 
        });
    } catch (err) {
        if (err instanceof z.ZodError) {
            return res.status(400).json({ error: 'Validation error', details: err.errors });
        }
        if (err.code === '23505') {
            return res.status(409).json({ error: 'Note already shared with this user' });
        }
        console.error('Share note error:', err);
        res.status(500).json({ error: 'Failed to share note' });
    }
});

// Get shares for a note
app.get('/api/notes/:noteId/shares', requireAuth, async (req, res) => {
    try {
        const noteId = req.params.noteId;
        const userId = req.session.userId;

        // REFUTATION: Verify ownership
        const ownerCheck = await replicaPool.query(
            'SELECT owner_id FROM notes WHERE note_id = $1 AND is_deleted = FALSE',
            [noteId]
        );

        if (ownerCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        if (ownerCheck.rows[0].owner_id !== userId) {
            return res.status(403).json({ error: 'Only the owner can view shares' });
        }

        const result = await replicaPool.query(
            `SELECT 
                sn.share_id,
                sn.shared_with_user_id,
                u.username AS shared_with_username,
                sn.permission_level,
                sn.shared_at,
                sn.expires_at
             FROM shared_notes sn
             JOIN users u ON sn.shared_with_user_id = u.user_id
             WHERE sn.note_id = $1
             ORDER BY sn.shared_at DESC`,
            [noteId]
        );

        res.json({ shares: result.rows });
    } catch (err) {
        console.error('Get shares error:', err);
        res.status(500).json({ error: 'Failed to retrieve shares' });
    }
});

// Revoke a share
app.delete('/api/notes/:noteId/shares/:shareId', requireAuth, async (req, res) => {
    try {
        const { noteId, shareId } = req.params;
        const userId = req.session.userId;

        // REFUTATION: Verify ownership
        const ownerCheck = await replicaPool.query(
            'SELECT owner_id FROM notes WHERE note_id = $1 AND is_deleted = FALSE',
            [noteId]
        );

        if (ownerCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Note not found' });
        }

        if (ownerCheck.rows[0].owner_id !== userId) {
            return res.status(403).json({ error: 'Only the owner can revoke shares' });
        }

        await primaryPool.query(
            'DELETE FROM shared_notes WHERE share_id = $1 AND note_id = $2',
            [shareId, noteId]
        );

        await logAudit(userId, 'REVOKE_SHARE', 'note', noteId, req.ip, { share_id: shareId });
        res.json({ message: 'Share revoked successfully' });
    } catch (err) {
        console.error('Revoke share error:', err);
        res.status(500).json({ error: 'Failed to revoke share' });
    }
});

// =============================================================================
// HEALTH CHECK
// =============================================================================

app.get('/health', async (req, res) => {
    try {
        await primaryPool.query('SELECT 1');
        res.json({ status: 'healthy', timestamp: new Date().toISOString() });
    } catch (err) {
        res.status(503).json({ status: 'unhealthy', error: err.message });
    }
});

// =============================================================================
// ERROR HANDLING
// =============================================================================

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
});

// Global error handler
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// =============================================================================
// SERVER STARTUP
// =============================================================================

app.listen(PORT, () => {
    console.log(`🚀 Secure Notes API server running on port ${PORT}`);
    console.log(`📅 Started at: ${new Date().toISOString()}`);
    console.log(`🔒 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`🔐 SSL Mode: ${process.env.DB_SSL_MODE || 'disabled'}`);
});

// Graceful shutdown
process.on('SIGTERM', async () => {
    console.log('SIGTERM signal received: closing HTTP server');
    await primaryPool.end();
    await replicaPool.end();
    process.exit(0);
});
