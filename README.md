# =============================================================================
# SECURE PERSONAL NOTE MANAGEMENT SYSTEM
# =============================================================================
# 
# A complete, security-focused note management system with database replication,
# REST API backend, and React frontend. This system implements specific defenses
# against defined abuse cases.
# 
# =============================================================================

## 🔒 SECURITY REFUTATIONS

This system implements defensive measures against the following abuse cases:

### 1. **SQL Injection (Script Kiddie - Web Front-End Injection)**
- ✅ **Parameterized Queries**: All database queries use `pg` with parameterized statements
- ✅ **Input Validation**: Zod schemas validate all inputs before database interaction
- ✅ **Type Safety**: UUID validation prevents injection via malformed IDs

### 2. **Unauthorized Note Access (Malicious Insider)**
- ✅ **Role-Based Access Control (RBAC)**: Middleware verifies permissions on every request
- ✅ **Explicit Ownership Checks**: Database-level `check_note_access()` function
- ✅ **Audit Logging**: All access attempts (authorized and unauthorized) are logged
- ✅ **Session-Based Authentication**: Secure session management with httpOnly cookies

### 3. **Bypass Write Lock (Concurrent Edit Conflicts)**
- ✅ **Atomic Lock Operations**: Stored procedures ensure transaction-level locking
- ✅ **Lock Expiration**: Automatic timeout mechanism prevents indefinite locks
- ✅ **UI Lock Indication**: Frontend displays lock status and enforces read-only mode
- ✅ **Lock Verification**: Backend validates lock ownership before any write operation

### 4. **Corrupt Data Replication (Nazgul - Man-in-the-Middle)**
- ✅ **SSL/TLS Encryption**: All connections (app↔DB, primary↔replica) use SSL
- ✅ **Certificate Verification**: `verify-full` mode with CA validation
- ✅ **Secure Replication Slots**: PostgreSQL physical replication with authentication

---

## 📋 ARCHITECTURE OVERVIEW

```
┌─────────────────┐      HTTPS/WSS      ┌─────────────────┐
│  React Frontend │ ◄─────────────────► │  Express API    │
│   (Port 3000)   │                     │   (Port 3001)   │
└─────────────────┘                     └────────┬────────┘
                                                 │
                                         SSL/TLS │
                            ┌────────────────────┴────────────────────┐
                            │                                         │
                    ┌───────▼────────┐                    ┌──────────▼────────┐
                    │ PostgreSQL     │   Replication      │  PostgreSQL       │
                    │ PRIMARY (5432) │ ──────────────────►│ REPLICA (5433)    │
                    │ (Read/Write)   │      SSL/TLS       │  (Read-Only)      │
                    └────────────────┘                    └───────────────────┘
```

---

## 🛠️ TECHNOLOGY STACK

- **Database**: PostgreSQL 16 (Primary + Read Replica)
- **Backend**: Node.js 18 + Express
- **Frontend**: React 18
- **Database Driver**: `pg` (node-postgres) with parameterized queries
- **Validation**: Zod
- **Authentication**: Express Session + Bcrypt
- **Containerization**: Docker + Docker Compose

---

## 🚀 QUICK START

### Prerequisites

- Docker Desktop (with Docker Compose)
- Git Bash or WSL (for running shell scripts on Windows)

### Step 1: Clone and Setup

```bash
cd "d:\Cybersec\repo v1"

# Copy environment variables
cp .env.example .env

# Edit .env with your secure values
# IMPORTANT: Change all passwords and secrets in production!
```

### Step 2: Generate SSL Certificates

```bash
# On Windows, use Git Bash or WSL
bash generate-ssl-certs.sh
```

This creates SSL certificates in the `./ssl` directory for secure database connections.

### Step 3: Start the System

```bash
# Start all services
docker-compose up -d

# Wait for services to be ready (~30 seconds)
```

### Step 4: Setup Database Replication

```bash
# Create replication user on primary
docker exec -it notes_db_primary psql -U notes_admin -d notes_db

# Run these SQL commands:
CREATE ROLE replicator WITH REPLICATION PASSWORD 'Repl1c@teP@ssChangeMe' LOGIN;
SELECT * FROM pg_create_physical_replication_slot('replication_slot');
\q
```

