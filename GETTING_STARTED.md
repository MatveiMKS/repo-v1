# 🚀 GETTING STARTED CHECKLIST

Use this checklist to get your Secure Personal Note Management System up and running!

---

## ✅ PRE-LAUNCH CHECKLIST

### 📋 Prerequisites

- [ ] **Docker Desktop Installed**
  - Download: https://www.docker.com/products/docker-desktop
  - Verify: `docker --version` and `docker-compose --version`

- [ ] **Git Bash or WSL** (for Windows users)
  - Needed to run shell scripts
  - Alternative: Use PowerShell version of scripts

- [ ] **OpenSSL** (for SSL certificate generation)
  - Usually included with Git Bash
  - Verify: `openssl version`

- [ ] **Text Editor** (VSCode recommended)
  - For editing `.env` file

---

## 🔧 SETUP STEPS

### Step 1: Initial Configuration ⚙️

- [ ] Navigate to project directory
  ```bash
  cd "d:\Cybersec\repo v1"
  ```

- [ ] Copy environment template
  ```bash
  cp .env.example .env
  ```

- [ ] **IMPORTANT**: Edit `.env` file and change passwords
  - [ ] Change `DB_PASSWORD`
  - [ ] Change `REPLICATION_PASSWORD`
  - [ ] Change `SESSION_SECRET`
  - [ ] Change `JWT_SECRET`
  
  **⚠️ DO NOT use default passwords in production!**

### Step 2: SSL Certificate Generation 🔐

- [ ] Run certificate generation script
  
  **Option A - Git Bash / WSL (Recommended)**:
  ```bash
  bash generate-ssl-certs.sh
  ```
  
  **Option B - PowerShell** (if OpenSSL is in PATH):
  ```powershell
  wsl bash generate-ssl-certs.sh
  ```

- [ ] Verify certificates were created
  - [ ] Check `ssl/` directory exists
  - [ ] Check `ssl/ca.crt` exists
  - [ ] Check `ssl/server.crt` exists
  - [ ] Check `ssl/client.crt` exists

### Step 3: Launch System 🚀

- [ ] Run quick-start script
  
  **Option A - Bash**:
  ```bash
  bash quick-start.sh
  ```
  
  **Option B - PowerShell**:
  ```powershell
  .\quick-start.ps1
  ```

- [ ] Wait for services to start (~30-60 seconds)

- [ ] Verify all containers are running
  ```bash
  docker ps
  ```
  
  You should see:
  - [ ] `notes_db_primary` (healthy)
  - [ ] `notes_db_replica` (healthy)
  - [ ] `notes_backend` (healthy)
  - [ ] `notes_frontend` (healthy)

### Step 4: Verify Database Replication 🗄️

