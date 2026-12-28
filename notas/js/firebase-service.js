/**
 * UniNotas — Firebase Modular Web SDK Service (Auth + Cloud Firestore)
 * Compatible directly with GitHub Pages (zero build step via official gstatic CDN).
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as fbSignOut
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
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

async function ensureUserProfileDoc(user, extra) {
  if (inFlightProfilePromise && inFlightProfileUid === user.uid) {
    return inFlightProfilePromise;
  }
  inFlightProfileUid = user.uid;
  inFlightProfilePromise = (async function () {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const isBootAdmin = isBootstrapAdminUser(user);
    const userEmailLower = (user.email || '').trim().toLowerCase();
    const pendingMeta = (pendingRegistrationMeta && pendingRegistrationMeta.email === userEmailLower)
      ? pendingRegistrationMeta
      : null;
    const meta = extra || pendingMeta || null;

    if (!snap.exists()) {
      const rawName = (meta && meta.displayName) || user.displayName || (user.email ? user.email.split('@')[0] : 'Estudiante');
      const displayName = String(rawName).trim().slice(0, 80) || 'Estudiante';
      const reason = (meta && meta.reason) ? String(meta.reason).trim().slice(0, 300) : '';
      const payload = {
        uid: user.uid,
        email: user.email || '',
        displayName: displayName,
        reason: reason,
        role: isBootAdmin ? 'admin' : 'user',
        status: isBootAdmin ? 'approved' : 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
        summary: { quartersCount: 0, subjectsCount: 0, approvedCredits: 0 }
      };
      await setDoc(userRef, payload);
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

async function loadCloudUserData(uid) {
  const dataRef = doc(db, 'userData', uid);
  const snap = await getDoc(dataRef);
  if (!snap.exists()) return null;
  const docData = snap.data();
  let parsed = null;
  try {
    parsed = JSON.parse(docData.dataJson);
  } catch (e) {
    console.warn('Invalid cloud JSON payload:', e);
    return null;
  }
  return {
    state: parsed,
    theme: docData.theme || null,
    updatedAt: docData.updatedAt || null
  };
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

  ensureUserProfileDoc(user)
    .then(function () {
      const userRef = doc(db, 'users', user.uid);
      let loadedCloudForSession = false;

      profileUnsub = onSnapshot(
        userRef,
        async function (snap) {
          if (!snap.exists()) {
            // Admin deleted user profile -> kick out cleanly
            currentProfile = { uid: user.uid, email: user.email, role: 'user', status: 'banned' };
            if (authStateCallback) {
              authStateCallback({ phase: 'banned', user: user, profile: currentProfile, cloudData: null });
            }
            return;
          }

          const profile = snap.data();
          currentProfile = profile;
          const approved = profile.role === 'admin' || profile.status === 'approved';

          if (!approved) {
            loadedCloudForSession = false;
            const phase = profile.status === 'rejected'
              ? 'rejected'
              : (profile.status === 'banned' ? 'banned' : 'pending');
            if (authStateCallback) {
              authStateCallback({ phase: phase, user: user, profile: profile, cloudData: null });
            }
            return;
          }

          if (!loadedCloudForSession) {
            loadedCloudForSession = true;
            try {
              const cloudData = await loadCloudUserData(user.uid);
              if (authStateCallback) {
                authStateCallback({ phase: 'approved', user: user, profile: profile, cloudData: cloudData });
              }
            } catch (err) {
              console.error('Error loading userData from Firestore:', err);
              if (authStateCallback) {
                authStateCallback({ phase: 'error', user: user, profile: profile, error: err.message || 'No se pudieron cargar tus datos de la nube.' });
              }
            }
          } else {
            // Profile metadata updated live (e.g. role or displayName)
            if (authStateCallback) {
              authStateCallback({ phase: 'profile_updated', user: user, profile: profile });
            }
          }
        },
        function (err) {
          console.error('Profile listener error:', err);
          if (authStateCallback) {
            authStateCallback({ phase: 'error', user: user, error: err.message || 'Error de permisos en Firestore.' });
          }
        }
      );
    })
    .catch(function (err) {
      console.error('Error ensuring user profile:', err);
      if (authStateCallback) {
        authStateCallback({ phase: 'error', user: user, error: err.message || 'No se pudo comprobar tu perfil.' });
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
      if (!user) {
        stopProfileListener();
        currentUser = null;
        currentProfile = null;
        if (authStateCallback) authStateCallback({ phase: 'signed_out' });
        return;
      }
      try {
        await user.reload();
        if (user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL && user.emailVerified) {
          await user.getIdToken(true);
        }
      } catch (e) {
        console.warn('User reload warning:', e);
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

  sendPasswordReset: async function (email) {
    try {
      await sendPasswordResetEmail(auth, email.trim());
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
    if (dataJson.length > 690000) {
      throw new Error('El expediente excede el tamaño máximo permitido.');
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
  },

  adminRemoveUserCompletely: async function (targetUid) {
    if (!this.isAdmin()) throw new Error('Permiso denegado.');
    if (currentUser && targetUid === currentUser.uid) {
      throw new Error('No puedes eliminar tu propia cuenta de administrador.');
    }
    try { await deleteDoc(doc(db, 'userData', targetUid)); } catch (e) {}
    await deleteDoc(doc(db, 'users', targetUid));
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

  adminGetBadgeCounts: async function () {
    if (!this.isAdmin()) return { pendingUsers: 0, openBugs: 0 };
    try {
      const [uSnap, bSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), where('status', '==', 'pending'))),
        getDocs(query(collection(db, 'bugReports'), where('status', '==', 'open')))
      ]);
      return { pendingUsers: uSnap.size, openBugs: bSnap.size };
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
