const jwt = require('jsonwebtoken');
const db = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'msbt-super-secure-jwt-key-2026';

// Short-lived per-process auth status/permission cache to avoid redundant Supabase RTTs
// during parallel page-load bursts, immediately invalidated on user updates/suspensions.
const AUTH_CACHE_TTL_MS = 2500;
const authUserCache = new Map();

function invalidateUserAuthCache(userId) {
  if (userId) authUserCache.delete(String(userId));
  else authUserCache.clear();
}

async function getVerifiedUserRecord(userId) {
  const key = String(userId);
  const now = Date.now();
  const cached = authUserCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.record;
  }

  const record = await db.get('SELECT status, permissions FROM users WHERE id = ?', [userId]);
  if (authUserCache.size > 250) {
    authUserCache.clear();
  }
  authUserCache.set(key, { record: record || null, expiresAt: now + AUTH_CACHE_TTL_MS });
  return record || null;
}

/**
 * Middleware: Verify user JWT token on protected endpoints
 */
async function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer <Token>
  
  if (!token) {
    return res.status(401).json({ error: 'Access Denied: No Token Provided' });
  }

  let verified;
  try {
    verified = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(403).json({ error: 'Access Denied: Invalid or Expired Token' });
  }

  try {
    // Fetch both status & permissions in a single query so requirePermission needs zero extra DB trips
    const user = await getVerifiedUserRecord(verified.id);
    if (!user) {
      return res.status(401).json({ error: 'Access Denied: User no longer exists' });
    }
    if (user.status === 'suspended') {
      return res.status(403).json({ error: 'Access Denied: Your account has been suspended' });
    }

    req.user = verified; // { id, username, role, name }
    req.userPermissionsRaw = user.permissions || null;
    next();
  } catch (dbErr) {
    console.error('❌ [Auth Middleware] DB lookup error during token verification:', dbErr.message);
    res.status(503).json({ error: 'Database temporarily unavailable. Please retry in a moment.' });
  }
}

/**
 * Middleware: Enforce Role-Based Access Control (RBAC)
 * @param {Array<string>} allowedRoles - Roles permitted to execute action
 */
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(401).json({ error: 'Access Denied: User role missing' });
    }
    
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ 
        error: `Access Denied: Role '${req.user.role}' does not have sufficient permissions.` 
      });
    }
    
    next();
  };
}

/**
 * Middleware: Enforce Granular Module Permissions
 * Owner bypasses all permission checks.
 * @param {string} moduleName - Module ID (e.g. 'customers', 'entries')
 * @param {string} action - Action (e.g. 'view', 'create', 'edit')
 */
function requirePermission(moduleName, action) {
  return async (req, res, next) => {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ error: 'Access Denied: User missing' });
    }

    if (req.user.role === 'Owner') {
      return next(); // Owner bypasses all granular permissions
    }

    try {
      // Reuse permissions loaded during verifyToken (zero second DB query!)
      let rawPerms = req.userPermissionsRaw;
      if (rawPerms === undefined) {
        const user = await getVerifiedUserRecord(req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });
        rawPerms = user.permissions;
      }

      let perms = {};
      if (rawPerms) {
        try { perms = typeof rawPerms === 'string' ? JSON.parse(rawPerms) : rawPerms; } catch (e) {}
      }

      const modPerms = perms[moduleName] || [];
      if (!modPerms.includes(action)) {
        return res.status(403).json({ 
          error: `Access Denied: Missing '${action}' permission for '${moduleName}'` 
        });
      }

      next();
    } catch (err) {
      res.status(500).json({ error: 'Server error checking permissions' });
    }
  };
}

module.exports = {
  verifyToken,
  requireRole,
  requirePermission,
  invalidateUserAuthCache,
  JWT_SECRET
};
