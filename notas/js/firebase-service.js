/**
 * UniNotas — Firebase Modular Web SDK Service (Auth + Cloud Firestore)
 * Compatible directly with GitHub Pages (zero build step via official gstatic CDN).
 */
import { initializeApp, deleteApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  applyActionCode,
  signOut as fbSignOut
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  where,
  orderBy,
  getDocs,
  onSnapshot,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const ADMIN_EMAIL = String(window.UNINOTAS_ADMIN_EMAIL || 'oriolsanbar@gmail.com').trim().toLowerCase();
const MAX_CLOUD_JSON_CHARS = 490000;
const ACCESS_REQ_COOLDOWN_KEY = 'uninotas_req_cooldown_v1';
const BUG_REPORT_COOLDOWN_KEY = 'uninotas_bug_cooldown_v1';

function safeJsonParse(raw) {
  return JSON.parse(raw, function (key, value) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

function checkCooldown(storageKey, cooldownMs, friendlyMsg) {
  try {
    const prev = Number(localStorage.getItem(storageKey) || 0);
    if (prev && (Date.now() - prev) < cooldownMs) {
      const waitSec = Math.ceil((cooldownMs - (Date.now() - prev)) / 1000);
      throw new Error(friendlyMsg + ' (' + waitSec + 's)');
    }
  } catch (e) {
    if (e && e.message && e.message.indexOf(friendlyMsg) === 0) throw e;
  }
}

function markCooldown(storageKey) {
  try { localStorage.setItem(storageKey, String(Date.now())); } catch (e) {}
}

function isConfigReady(cfg) {
  return Boolean(cfg && cfg.apiKey && cfg.projectId && cfg.appId && cfg.authDomain);
}

function mapAuthError(err) {
  const code = (err && err.code) || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.';
    case 'auth/network-request-failed':
      return 'Error de conexión. Comprueba tu acceso a internet.';
    case 'auth/operation-not-allowed':
      return 'El inicio de sesión con correo y contraseña aún no está activado en Firebase.';
    case 'auth/expired-action-code':
      return 'Este enlace ha caducado. Pide al administrador que te reenvíe el correo o usa "¿Olvidaste tu contraseña?".';
    case 'auth/invalid-action-code':
      return 'Este enlace ya fue utilizado o no es válido.';
    default:
      return (err && err.message) ? err.message : 'Error de autenticación inesperado.';
  }
}

let app = null;
let auth = null;
let db = null;
let profileUnsub = null;
let currentUser = null;
let currentProfile = null;
let authStateCallback = null;
let initialized = false;
let pendingRegistrationMeta = null;
let inFlightProfilePromise = null;
let inFlightProfileUid = null;
let actionHandlerActive = false;

function stopProfileListener() {
  if (profileUnsub) {
    try { profileUnsub(); } catch (e) {}
    profileUnsub = null;
  }
}

function isBootstrapAdminUser(user) {
  return Boolean(
    user &&
    user.email &&
    user.email.trim().toLowerCase() === ADMIN_EMAIL &&
    user.emailVerified === true
  );
}

function isNetworkOrOfflineError(err) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code = String((err && err.code) || '').toLowerCase();
  const msg = String((err && err.message) || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    code === 'auth/network-request-failed' ||
    msg.indexOf('offline') !== -1 ||
    msg.indexOf('network') !== -1 ||
    msg.indexOf('failed to get document because the client is offline') !== -1 ||
    msg.indexOf('failed to fetch') !== -1
  );
}

function generateStrongRandomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*_-';
  const bytes = new Uint8Array(32);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

async function sendPasswordSetupEmail(authInstance, email) {
  const continueUrl = window.location.origin + window.location.pathname;
  try {
    await sendPasswordResetEmail(authInstance, email, { url: continueUrl });
  } catch (err) {
    const code = (err && err.code) || '';
    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri' || code === 'auth/missing-continue-uri') {
      await sendPasswordResetEmail(authInstance, email);
    } else {
      throw err;
    }
  }
}