### Step 5: Configure Primary for Replication

```bash
# Edit pg_hba.conf to allow replication
docker exec -it notes_db_primary bash
echo "host replication replicator postgres-replica md5" >> /var/lib/postgresql/data/pg_hba.conf
exit

# Restart primary to apply changes
docker-compose restart postgres-primary
```

### Step 6: Start Replica

```bash
# Restart replica to connect
docker-compose restart postgres-replica

# Wait ~10 seconds, then verify replication
docker exec -it notes_db_primary psql -U notes_admin -d notes_db -c "SELECT * FROM pg_stat_replication;"
```

You should see the replica connected!

### Step 7: Access the Application

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:3001
- **Health Check**: http://localhost:3001/health

---

## 👤 TEST ACCOUNTS

The database is pre-populated with test users:

| Username | Password    | Role  |
|----------|-------------|-------|
| alice    | password123 | user  |
| bob      | password123 | user  |
| admin    | admin123    | admin |

**⚠️ SECURITY WARNING**: Change these passwords in production!

---

## 📁 PROJECT STRUCTURE

```
d:\Cybersec\repo v1\
├── backend/
│   ├── server.js              # Express API with security middleware
│   ├── package.json
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── App.js            # React components with lock management
│   │   ├── App.css           # Styling
│   │   ├── index.js
│   │   └── index.css
│   ├── public/
│   │   └── index.html
│   ├── package.json
│   ├── Dockerfile
│   └── nginx.conf            # Production web server config
├── ssl/                       # Generated SSL certificates
│   ├── ca.crt
│   ├── ca.key
│   ├── server.crt
│   ├── server.key
│   ├── client.crt
│   └── client.key
├── schema.sql                 # Database schema with security functions
├── docker-compose.yml         # Multi-container orchestration
├── generate-ssl-certs.sh      # SSL certificate generation
├── setup-replica.sh           # Replica initialization
├── .env.example               # Environment variables template
└── README.md                  # This file
```

---

## 🔍 API ENDPOINTS

### Authentication

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user

### Notes

- `GET /api/notes` - List all accessible notes
- `GET /api/notes/:noteId` - Get specific note
- `POST /api/notes` - Create new note
- `PUT /api/notes/:noteId` - Update note (requires lock)
- `DELETE /api/notes/:noteId` - Delete note (owner only)

### Locks

- `POST /api/notes/:noteId/lock` - Acquire write lock
- `DELETE /api/notes/:noteId/lock` - Release lock

### Sharing

- `POST /api/notes/:noteId/share` - Share note with user
- `GET /api/notes/:noteId/shares` - List shares (owner only)
- `DELETE /api/notes/:noteId/shares/:shareId` - Revoke share

---

## 🧪 TESTING THE SECURITY FEATURES

### Test 1: SQL Injection Prevention

```bash
# Try to inject SQL in login
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin'\'' OR 1=1--","password":"anything"}'

# Expected: 401 Unauthorized (parameterized queries prevent injection)
```

### Test 2: Unauthorized Access

```bash
# Login as alice
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"alice","password":"password123"}' \
  -c cookies.txt

# Try to access bob's note (get a note ID from bob's account first)
curl -X GET http://localhost:3001/api/notes/[bobs-note-id] \
  -b cookies.txt

# Expected: 403 Forbidden (authorization check prevents access)
```

### Test 3: Write Lock Conflict

1. Open note in browser as `alice`
2. Click "Acquire Lock" (locks for 15 minutes)
3. In another browser/incognito, login as `alice` (or `bob` if shared)
4. Try to open same note
5. **Expected**: Note opens in Read-Only mode with lock indicator

### Test 4: Replication Verification

```bash
# Check replication status
docker exec -it notes_db_primary psql -U notes_admin -d notes_db \
  -c "SELECT application_name, state, sync_state FROM pg_stat_replication;"

# Create a note in the app, then verify it replicated
docker exec -it notes_db_replica psql -U notes_admin -d notes_db \
  -c "SELECT COUNT(*) FROM notes;"

# Expected: Same count on both databases
```

### Test 5: SSL Verification

```bash
# Check backend connection to database
docker logs notes_backend 2>&1 | grep "SSL"

# Expected: Log showing SSL connection established
```

