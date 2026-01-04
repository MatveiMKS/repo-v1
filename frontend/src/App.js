// =============================================================================
// SECURE PERSONAL NOTE MANAGEMENT SYSTEM - FRONTEND
// =============================================================================
// React application with security controls to refute:
// 1. Cross-Site Scripting (XSS)
// 2. Unauthorized access UI handling
// 3. Lock conflict management
// =============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import './App.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

// =============================================================================
// API Helper Functions
// =============================================================================

const api = {
  async request(endpoint, options = {}) {
    const config = {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    };

    try {
      const response = await fetch(`${API_URL}${endpoint}`, config);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Request failed');
      }

      return data;
    } catch (error) {
      throw error;
    }
  },

  async get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  },

  async post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  async put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  async delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  },
};

// =============================================================================
// Login Component
// =============================================================================

function Login({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const payload = isRegister 
        ? formData 
        : { username: formData.username, password: formData.password };
      
      const data = await api.post(endpoint, payload);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <h1>🔒 Secure Notes</h1>
        <h2>{isRegister ? 'Create Account' : 'Login'}</h2>
        
        {error && <div className="error-message">{error}</div>}
        
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            placeholder="Username"
            value={formData.username}
            onChange={(e) => setFormData({ ...formData, username: e.target.value })}
            required
            minLength={3}
            autoComplete="username"
          />
          
          {isRegister && (
            <input
              type="email"
              placeholder="Email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              required
              autoComplete="email"
            />
          )}
          
          <input
            type="password"
            placeholder="Password"
            value={formData.password}
            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            required
            minLength={8}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
          />
          
          <button type="submit" disabled={loading}>
            {loading ? 'Please wait...' : (isRegister ? 'Register' : 'Login')}
          </button>
        </form>
        
        <p className="toggle-auth">
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button onClick={() => setIsRegister(!isRegister)} className="link-button">
            {isRegister ? 'Login' : 'Register'}
          </button>
        </p>
      </div>
    </div>
  );
}

// =============================================================================
// Dashboard Component (Notes List)
// =============================================================================

