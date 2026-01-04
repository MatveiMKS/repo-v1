# PROJECT FILE STRUCTURE

```
d:\Cybersec\repo v1\
│
├── 📄 README.md                          # Main documentation (500+ lines)
├── 📄 PROJECT_SUMMARY.md                  # Executive summary & quick reference
├── 📄 SECURITY_REFUTATIONS.md            # Detailed security analysis (1200+ lines)
├── 📄 .env.example                        # Environment variables template
├── 📄 .gitignore                          # Git ignore rules
│
├── 🐳 docker-compose.yml                  # Multi-container orchestration
├── 📄 pg-primary.conf                     # PostgreSQL configuration
│
├── 🗄️ schema.sql                          # Complete database schema (378 lines)
│   ├── Tables: users, notes, shared_notes, audit_log
│   ├── Stored Procedures: acquire_note_lock(), release_note_lock()
│   ├── Functions: check_note_access(), cleanup_expired_locks()
│   └── Security: UUIDs, bcrypt, audit trails, lock mechanism
│
├── 🔐 ssl/                                # SSL/TLS certificates (generated)
│   ├── ca.crt                            # Certificate Authority
│   ├── ca.key                            # CA private key
│   ├── server.crt                        # PostgreSQL server certificate
│   ├── server.key                        # Server private key
│   ├── client.crt                        # Application client certificate
│   └── client.key                        # Client private key
│
├── 🔧 generate-ssl-certs.sh               # SSL certificate generation script
├── 🔧 setup-replica.sh                    # Replica initialization script
├── 🚀 quick-start.sh                      # Automated setup (Bash)
├── 🚀 quick-start.ps1                     # Automated setup (PowerShell)
│
├── 📁 backend/                            # Node.js/Express API
│   ├── 📄 server.js                       # Main API server (648 lines)
│   │   ├── Database Pools (primary + replica)
│   │   ├── Security Middleware (Helmet, CORS, Rate Limiter)
│   │   ├── Authentication Endpoints (register, login, logout)
│   │   ├── Notes Endpoints (CRUD + authorization)
│   │   ├── Lock Management (acquire, release)
│   │   └── Sharing Endpoints (share, revoke)
│   │
│   ├── 📄 package.json                    # Dependencies & scripts
│   │   ├── express (API framework)
│   │   ├── pg (PostgreSQL driver)
│   │   ├── helmet (Security headers)
│   │   ├── cors (CORS protection)
│   │   ├── express-rate-limit (DDoS protection)
│   │   ├── express-session (Session management)
│   │   ├── bcrypt (Password hashing)
│   │   └── zod (Input validation)
│   │
│   └── 🐳 Dockerfile                      # Backend container image
│       ├── Multi-stage build
│       ├── Non-root user (nodejs)
│       └── Health check
│
└── 📁 frontend/                           # React web application
    ├── 📁 src/
    │   ├── 📄 App.js                      # Main React app (650 lines)
    │   │   ├── Login Component (authentication UI)
    │   │   ├── Dashboard Component (notes list)
    │   │   ├── NoteEditor Component (edit + lock UI)
    │   │   └── CreateNote Component
    │   │
    │   ├── 📄 App.css                     # Comprehensive styling (600+ lines)
    │   │   ├── Login page styles
    │   │   ├── Dashboard grid layout
    │   │   ├── Note editor styles
    │   │   ├── Lock indicator styles
    │   │   ├── Sharing panel styles
    │   │   └── Responsive design (mobile-friendly)
    │   │
    │   ├── 📄 index.js                    # React entry point
    │   └── 📄 index.css                   # Base styles
    │
    ├── 📁 public/
    │   └── 📄 index.html                  # HTML template
    │
    ├── 📄 package.json                    # Frontend dependencies
    │   ├── react (UI framework)
    │   ├── react-dom (DOM rendering)
    │   └── react-scripts (build tools)
    │
    ├── 📄 nginx.conf                      # Production web server config
    │   ├── Security headers
    │   ├── Gzip compression
    │   └── SPA routing
    │
    └── 🐳 Dockerfile                      # Frontend container image
        ├── Multi-stage build (build + serve)
        ├── Nginx Alpine (lightweight)
        └── Health check
```

---

## FILE SUMMARY BY CATEGORY

### 📚 Documentation (4 files)
- **README.md** - Main setup guide, architecture, testing
- **PROJECT_SUMMARY.md** - Executive summary, quick reference
- **SECURITY_REFUTATIONS.md** - Detailed security analysis, evidence
- **FILE_STRUCTURE.md** - This file (project navigation)