---

## 🔧 TROUBLESHOOTING

### Replication Not Working

```bash
# Check primary logs
docker logs notes_db_primary

# Check replica logs
docker logs notes_db_replica

# Verify replication slot
docker exec -it notes_db_primary psql -U notes_admin -d notes_db \
  -c "SELECT * FROM pg_replication_slots;"

# Check pg_hba.conf
docker exec -it notes_db_primary cat /var/lib/postgresql/data/pg_hba.conf
```

### Backend Can't Connect to Database

```bash
# Check environment variables
docker exec notes_backend env | grep DB_

# Test database connection
docker exec notes_backend node -e "
const { Pool } = require('pg');
const pool = new Pool({
  host: process.env.DB_PRIMARY_HOST,
  port: process.env.DB_PRIMARY_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});
pool.query('SELECT NOW()', (err, res) => {
  console.log(err || res.rows);
  pool.end();
});
"
```

### Frontend Not Loading

```bash
# Check frontend logs
docker logs notes_frontend

# Rebuild frontend
docker-compose build frontend
docker-compose up -d frontend
```

---

## 🔐 PRODUCTION DEPLOYMENT CHECKLIST

- [ ] Change all passwords in `.env` (database, session secret, JWT secret)
- [ ] Use certificates from a trusted CA (not self-signed)
- [ ] Enable HTTPS on frontend (use nginx with Let's Encrypt)
- [ ] Set `NODE_ENV=production`
- [ ] Configure firewall rules (only expose 80/443)
- [ ] Enable database connection pooling limits
- [ ] Set up automated backups for PostgreSQL
- [ ] Configure log rotation
- [ ] Enable rate limiting on reverse proxy
- [ ] Set `secure: true` for cookies (requires HTTPS)
- [ ] Configure CORS to specific domain (not `*`)
- [ ] Enable database query timeouts
- [ ] Set up monitoring (Prometheus, Grafana)

---

## 📊 DATABASE SCHEMA HIGHLIGHTS

### Users Table
- UUID primary keys (non-enumerable)
- Bcrypt password hashing
- Role-based access control fields

### Notes Table
- Owner foreign key for authorization
- **Lock columns**: `locked_by_user_id`, `locked_at`, `lock_expires_at`
- Soft delete flag for audit trail

### Shared_Notes Table
- Fine-grained permission levels (read/write)
- Expiration timestamps
- Composite unique constraint

### Audit_Log Table
- Tracks all critical operations
- IP address and user agent logging
- JSONB for flexible detail storage

---

## 🎯 SECURITY FEATURES SUMMARY

| Feature | Implementation | Abuse Case Refuted |
|---------|---------------|-------------------|
| Parameterized Queries | `pg` with `$1, $2...` placeholders | SQL Injection |
| Input Validation | Zod schemas on all inputs | Injection Attacks |
| RBAC Middleware | `requireNoteAccess()` checks | Unauthorized Access |
| Atomic Locks | PostgreSQL stored procedures | Write Lock Bypass |
| SSL/TLS | All connections encrypted | Data Replication Corruption |
| Audit Logging | All operations tracked | Malicious Insider Detection |
| Session Security | httpOnly, sameSite cookies | Session Hijacking |
| Rate Limiting | Express rate limiter | Brute Force |
| Password Hashing | Bcrypt (12 rounds) | Credential Theft |

---

## 🤝 DEVELOPMENT

### Run Backend Locally (without Docker)

```bash
cd backend
npm install
export DB_PRIMARY_HOST=localhost
export DB_PRIMARY_PORT=5432
export DB_NAME=notes_db
export DB_USER=notes_admin
export DB_PASSWORD=your_password
export SESSION_SECRET=your_session_secret
npm start
```

### Run Frontend Locally

```bash
cd frontend
npm install
npm start
```

---

## 📝 LICENSE

MIT License - See LICENSE file for details

---

## 🙏 ACKNOWLEDGMENTS

This system was designed with security-first principles, implementing specific
defenses against well-defined abuse cases. All code includes inline comments
documenting the security refutations.

---

**🔒 Remember**: Security is a process, not a product. Keep all dependencies
updated, monitor logs regularly, and conduct periodic security audits.