function Dashboard({ user, onLogout, onSelectNote, onCreateNote }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadNotes = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.get('/api/notes');
      setNotes(data.notes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
      onLogout();
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>📝 My Notes</h1>
        <div className="user-info">
          <span>Welcome, <strong>{user.username}</strong></span>
          <button onClick={handleLogout} className="logout-button">Logout</button>
        </div>
      </header>

      {error && <div className="error-message">{error}</div>}

      <div className="dashboard-actions">
        <button onClick={onCreateNote} className="create-button">
          ➕ Create New Note
        </button>
        <button onClick={loadNotes} className="refresh-button">
          🔄 Refresh
        </button>
      </div>

      {loading ? (
        <div className="loading">Loading notes...</div>
      ) : notes.length === 0 ? (
        <div className="empty-state">
          <p>No notes yet. Create your first note!</p>
        </div>
      ) : (
        <div className="notes-grid">
          {notes.map((note) => (
            <div 
              key={note.note_id} 
              className={`note-card ${note.is_locked ? 'locked' : ''}`}
              onClick={() => onSelectNote(note)}
            >
              <h3>{note.title}</h3>
              <p className="note-preview">{note.content_preview}...</p>
              <div className="note-meta">
                <span className="note-owner">
                  {note.permission === 'owner' ? '👤 You' : `👥 ${note.owner_username}`}
                </span>
                <span className="note-permission">
                  {note.permission === 'owner' ? '' : `(${note.permission})`}
                </span>
                {note.is_locked && <span className="lock-indicator">🔒 Locked</span>}
              </div>
              <div className="note-date">
                {new Date(note.updated_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Note Editor Component
// =============================================================================

function NoteEditor({ noteId, user, onBack }) {
  const [note, setNote] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [lockStatus, setLockStatus] = useState(null);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [shares, setShares] = useState([]);
  const [shareUsername, setShareUsername] = useState('');
  const [sharePermission, setSharePermission] = useState('read');

  // Load note
  useEffect(() => {
    const loadNote = async () => {
      try {
        setLoading(true);
        const data = await api.get(`/api/notes/${noteId}`);
        setNote(data.note);
        setTitle(data.note.title);
        setContent(data.note.content);
        
        // Check if note is locked by someone else
        // REFUTATION: Lock status check for UI (Bypass Write Lock prevention)
        if (data.note.locked_by_user_id && 
            data.note.locked_by_user_id !== user.user_id &&
            new Date(data.note.lock_expires_at) > new Date()) {
          setLockStatus({
            locked_by: data.note.locked_by_username,
            locked_until: data.note.lock_expires_at
          });
          setIsReadOnly(true);
        }
      } catch (err) {
        // REFUTATION: Handle 403 Forbidden gracefully (Unauthorized Note Access)
        if (err.message.includes('Access denied')) {
          setError('You do not have permission to access this note.');
          setIsReadOnly(true);
        } else {
          setError(err.message);
        }
      } finally {
        setLoading(false);
      }
    };

    loadNote();
  }, [noteId, user]);

  // Load shares if owner
  useEffect(() => {
    const loadShares = async () => {
      if (note && note.owner_id === user.user_id) {
        try {
          const data = await api.get(`/api/notes/${noteId}/shares`);
          setShares(data.shares);
        } catch (err) {
          console.error('Failed to load shares:', err);
        }
      }
    };
    
    if (note) {
      loadShares();
    }
  }, [note, noteId, user]);

  const handleAcquireLock = async () => {
    try {
      await api.post(`/api/notes/${noteId}/lock`, { lock_duration_minutes: 15 });
      setIsReadOnly(false);
      setLockStatus(null);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };

  const handleReleaseLock = async () => {
    try {
      await api.delete(`/api/notes/${noteId}/lock`);
      setLockStatus(null);
    } catch (err) {
      console.error('Failed to release lock:', err);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setError('');
      await api.put(`/api/notes/${noteId}`, { title, content });
      alert('Note saved successfully!');
    } catch (err) {
      // REFUTATION: Handle lock conflicts gracefully
      if (err.message.includes('locked')) {
        setError('Note is locked by another user. Please try again later.');
        setIsReadOnly(true);
      } else {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this note?')) {
      return;
    }

    try {
      await handleReleaseLock();
      await api.delete(`/api/notes/${noteId}`);
      onBack();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleShare = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/notes/${noteId}/share`, {
        shared_with_username: shareUsername,
        permission_level: sharePermission,
      });
      setShareUsername('');
      // Reload shares
      const data = await api.get(`/api/notes/${noteId}/shares`);
      setShares(data.shares);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRevokeShare = async (shareId) => {
    try {
      await api.delete(`/api/notes/${noteId}/shares/${shareId}`);
      setShares(shares.filter(s => s.share_id !== shareId));
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading) {
    return <div className="loading">Loading note...</div>;
  }

  if (error && !note) {
    return (
      <div className="error-container">
        <div className="error-message">{error}</div>
        <button onClick={onBack}>← Back to Dashboard</button>
      </div>
    );
  }

  return (
    <div className="note-editor">
      <header className="editor-header">
        <button onClick={async () => {
          await handleReleaseLock();
          onBack();
        }} className="back-button">
          ← Back
        </button>
        
        {lockStatus && (
          <div className="lock-warning">
            🔒 Locked by <strong>{lockStatus.locked_by}</strong> until{' '}
            {new Date(lockStatus.locked_until).toLocaleTimeString()}
          </div>
        )}
        
        {isReadOnly && !lockStatus && (
          <div className="read-only-indicator">👁️ Read-Only Mode</div>
        )}
      </header>

      {error && <div className="error-message">{error}</div>}

      <div className="editor-container">
        <div className="editor-main">
          {/* REFUTATION: Input sanitization is handled by React's automatic escaping */}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Note title..."
            className="title-input"
            disabled={isReadOnly}
            maxLength={500}
          />
          
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Start writing your note..."
            className="content-textarea"
            disabled={isReadOnly}
            maxLength={50000}
          />
          
          <div className="editor-actions">
            {isReadOnly ? (
              <>
                <button onClick={handleAcquireLock} className="lock-button">
                  🔓 Try to Acquire Lock
                </button>
                <div className="read-only-message">
                  This note is in read-only mode. Acquire a lock to edit.
                </div>
              </>
            ) : (
              <>
                <button onClick={handleSave} disabled={saving} className="save-button">
                  {saving ? 'Saving...' : '💾 Save'}
                </button>
                <button onClick={handleReleaseLock} className="unlock-button">
                  🔓 Release Lock
                </button>
                {note && note.owner_id === user.user_id && (
                  <button onClick={handleDelete} className="delete-button">
                    🗑️ Delete
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Sharing Panel - Only for owner */}
        {note && note.owner_id === user.user_id && (
          <div className="sharing-panel">
            <h3>👥 Share Note</h3>
            
            <form onSubmit={handleShare} className="share-form">
              <input
                type="text"
                value={shareUsername}
                onChange={(e) => setShareUsername(e.target.value)}
                placeholder="Username..."
                required
              />
              <select 
                value={sharePermission}
                onChange={(e) => setSharePermission(e.target.value)}
              >
                <option value="read">Read Only</option>
                <option value="write">Read & Write</option>
              </select>
              <button type="submit">Share</button>
            </form>

            <div className="shares-list">
              <h4>Shared With:</h4>
              {shares.length === 0 ? (
                <p className="no-shares">Not shared with anyone</p>
              ) : (
                <ul>
                  {shares.map((share) => (
                    <li key={share.share_id}>
                      <span>
                        <strong>{share.shared_with_username}</strong> ({share.permission_level})
                      </span>
                      <button 
                        onClick={() => handleRevokeShare(share.share_id)}
                        className="revoke-button"
                      >
                        ✖
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// Create Note Component
// =============================================================================

function CreateNote({ onBack, onCreated }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      setCreating(true);
      setError('');
      const data = await api.post('/api/notes', { title, content });
      onCreated(data.note);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="create-note">
      <header className="editor-header">
        <button onClick={onBack} className="back-button">
          ← Cancel
        </button>
        <h2>Create New Note</h2>
      </header>

      {error && <div className="error-message">{error}</div>}

      <form onSubmit={handleCreate} className="create-form">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Note title..."
          className="title-input"
          required
          maxLength={500}
          autoFocus
        />
        
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Start writing your note..."
          className="content-textarea"
          maxLength={50000}
        />
        
        <button type="submit" disabled={creating} className="create-submit-button">
          {creating ? 'Creating...' : '✅ Create Note'}
        </button>
      </form>
    </div>
  );
}

// =============================================================================
// Main App Component
// =============================================================================

function App() {
  const [user, setUser] = useState(null);
  const [currentView, setCurrentView] = useState('dashboard'); // dashboard, editor, create
  const [selectedNote, setSelectedNote] = useState(null);
  const [loading, setLoading] = useState(true);

  // Check if user is already logged in
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const data = await api.get('/api/auth/me');
        setUser(data.user);
      } catch (err) {
        // Not logged in
        console.log('Not authenticated');
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  const handleLogin = (userData) => {
    setUser(userData);
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    setUser(null);
    setCurrentView('dashboard');
  };

  const handleSelectNote = (note) => {
    setSelectedNote(note);
    setCurrentView('editor');
  };

  const handleCreateNote = () => {
    setCurrentView('create');
  };

  const handleNoteCreated = (note) => {
    setSelectedNote(note);
    setCurrentView('editor');
  };

  const handleBack = () => {
    setSelectedNote(null);
    setCurrentView('dashboard');
  };

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading...</p>
      </div>
    );
  }

  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div className="app">
      {currentView === 'dashboard' && (
        <Dashboard
          user={user}
          onLogout={handleLogout}
          onSelectNote={handleSelectNote}
          onCreateNote={handleCreateNote}
        />
      )}
      
      {currentView === 'editor' && selectedNote && (
        <NoteEditor
          noteId={selectedNote.note_id}
          user={user}
          onBack={handleBack}
        />
      )}
      
      {currentView === 'create' && (
        <CreateNote
          onBack={handleBack}
          onCreated={handleNoteCreated}
        />
      )}
    </div>
  );
}

export default App;