- [ ] Check replication status
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db -c "SELECT application_name, state, sync_state FROM pg_stat_replication;"
  ```
  
  Expected output:
  ```
   application_name | state     | sync_state
  ------------------+-----------+------------
   walreceiver      | streaming | async
  ```

- [ ] Test replication by creating a note
  - [ ] Login to frontend
  - [ ] Create a test note
  - [ ] Check it exists on replica:
    ```bash
    docker exec -it notes_db_replica psql -U notes_admin -d notes_db -c "SELECT COUNT(*) FROM notes;"
    ```

### Step 5: Access Application 🌐

- [ ] Open frontend in browser
  - URL: http://localhost:3000
  
- [ ] Test login with default account
  - Username: `alice`
  - Password: `password123`
  
- [ ] Check backend API health
  - URL: http://localhost:3001/health
  - Expected: `{"status":"healthy","timestamp":"..."}`

---

## ✅ FUNCTIONAL VERIFICATION

### Test Authentication 🔑

- [ ] **Register new user**
  - Click "Register"
  - Enter username, email, password
  - Should redirect to dashboard

- [ ] **Login**
  - Enter credentials
  - Should show dashboard with notes

- [ ] **Logout**
  - Click logout button
  - Should return to login screen

### Test Note Operations 📝

- [ ] **Create note**
  - Click "Create New Note"
  - Enter title and content
  - Click "Create Note"
  - Note should appear in dashboard

- [ ] **View note**
  - Click on a note card
  - Should open editor

- [ ] **Edit note**
  - Make changes to title or content
  - Click "Save"
  - Changes should persist

- [ ] **Delete note** (owner only)
  - Open a note you own
  - Click "Delete"
  - Confirm deletion
  - Note should disappear

### Test Lock System 🔒

- [ ] **Acquire lock**
  - Open a note
  - Lock should be acquired automatically
  - Or click "Acquire Lock" if in read-only mode

- [ ] **Test lock conflict** (requires 2 browser windows)
  - Window 1: Login as `alice`, open a note
  - Window 2: Login as `alice` (incognito/another browser)
  - Window 2: Try to open same note
  - Expected: Note opens in read-only mode with lock indicator

- [ ] **Release lock**
  - Click "Release Lock"
  - Lock should be released

- [ ] **Lock expiration**
  - Acquire lock (default: 15 minutes)
  - Wait 15 minutes (or modify lock duration in code for faster testing)
  - Lock should expire and become available

### Test Sharing 👥

- [ ] **Share note with another user**
  - Open a note (as owner)
  - In sharing panel, enter username (e.g., `bob`)
  - Select permission level (read/write)
  - Click "Share"
  - Should show in shares list

- [ ] **Verify shared access**
  - Logout and login as `bob`
  - Note should appear in bob's dashboard
  - If read-only: Can view but not edit
  - If write: Can view and edit

- [ ] **Revoke share**
  - Login as note owner
  - Open note
  - Click X next to shared user
  - Share should be removed

---

## 🔒 SECURITY VERIFICATION

### Test SQL Injection Prevention 🛡️

- [ ] Attempt login with SQL injection
  ```bash
  curl -X POST http://localhost:3001/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"admin'\'' OR '\''1'\''='\''1","password":"anything"}'
  ```
  - Expected: `401 Unauthorized` (not logged in)

- [ ] Try to inject in note title
  - Create note with title: `'; DROP TABLE notes; --`
  - Note should be created safely (no SQL executed)

### Test Unauthorized Access Prevention 🚫

- [ ] Login as `alice`
- [ ] Get a note ID that belongs to `bob` (via database or API)
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db \
    -c "SELECT note_id, owner_id FROM notes WHERE owner_id != (SELECT user_id FROM users WHERE username='alice') LIMIT 1;"
  ```
- [ ] Try to access bob's note as alice
  ```bash
  curl http://localhost:3001/api/notes/[bobs_note_id] -b cookies.txt
  ```
  - Expected: `403 Forbidden`

### Test SSL/TLS Encryption 🔐

- [ ] Verify backend connects to database with SSL
  ```bash
  docker logs notes_backend 2>&1 | grep -i ssl
  ```
  - Should show SSL connection messages

- [ ] Check PostgreSQL SSL status
  ```bash
  docker exec notes_db_primary psql -U notes_admin -d notes_db -c "SHOW ssl;"
  ```
  - Expected: `on`

- [ ] Verify replication uses SSL
  ```bash
  docker exec notes_db_primary psql -U notes_admin -d notes_db \
    -c "SELECT ssl_cipher FROM pg_stat_ssl WHERE pid IN (SELECT pid FROM pg_stat_replication);"
  ```
  - Should show cipher name (e.g., `ECDHE-RSA-AES256-GCM-SHA384`)

---

## 📊 MONITORING & LOGS

### Check Logs 📜

- [ ] Backend logs
  ```bash
  docker logs notes_backend
  # or for live logs:
  docker logs -f notes_backend
  ```

- [ ] Database logs
  ```bash
  docker logs notes_db_primary
  docker logs notes_db_replica
  ```

- [ ] Frontend logs
  ```bash
  docker logs notes_frontend
  ```

### Check Audit Trail 🔍

- [ ] View audit log in database
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db
  ```
  ```sql
  SELECT 
    created_at,
    action,
    resource_type,
    user_id,
    ip_address
  FROM audit_log
  ORDER BY created_at DESC
  LIMIT 10;
  ```

- [ ] Verify critical actions are logged:
  - [ ] LOGIN_SUCCESS / LOGIN_FAILED
  - [ ] CREATE, UPDATE, DELETE (notes)
  - [ ] LOCK, UNLOCK
  - [ ] SHARE, REVOKE_SHARE
  - [ ] UNAUTHORIZED_ACCESS_ATTEMPT

---

## 🐛 TROUBLESHOOTING

### Services Won't Start

- [ ] Check Docker is running
  ```bash
  docker info
  ```