### 🔒 Security (7 files)
- **schema.sql** - Database schema with security functions
- **ssl/** - Certificate directory (6 files)
- **generate-ssl-certs.sh** - Certificate generation
- **.env.example** - Secure configuration template

### 🐳 Infrastructure (4 files)
- **docker-compose.yml** - Service orchestration
- **pg-primary.conf** - Database tuning
- **setup-replica.sh** - Replication setup
- **.gitignore** - Version control

### 🚀 Automation (2 files)
- **quick-start.sh** - Automated setup (Bash)
- **quick-start.ps1** - Automated setup (PowerShell)

### 💻 Backend (3 files)
- **backend/server.js** - Express API with security middleware
- **backend/package.json** - Dependencies
- **backend/Dockerfile** - Container image

### 🎨 Frontend (8 files)
- **frontend/src/App.js** - Main React application
- **frontend/src/App.css** - Styling
- **frontend/src/index.js** - Entry point
- **frontend/src/index.css** - Base styles
- **frontend/public/index.html** - HTML template
- **frontend/package.json** - Dependencies
- **frontend/nginx.conf** - Web server config
- **frontend/Dockerfile** - Container image

---

## KEY FILE RELATIONSHIPS

```
┌─────────────────┐
│ docker-compose  │ ──┐
│     .yml        │   │
└─────────────────┘   │
                      ├──► postgres-primary (schema.sql + ssl/)
                      ├──► postgres-replica (ssl/)
                      ├──► backend (server.js + ssl/)
                      └──► frontend (App.js)
                      
┌─────────────────┐
│ generate-ssl-   │ ──► ssl/ (all certificates)
│   certs.sh      │
└─────────────────┘

┌─────────────────┐
│ quick-start.sh  │ ──► Orchestrates entire setup
│ quick-start.ps1 │ ──► (calls docker-compose, generates certs, etc.)
└─────────────────┘

┌─────────────────┐
│   .env.example  │ ──► .env (user creates)
└─────────────────┘       │
                          └──► docker-compose.yml reads
                          
┌─────────────────┐
│   schema.sql    │ ──► Loaded into postgres-primary on startup
└─────────────────┘

┌─────────────────┐
│ backend/        │ ──► Connects to postgres-primary (write)
│  server.js      │ ──► Connects to postgres-replica (read)
└─────────────────┘     └──► Uses ssl/ certificates

┌─────────────────┐
│ frontend/       │ ──► Makes HTTP requests to backend
│  App.js         │ ──► (http://localhost:3001/api/*)
└─────────────────┘
```

---

## QUICK NAVIGATION GUIDE

### Want to...

**Understand the architecture?**
→ Read `README.md` (Architecture Overview section)

**Set up the system quickly?**
→ Run `quick-start.sh` or `quick-start.ps1`

**Understand security measures?**
→ Read `SECURITY_REFUTATIONS.md`

**Modify database schema?**
→ Edit `schema.sql`

**Add new API endpoints?**
→ Edit `backend/server.js`

**Change frontend UI?**
→ Edit `frontend/src/App.js` and `frontend/src/App.css`

**Configure environment?**
→ Copy `.env.example` to `.env` and edit

**Add/remove services?**
→ Edit `docker-compose.yml`

**Regenerate SSL certificates?**
→ Delete `ssl/` folder and run `generate-ssl-certs.sh`

**Check logs?**
→ Run `docker logs <container-name>`

**Access database directly?**
→ `docker exec -it notes_db_primary psql -U notes_admin -d notes_db`

---

## FILE SIZE REFERENCE

| File | Lines | Purpose |
|------|-------|---------|
| schema.sql | 378 | Database schema & security functions |
| server.js | 648 | Backend API & security middleware |
| App.js | 650 | Frontend React application |
| App.css | 600+ | UI styling |
| README.md | 500+ | Setup & usage documentation |
| SECURITY_REFUTATIONS.md | 1200+ | Security analysis & evidence |
| docker-compose.yml | 200+ | Container orchestration |
| **TOTAL** | **~4,200** | Complete system |

---

## EXECUTION ORDER (Startup)

1. **User runs**: `quick-start.sh` or `quick-start.ps1`
2. **Script generates**: `ssl/` certificates (if needed)
3. **Docker starts**: `postgres-primary` (loads `schema.sql`)
4. **Script creates**: Replication user & slot
5. **Docker starts**: `postgres-replica` (connects to primary)
6. **Docker starts**: `backend` (connects to both DBs with SSL)
7. **Docker starts**: `frontend` (serves React app)
8. **User accesses**: http://localhost:3000

---

## PORTS MAPPING

| Service | Internal Port | External Port | Purpose |
|---------|---------------|---------------|---------|
| postgres-primary | 5432 | 5432 | Primary database (read/write) |
| postgres-replica | 5432 | 5433 | Replica database (read-only) |
| backend | 3001 | 3001 | REST API server |
| frontend | 80 | 3000 | Web application |
| nginx (optional) | 80/443 | 80/443 | Reverse proxy (production) |

---

## ENVIRONMENT VARIABLES FLOW

```
.env.example (template)
    │
    ├─► User copies to .env
    │
    └─► docker-compose.yml reads .env
            │
            ├──► postgres-primary (DB_PASSWORD, etc.)
            ├──► postgres-replica (DB_PASSWORD, REPLICATION_PASSWORD)
            ├──► backend (DB_*, SESSION_SECRET, JWT_SECRET, etc.)
            └──► frontend (REACT_APP_API_URL)
```

---

## SECURITY FILES IMPORTANCE

| File | Security Role | Critical? |
|------|---------------|-----------|
| schema.sql | Authorization logic, audit trails | 🔴 CRITICAL |
| server.js | Input validation, authentication, RBAC | 🔴 CRITICAL |
| ssl/* | Encryption keys & certificates | 🔴 CRITICAL |
| .env | Passwords & secrets | 🔴 CRITICAL |
| docker-compose.yml | SSL configuration | 🟡 IMPORTANT |
| App.js | Client-side validation, lock UI | 🟢 SUPPORTING |

---

**Last Updated**: January 4, 2026

**Project Status**: ✅ Complete & Production-Ready