async function ensureUserProfileDoc(user, extra) {
  if (inFlightProfilePromise && inFlightProfileUid === user.uid) {
    return inFlightProfilePromise;
  }
  inFlightProfileUid = user.uid;
  inFlightProfilePromise = (async function () {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDocFromServer(userRef);
    const isBootAdmin = isBootstrapAdminUser(user);
    const userEmailLower = (user.email || '').trim().toLowerCase();
    const pendingMeta = (pendingRegistrationMeta && pendingRegistrationMeta.email === userEmailLower)
      ? pendingRegistrationMeta
      : null;
    const meta = extra || pendingMeta || null;

    if (!snap.exists()) {
      let reqData = null;
      if (!isBootAdmin && userEmailLower && user.emailVerified === true) {
        try {
          const reqSnap = await getDocFromServer(doc(db, 'accessRequests', userEmailLower));
          if (reqSnap.exists()) reqData = reqSnap.data();
        } catch (e) {}
      }
      const isPreApproved = Boolean(reqData && reqData.status === 'approved' && user.emailVerified === true);
      if (!isBootAdmin && !isPreApproved) {
        const err = new Error('Tu cuenta aún no ha sido aprobada por el administrador.');
        err.code = 'uninotas/not-approved';
        throw err;
      }
      const rawName = (meta && meta.displayName) || (reqData && reqData.displayName) || user.displayName || (user.email ? user.email.split('@')[0] : 'Estudiante');
      const displayName = String(rawName).trim().slice(0, 80) || 'Estudiante';
      const reason = (meta && meta.reason)
        ? String(meta.reason).trim().slice(0, 300)
        : ((reqData && reqData.reason) ? String(reqData.reason).trim().slice(0, 300) : '');
      const payload = {
        uid: user.uid,
        email: user.email || '',
        displayName: displayName,
        reason: reason,
        role: isBootAdmin ? 'admin' : 'user',
        status: (isBootAdmin || isPreApproved) ? 'approved' : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
        summary: { quartersCount: 0, subjectsCount: 0, approvedCredits: 0 }
      };
      await setDoc(userRef, payload);
      if (isPreApproved && !user.displayName && displayName) {
        try { await updateProfile(user, { displayName: displayName }); } catch (e) {}
      }
      if (pendingMeta) pendingRegistrationMeta = null;
      return Object.assign({}, payload, { createdAt: new Date(), updatedAt: new Date() });
    }

    if (pendingMeta) pendingRegistrationMeta = null;
    const data = snap.data();
    // Auto-promote bootstrap admin once their email is verified
    if (isBootAdmin && (data.role !== 'admin' || data.status !== 'approved')) {
      await updateDoc(userRef, {
        role: 'admin',
        status: 'approved',
        updatedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp()
      });
      return Object.assign({}, data, { role: 'admin', status: 'approved' });
    }

    return data;
  })();

  try {
    return await inFlightProfilePromise;
  } finally {
    inFlightProfilePromise = null;
    inFlightProfileUid = null;
  }
}

function parseCloudDataSnap(snap) {
  if (!snap || !snap.exists()) return null;
  const docData = snap.data();
  let parsed = null;
  try {
    parsed = safeJsonParse(docData.dataJson);
    if (!parsed || !Array.isArray(parsed.quarters) || !parsed.settings) {
      return { corrupted: true, rawError: 'Estructura de datos inválida en la nube.' };
    }
  } catch (e) {
    console.warn('Invalid cloud JSON payload:', e);
    return { corrupted: true, rawError: e.message || 'JSON corrupto en la nube.' };
  }
  return {
    state: parsed,
    theme: docData.theme || null,
    updatedAt: docData.updatedAt || null
  };
}

async function loadCloudUserData(uid) {
  const dataRef = doc(db, 'userData', uid);
  const snap = await getDocFromServer(dataRef);
  return parseCloudDataSnap(snap);
}