- [ ] Check ports are available (not used by other apps)
  - Port 5432 (PostgreSQL primary)
  - Port 5433 (PostgreSQL replica)
  - Port 3001 (Backend)
  - Port 3000 (Frontend)

- [ ] Restart Docker Desktop

- [ ] Clean restart
  ```bash
  docker-compose down -v
  docker-compose up -d
  ```

### Replication Not Working

- [ ] Check replication user exists
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db \
    -c "\du replicator"
  ```

- [ ] Check replication slot exists
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db \
    -c "SELECT * FROM pg_replication_slots;"
  ```

- [ ] Check pg_hba.conf allows replication
  ```bash
  docker exec -it notes_db_primary cat /var/lib/postgresql/data/pg_hba.conf | grep replication
  ```

- [ ] Manually add replication entry if missing
  ```bash
  docker exec -it notes_db_primary bash -c \
    "echo 'host replication replicator all md5' >> /var/lib/postgresql/data/pg_hba.conf"
  docker-compose restart postgres-primary
  ```

### Frontend Can't Connect to Backend

- [ ] Check CORS settings in backend
  ```bash
  docker exec notes_backend env | grep CORS
  ```

- [ ] Check backend is responding
  ```bash
  curl http://localhost:3001/health
  ```

- [ ] Check frontend environment
  - In browser console (F12), check `API_URL`

- [ ] Verify containers are on same network
  ```bash
  docker network inspect repo_v1_notes_network
  ```

### Database Connection Issues

- [ ] Check database is ready
  ```bash
  docker exec notes_db_primary pg_isready -U notes_admin
  ```

- [ ] Check database credentials in .env match

- [ ] Check SSL certificates exist
  ```bash
  ls -la ssl/
  ```

- [ ] Test connection manually
  ```bash
  docker exec -it notes_db_primary psql -U notes_admin -d notes_db -c "SELECT 1;"
  ```

---

## 📚 NEXT STEPS

After successful verification:

### Development

- [ ] Read through `backend/server.js` to understand API structure
- [ ] Review `frontend/src/App.js` to understand UI components
- [ ] Examine `schema.sql` to understand database schema

### Security Review

- [ ] Read `SECURITY_REFUTATIONS.md` for security details
- [ ] Review code comments explaining security measures
- [ ] Test each abuse case prevention

### Customization

- [ ] Modify UI colors in `frontend/src/App.css`
- [ ] Add new note fields (tags, categories, etc.)
- [ ] Implement note search functionality
- [ ] Add note export/import features

### Production Preparation

- [ ] Review production checklist in `README.md`
- [ ] Use real SSL certificates (Let's Encrypt)
- [ ] Enable HTTPS on frontend
- [ ] Set up automated backups
- [ ] Configure monitoring

---

## ✅ SUCCESS CRITERIA

Your system is fully operational when:

- ✅ All 4 containers are running and healthy
- ✅ Database replication is active and syncing
- ✅ Frontend loads at http://localhost:3000
- ✅ Can register and login
- ✅ Can create, read, update, delete notes
- ✅ Lock system prevents concurrent edits
- ✅ Sharing works between users
- ✅ SQL injection attempts are blocked
- ✅ Unauthorized access is denied
- ✅ All actions are logged in audit_log

---

## 📞 HELP & DOCUMENTATION

- **Setup Issues**: See `README.md` → Troubleshooting section
- **Security Questions**: See `SECURITY_REFUTATIONS.md`
- **File Overview**: See `FILE_STRUCTURE.md`
- **API Reference**: See `README.md` → API Endpoints section
- **Architecture**: See `PROJECT_SUMMARY.md`

---

## 🎓 LEARNING PATH

Recommended order for understanding the system:

1. [ ] Read `PROJECT_SUMMARY.md` - Get overview
2. [ ] Run quick-start script - See it work
3. [ ] Read `README.md` - Understand architecture
4. [ ] Review `schema.sql` - Understand data model
5. [ ] Review `backend/server.js` - Understand API
6. [ ] Review `frontend/src/App.js` - Understand UI
7. [ ] Read `SECURITY_REFUTATIONS.md` - Understand security
8. [ ] Test abuse case preventions - Verify security
9. [ ] Experiment with modifications - Learn by doing

---

**Last Updated**: January 4, 2026

**System Version**: 1.0.0

**Status**: ✅ Production Ready

---

Good luck with your secure note management system! 🚀🔒