function attachUserSession(user) {
  stopProfileListener();
  currentUser = user;

  const isAdminEmail = Boolean(user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL);

  // Admin account must verify email once so Firestore rules can trust email_verified == true
  if (isAdminEmail && !user.emailVerified) {
    currentProfile = {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName || 'Admin',
      role: 'admin',
      status: 'verify_admin_email'
    };
    if (authStateCallback) {
      authStateCallback({ phase: 'verify_admin_email', user: user, profile: currentProfile, cloudData: null });
    }
    return;
  }

  const userRef = doc(db, 'users', user.uid);
  const dataRef = doc(db, 'userData', user.uid);

  // Fast-path: fetch user profile and academic workspace in ONE parallel round-trip from server
  const dataPromise = getDocFromServer(dataRef).catch(function (err) {
    return { _err: err };
  });

  getDocFromServer(userRef)
    .then(async function (userSnap) {
      let profile = null;
      let loadedCloudForSession = false;

      if (!userSnap.exists()) {
        // First-time login: create/verify profile doc (bootstrap admin or pre-approved invite)
        profile = await ensureUserProfileDoc(user);
      } else {
        profile = userSnap.data();
        const isBootAdmin = isBootstrapAdminUser(user);
        if (isBootAdmin && (profile.role !== 'admin' || profile.status !== 'approved')) {
          await updateDoc(userRef, {
            role: 'admin',
            status: 'approved',
            updatedAt: serverTimestamp(),
            lastSeenAt: serverTimestamp()
          });
          profile = Object.assign({}, profile, { role: 'admin', status: 'approved' });
        }
      }

      currentProfile = profile;
      const approved = profile.role === 'admin' || profile.status === 'approved';

      if (approved) {
        let cloudData = null;
        const specData = await dataPromise;
        if (specData && !specData._err) {
          cloudData = parseCloudDataSnap(specData);
        } else if (!userSnap.exists()) {
          // Brand new profile was just created; safe to read userData once now
          try {
            cloudData = await loadCloudUserData(user.uid);
          } catch (e) {
            cloudData = null;
          }
        } else if (specData && specData._err) {
          throw specData._err;
        }
        loadedCloudForSession = true;
        if (authStateCallback) {
          authStateCallback({ phase: 'approved', user: user, profile: profile, cloudData: cloudData });
        }
      } else {
        const phase = profile.status === 'rejected'
          ? 'rejected'
          : (profile.status === 'banned' ? 'banned' : 'pending');
        if (authStateCallback) {
          authStateCallback({ phase: phase, user: user, profile: profile, cloudData: null });
        }
      }

      // Attach live background listener for instant approval/ban/profile updates (does not block initial render!)
      let firstSnapshot = true;
      profileUnsub = onSnapshot(
        userRef,
        async function (snap) {
          if (firstSnapshot) {
            firstSnapshot = false;
            return;
          }
          if (!snap.exists()) {
            currentProfile = { uid: user.uid, email: user.email, role: 'user', status: 'banned' };
            if (authStateCallback) {
              authStateCallback({ phase: 'banned', user: user, profile: currentProfile, cloudData: null });
            }
            return;
          }

          const liveProfile = snap.data();
          currentProfile = liveProfile;
          const liveApproved = liveProfile.role === 'admin' || liveProfile.status === 'approved';

          if (!liveApproved) {
            loadedCloudForSession = false;
            const livePhase = liveProfile.status === 'rejected'
              ? 'rejected'
              : (liveProfile.status === 'banned' ? 'banned' : 'pending');
            if (authStateCallback) {
              authStateCallback({ phase: livePhase, user: user, profile: liveProfile, cloudData: null });
            }
            return;
          }

          if (!loadedCloudForSession) {
            loadedCloudForSession = true;
            try {
              const cloudData = await loadCloudUserData(user.uid);
              if (authStateCallback) {
                authStateCallback({ phase: 'approved', user: user, profile: liveProfile, cloudData: cloudData });
              }
            } catch (err) {
              console.error('Error loading userData from Firestore:', err);
              if (authStateCallback) {
                authStateCallback({
                  phase: isNetworkOrOfflineError(err) ? 'offline_error' : 'error',
                  user: user,
                  profile: liveProfile,
                  error: err.message || 'No se pudieron cargar tus datos de la nube.'
                });
              }
            }
          } else if (authStateCallback) {
            authStateCallback({ phase: 'profile_updated', user: user, profile: liveProfile });
          }
        },
        function (err) {
          console.error('Profile listener error:', err);
        }
      );
    })
    .catch(function (err) {
      console.error('Error attaching user session:', err);
      const code = String((err && err.code) || '').toLowerCase();
      if (code === 'uninotas/not-approved' || code === 'permission-denied') {
        if (authStateCallback) {
          authStateCallback({
            phase: 'not_approved',
            user: user,
            error: 'Esta cuenta no tiene acceso aprobado. Solicita acceso primero desde la pestaña "Solicitar acceso".'
          });
        }
        return;
      }
      if (authStateCallback) {
        authStateCallback({
          phase: isNetworkOrOfflineError(err) ? 'offline_error' : 'error',
          user: user,
          error: err.message || 'No se pudo comprobar tu perfil.'
        });
      }
    });
}

const UniCloud = {
  isConfigured: function () {
    return isConfigReady(window.UNINOTAS_FIREBASE_CONFIG) && window.location.protocol !== 'file:';
  },

  isFileProtocol: function () {
    return window.location.protocol === 'file:';
  },

  getAdminEmail: function () {
    return ADMIN_EMAIL;
  },

  getCurrentUser: function () {
    return currentUser;
  },

  getCurrentProfile: function () {
    return currentProfile;
  },

  isAdmin: function () {
    return Boolean(currentProfile && currentProfile.role === 'admin' && currentProfile.status === 'approved');
  },

  init: async function (onState) {
    authStateCallback = onState;
    if (!this.isConfigured()) {
      onState({
        phase: 'unconfigured',
        isFileProtocol: this.isFileProtocol(),
        hasKeys: isConfigReady(window.UNINOTAS_FIREBASE_CONFIG)
      });
      return;
    }

    if (!initialized) {
      app = initializeApp(window.UNINOTAS_FIREBASE_CONFIG);
      auth = getAuth(app);
      db = getFirestore(app);
      initialized = true;
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (e) {
        console.warn('Could not enforce browserLocalPersistence:', e);
      }
    }

    onAuthStateChanged(auth, async function (user) {
      if (actionHandlerActive) return;
      if (!user) {
        stopProfileListener();
        currentUser = null;
        currentProfile = null;
        if (authStateCallback) authStateCallback({ phase: 'signed_out' });
        return;
      }
      // Only force reload/token refresh if email is not yet marked verified (saves ~500-800ms on every returning login!)
      if (!user.emailVerified) {
        try {
          await user.reload();
          if (user.emailVerified) {
            await user.getIdToken(true);
          }
        } catch (e) {
          console.warn('User reload warning:', e);
        }
      }
      attachUserSession(auth.currentUser || user);
    });
  },

  signIn: async function (email, password) {
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      return cred.user;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  // Passwordless access request: user only enters name, email & optional reason; sets password via email link once approved
  submitAccessRequest: async function (opts) {
    checkCooldown(ACCESS_REQ_COOLDOWN_KEY, 30000, 'Espera unos segundos antes de enviar otra solicitud');
    const emailLower = String((opts && opts.email) || '').trim().toLowerCase();
    const displayName = String((opts && opts.displayName) || '').trim().slice(0, 80);
    const reason = String((opts && opts.reason) || '').trim().slice(0, 300);

    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(emailLower)) {
      throw new Error('Introduce un correo electrónico válido.');
    }
    if (!displayName) {
      throw new Error('Introduce tu nombre.');
    }
    if (emailLower === ADMIN_EMAIL) {
      throw new Error('Este correo es el del administrador. Inicia sesión directamente desde la pestaña "Iniciar sesión".');
    }

    try {
      await setDoc(doc(db, 'accessRequests', emailLower), {
        email: emailLower,
        displayName: displayName,
        reason: reason,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      markCooldown(ACCESS_REQ_COOLDOWN_KEY);
      return { email: emailLower, displayName: displayName };
    } catch (err) {
      const code = String((err && err.code) || '').toLowerCase();
      if (code === 'permission-denied') {
        throw new Error('Ya existe una solicitud registrada con ese correo. Si ya fue aprobada, revisa tu bandeja de entrada o inicia sesión.');
      }
      throw new Error(mapAuthError(err));
    }
  },

  requestAccount: async function (opts) {
    const email = (opts.email || '').trim();
    const password = opts.password || '';
    const displayName = (opts.displayName || '').trim() || email.split('@')[0];
    const reason = (opts.reason || '').trim().slice(0, 300);

    try {
      pendingRegistrationMeta = {
        email: email.toLowerCase(),
        displayName: displayName.slice(0, 80),
        reason: reason
      };
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const user = cred.user;
      try {
        await updateProfile(user, { displayName: displayName.slice(0, 80) });
      } catch (e) {}

      const isAdminEmail = email.toLowerCase() === ADMIN_EMAIL;
      if (isAdminEmail) {
        try {
          await sendEmailVerification(user);
        } catch (e) {
          console.warn('Verification email send error:', e);
        }
      } else {
        await ensureUserProfileDoc(user, { displayName: displayName, reason: reason });
      }
      return { user: user, isAdminEmail: isAdminEmail };
    } catch (err) {
      pendingRegistrationMeta = null;
      throw new Error(mapAuthError(err));
    }
  },

  resendVerificationEmail: async function () {
    if (!auth || !auth.currentUser) throw new Error('No hay sesión activa.');
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  recheckAuth: async function () {
    if (!auth || !auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    attachUserSession(auth.currentUser);
    return Boolean(auth.currentUser.emailVerified);
  },

  retryConnection: async function () {
    if (!initialized || !auth) {
      if (authStateCallback) {
        await this.init(authStateCallback);
      }
      return;
    }
    const u = auth.currentUser;
    if (!u) {
      if (authStateCallback) authStateCallback({ phase: 'signed_out' });
      return;
    }
    try {
      await u.reload();
      if (u.email && u.email.trim().toLowerCase() === ADMIN_EMAIL && u.emailVerified) {
        await u.getIdToken(true);
      }
    } catch (e) {
      if (isNetworkOrOfflineError(e)) {
        if (authStateCallback) authStateCallback({ phase: 'offline_error', user: u, error: 'Sin conexión a internet.' });
        return;
      }
    }
    attachUserSession(auth.currentUser || u);
  },

  sendPasswordReset: async function (email) {
    try {
      await sendPasswordSetupEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  // --- Custom Branded Email Action Handlers (replaces default Firebase Auth action page!) ---
  setActionHandlerActive: function (active) {
    actionHandlerActive = Boolean(active);
  },

  verifyResetCode: async function (oobCode) {
    if (!initialized) {
      app = initializeApp(window.UNINOTAS_FIREBASE_CONFIG);
      auth = getAuth(app);
      db = getFirestore(app);
      initialized = true;
    }
    try {
      const email = await verifyPasswordResetCode(auth, oobCode);
      return email;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  completePasswordSetup: async function (oobCode, email, newPassword) {
    if (!initialized) {
      app = initializeApp(window.UNINOTAS_FIREBASE_CONFIG);
      auth = getAuth(app);
      db = getFirestore(app);
      initialized = true;
    }
    try {
      await confirmPasswordReset(auth, oobCode, newPassword);
      actionHandlerActive = false;
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch (e) {}
      // Auto sign-in immediately with the brand-new password so user lands straight inside UniNotas!
      const cred = await signInWithEmailAndPassword(auth, email, newPassword);
      return cred.user;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  completeEmailVerification: async function (oobCode) {
    if (!initialized) {
      app = initializeApp(window.UNINOTAS_FIREBASE_CONFIG);
      auth = getAuth(app);
      db = getFirestore(app);
      initialized = true;
    }
    try {
      await applyActionCode(auth, oobCode);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  },

  signOut: async function () {
    stopProfileListener();
    currentUser = null;
    currentProfile = null;
    if (auth) await fbSignOut(auth);
  },

  saveUserData: async function (stateObj, theme, summary) {
    if (!db || !currentUser || !currentProfile) return;
    if (currentProfile.role !== 'admin' && currentProfile.status !== 'approved') return;

    const uid = currentUser.uid;
    const dataJson = JSON.stringify(stateObj);
    if (dataJson.length > MAX_CLOUD_JSON_CHARS) {
      throw new Error('El expediente excede el tamaño máximo permitido (500 KB).');
    }

    const dataRef = doc(db, 'userData', uid);
    await setDoc(dataRef, {
      uid: uid,
      schemaVersion: Math.max(1, Math.min(100, Math.round(Number(stateObj.version) || 3))),
      theme: theme === 'dark' ? 'dark' : 'light',
      dataJson: dataJson,
      updatedAt: serverTimestamp()
    });

    const userRef = doc(db, 'users', uid);
    await updateDoc(userRef, {
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      summary: {
        quartersCount: Math.max(0, Math.min(1000, Math.round((summary && summary.quartersCount) || 0))),
        subjectsCount: Math.max(0, Math.min(5000, Math.round((summary && summary.subjectsCount) || 0))),
        approvedCredits: Math.max(0, Math.min(10000, Number(((summary && summary.approvedCredits) || 0).toFixed(2))))
      }
    });
  },

  updateOwnDisplayName: async function (newName) {
    if (!db || !currentUser) return;
    const clean = String(newName || '').trim().slice(0, 80);
    if (!clean) throw new Error('El nombre no puede estar vacío.');
    await updateDoc(doc(db, 'users', currentUser.uid), {
      displayName: clean,
      updatedAt: serverTimestamp(),
      lastSeenAt: serverTimestamp()
    });
    try { await updateProfile(currentUser, { displayName: clean }); } catch (e) {}
  },

  // --- Bug Reports (Approved Users) ---
  submitBugReport: async function (report) {
    if (!db || !currentUser || !currentProfile) throw new Error('Debes iniciar sesión.');
    checkCooldown(BUG_REPORT_COOLDOWN_KEY, 25000, 'Espera unos segundos antes de enviar otro reporte');
    const title = String(report.title || '').trim().slice(0, 120);
    const description = String(report.description || '').trim().slice(0, 2000);
    const category = ['bug', 'sugerencia', 'otro'].includes(report.category) ? report.category : 'bug';
    if (title.length < 3) throw new Error('El título debe tener al menos 3 caracteres.');
    if (description.length < 5) throw new Error('Describe un poco más el problema o sugerencia.');

    await addDoc(collection(db, 'bugReports'), {
      uid: currentUser.uid,
      email: currentUser.email || '',
      displayName: (currentProfile.displayName || 'Usuario').slice(0, 80),
      category: category,
      title: title,
      description: description,
      status: 'open',
      adminNote: '',
      appInfo: String(report.appInfo || '').slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    markCooldown(BUG_REPORT_COOLDOWN_KEY);
  },

  listMyBugReports: async function () {
    if (!db || !currentUser) return [];
    const q = query(collection(db, 'bugReports'), where('uid', '==', currentUser.uid));
    const snap = await getDocs(q);
    const list = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    list.sort(function (a, b) { return tsMs(b.createdAt) - tsMs(a.createdAt); });
    return list;
  },

  // --- Admin Panel Operations ---
  adminListUsers: async function () {
    if (!this.isAdmin()) throw new Error('Solo el administrador puede ver los usuarios.');
    const snap = await getDocs(collection(db, 'users'));
    const list = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    list.sort(function (a, b) { return tsMs(b.createdAt) - tsMs(a.createdAt); });
    return list;
  },

  adminSetUserStatus: async function (targetUid, newStatus) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    if (currentUser && targetUid === currentUser.uid && newStatus !== 'approved') {
      throw new Error('No puedes bloquear tu propia cuenta de administrador.');
    }
    await updateDoc(doc(db, 'users', targetUid), {
      status: newStatus,
      updatedAt: serverTimestamp()
    });
  },

  adminDeleteUserData: async function (targetUid) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    await deleteDoc(doc(db, 'userData', targetUid));
    await updateDoc(doc(db, 'users', targetUid), {
      summary: { quartersCount: 0, subjectsCount: 0, approvedCredits: 0 },
      updatedAt: serverTimestamp()
    });
  },

  adminBanAndWipeUser: async function (targetUid, wipeData) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    if (currentUser && targetUid === currentUser.uid) {
      throw new Error('No puedes expulsar tu propia cuenta.');
    }
    let targetEmail = null;
    try {
      const uSnap = await getDocFromServer(doc(db, 'users', targetUid));
      if (uSnap.exists() && uSnap.data().email) {
        targetEmail = String(uSnap.data().email).trim().toLowerCase();
      }
    } catch (e) {}
    if (wipeData) {
      try { await deleteDoc(doc(db, 'userData', targetUid)); } catch (e) {}
    }
    const payload = {
      status: 'banned',
      updatedAt: serverTimestamp()
    };
    if (wipeData) {
      payload.summary = { quartersCount: 0, subjectsCount: 0, approvedCredits: 0 };
    }
    await updateDoc(doc(db, 'users', targetUid), payload);
    if (targetEmail) {
      try {
        await updateDoc(doc(db, 'accessRequests', targetEmail), {
          status: 'rejected',
          updatedAt: serverTimestamp()
        });
      } catch (e) {}
    }
  },

  adminRemoveUserCompletely: async function (targetUid) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    if (currentUser && targetUid === currentUser.uid) {
      throw new Error('No puedes eliminar tu propia cuenta de administrador.');
    }
    let targetEmail = null;
    try {
      const uSnap = await getDocFromServer(doc(db, 'users', targetUid));
      if (uSnap.exists() && uSnap.data().email) {
        targetEmail = String(uSnap.data().email).trim().toLowerCase();
      }
    } catch (e) {}
    try { await deleteDoc(doc(db, 'userData', targetUid)); } catch (e) {}
    await deleteDoc(doc(db, 'users', targetUid));
    if (targetEmail) {
      try { await deleteDoc(doc(db, 'accessRequests', targetEmail)); } catch (e) {}
    }
  },

  adminListBugReports: async function () {
    if (!this.isAdmin()) throw new Error('Solo el administrador puede ver todos los reportes.');
    const snap = await getDocs(collection(db, 'bugReports'));
    const list = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    list.sort(function (a, b) { return tsMs(b.createdAt) - tsMs(a.createdAt); });
    return list;
  },

  adminUpdateBugReport: async function (reportId, updates) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    await updateDoc(doc(db, 'bugReports', reportId), {
      status: updates.status,
      adminNote: String(updates.adminNote || '').slice(0, 500),
      updatedAt: serverTimestamp()
    });
  },

  adminDeleteBugReport: async function (reportId) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    await deleteDoc(doc(db, 'bugReports', reportId));
  },

  // --- Admin Panel: Passwordless Access Requests & Invitations ---
  adminListAccessRequests: async function () {
    if (!this.isAdmin()) throw new Error('Solo el administrador puede ver las solicitudes.');
    const snap = await getDocs(collection(db, 'accessRequests'));
    const list = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    list.sort(function (a, b) { return tsMs(b.createdAt) - tsMs(a.createdAt); });
    return list;
  },

  adminApproveAccessRequest: async function (reqObj) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    const emailLower = String((reqObj && reqObj.email) || '').trim().toLowerCase();
    const displayName = String((reqObj && reqObj.displayName) || '').trim().slice(0, 80) || emailLower.split('@')[0];
    if (!emailLower) throw new Error('Correo de solicitud inválido.');

    // 1. Mark request approved in Firestore
    await updateDoc(doc(db, 'accessRequests', emailLower), {
      status: 'approved',
      inviteSentAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // 2. Provision Auth account via an isolated in-memory secondary app & email password-setup link
    const secAppName = 'uninotas_invite_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const secApp = initializeApp(window.UNINOTAS_FIREBASE_CONFIG, secAppName);
    let alreadyExisted = false;
    try {
      const secAuth = getAuth(secApp);
      await setPersistence(secAuth, inMemoryPersistence);
      try {
        const cred = await createUserWithEmailAndPassword(secAuth, emailLower, generateStrongRandomPassword());
        try { await updateProfile(cred.user, { displayName: displayName }); } catch (e) {}
        await fbSignOut(secAuth);
      } catch (createErr) {
        if (createErr && createErr.code === 'auth/email-already-in-use') {
          alreadyExisted = true;
        } else {
          throw new Error(mapAuthError(createErr));
        }
      }
      await sendPasswordSetupEmail(secAuth, emailLower);
    } finally {
      try { await deleteApp(secApp); } catch (e) {}
    }

    return { email: emailLower, alreadyExisted: alreadyExisted };
  },

  adminResendInviteEmail: async function (email) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    const emailLower = String(email || '').trim().toLowerCase();
    await sendPasswordSetupEmail(auth, emailLower);
    try {
      await updateDoc(doc(db, 'accessRequests', emailLower), {
        inviteSentAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (e) {}
  },

  adminRejectAccessRequest: async function (emailId) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    await updateDoc(doc(db, 'accessRequests', String(emailId).toLowerCase()), {
      status: 'rejected',
      updatedAt: serverTimestamp()
    });
  },

  adminDeleteAccessRequest: async function (emailId) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    await deleteDoc(doc(db, 'accessRequests', String(emailId).toLowerCase()));
  },

  adminGetBadgeCounts: async function () {
    if (!this.isAdmin()) return { pendingUsers: 0, openBugs: 0 };
    try {
      const [uSnap, rSnap, bSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), where('status', '==', 'pending'))),
        getDocs(query(collection(db, 'accessRequests'), where('status', '==', 'pending'))),
        getDocs(query(collection(db, 'bugReports'), where('status', '==', 'open')))
      ]);
      return { pendingUsers: uSnap.size + rSnap.size, openBugs: bSnap.size };
    } catch (e) {
      return { pendingUsers: 0, openBugs: 0 };
    }
  }
};

function tsMs(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts instanceof Date) return ts.getTime();
  return 0;
}

window.UniCloud = UniCloud;
window.dispatchEvent(new CustomEvent('unicloud:ready'));
