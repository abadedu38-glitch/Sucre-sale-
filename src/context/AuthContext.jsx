import React, { createContext, useContext, useState, useEffect } from "react";
import { auth, db, firebaseConfig } from "../lib/firebase.js";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  sendPasswordResetEmail
} from "firebase/auth";
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc,
  getDocFromCache,
  getDocs, 
  deleteDoc,
  onSnapshot,
  arrayUnion
} from "firebase/firestore";
import { getMessagingInstance } from "../lib/firebase.js";
import { getToken } from "firebase/messaging";
import { syncTokenIfGranted } from "../utils/notifications.js";

export const AuthContext = createContext(null);

const DEFAULT_USERS = [
  { id: "1", email: "abadedu38@gmail.com", role: "cocina", name: "Eduardo Abad", status: "Activo", areas: [] },
  { id: "2", email: "admin@sucresale.com", role: "admin", name: "Admin Sucré Salé", status: "Activo", areas: [] },
  { id: "3", email: "juan@sucresale.com", role: "staff", name: "Juan Pérez", status: "Activo", areas: ["Cocina"] },
  { id: "4", email: "maria@sucresale.com", role: "staff", name: "María Gómez", status: "Activo", areas: ["Barra"] },
  { id: "5", email: "carlos@sucresale.com", role: "staff", name: "Carlos Ruiz", status: "Activo", areas: ["Cocina", "Barra"] },
  { id: "6", email: "ana@sucresale.com", role: "staff", name: "Ana Torres", status: "Activo", areas: ["Salón"] },
  { id: "7", email: "bodega@sucresale.com", role: "bodega", name: "Usuario Bodega", status: "Activo", areas: [] },
];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [usersList, setUsersList] = useState([]);
  const [usersLoaded, setUsersLoaded] = useState(false);

  const resolveFunctionalRole = (email, userData) => {
    const cleanEmail = (email || "").toLowerCase().trim();
    const userRole = userData?.role || "staff";
    if (cleanEmail === "abadedu38@gmail.com") {
      if (userData && userRole !== "cocina") {
        setDoc(doc(db, "users", cleanEmail), { role: "cocina" }, { merge: true }).catch(console.error);
      }
      return "super_admin";
    }
    return userRole;
  };

  // Fetch users from Firestore
  useEffect(() => {
    if (!user) {
      setUsersList([]);
      setUsersLoaded(false);
      return;
    }

    const usersCol = collection(db, "users");
    const unsubscribe = onSnapshot(usersCol, { includeMetadataChanges: true }, async (snapshot) => {
      if (snapshot.empty) {
        // Seed default users if Firestore is empty
        const batchSeed = DEFAULT_USERS.map(async (u) => {
          await setDoc(doc(db, "users", u.email.toLowerCase()), {
            ...u,
            createdAt: new Date().toISOString()
          });
        });
        await Promise.all(batchSeed);
        setUsersLoaded(true);
      } else {
        const fetchedUsers = snapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id
        }));
        setUsersList(fetchedUsers);
        setUsersLoaded(true);
        const cleanEmail = user.email.toLowerCase().trim();
        const me = fetchedUsers.find((u) => String(u.email || u.id || "").toLowerCase().trim() === cleanEmail);
        if (me) {
          setCurrentUserProfile(me);
          setRole(resolveFunctionalRole(cleanEmail, me));
        }
      }
    }, (error) => {
      console.error("Error fetching users from Firebase:", error);
      // Fallback to local if network fails
      setUsersList(DEFAULT_USERS);
      setUsersLoaded(true);
    });

    return () => unsubscribe();
  }, [user]);


  // Set online presence
  useEffect(() => {
    if (!user) return;
    
    const email = user.email.toLowerCase();
    const userRef = doc(db, "users", email);
    
    // Set online to true
    setDoc(userRef, { online: true, lastSeen: new Date().toISOString() }, { merge: true }).catch(() => {});
    
    // Sincronizar token FCM silenciosamente solo si el permiso ya fue otorgado por el usuario
    syncTokenIfGranted(email);
    
    const handleUnload = () => {
      // Best effort offline
      setDoc(userRef, { online: false, lastSeen: new Date().toISOString() }, { merge: true }).catch(() => {});
    };
    
    window.addEventListener("beforeunload", handleUnload);
    
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      setDoc(userRef, { online: false, lastSeen: new Date().toISOString() }, { merge: true }).catch(() => {});
    };
  }, [user]);

  // Listen for auth state changes
  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!active) return;
      if (currentUser) {
        const cleanEmail = currentUser.email.toLowerCase().trim();
        const userRef = doc(db, "users", cleanEmail);
        setUser(currentUser);

        let unblockedFromCache = false;
        try {
          const cachedSnap = await getDocFromCache(userRef);
          if (cachedSnap.exists() && active) {
            const cachedData = { ...cachedSnap.data(), id: cachedSnap.id };
            setCurrentUserProfile(cachedData);
            setRole(resolveFunctionalRole(cleanEmail, cachedData));
            setLoading(false);
            unblockedFromCache = true;
          }
        } catch {
          // Cache miss: fallback to server getDoc below
        }

        // Reconciliar siempre contra servidor (sin bloquear la UI si ya respondió caché)
        try {
          const userDoc = await getDoc(userRef);
          if (!active) return;
          if (userDoc.exists()) {
            const serverData = { ...userDoc.data(), id: userDoc.id };
            setCurrentUserProfile(serverData);
            setRole(resolveFunctionalRole(cleanEmail, serverData));
          } else if (!unblockedFromCache) {
            setRole(resolveFunctionalRole(cleanEmail, null));
          }
        } catch (err) {
          console.error("Firestore getDoc error:", err);
          if (!unblockedFromCache && active) {
            setRole(resolveFunctionalRole(cleanEmail, null));
          }
        }
        if (active) setLoading(false);
      } else {
        setUser(null);
        setRole(null);
        setCurrentUserProfile(null);
        setUsersLoaded(false);
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = async (email, password) => {
    let cleanEmail = email.trim().toLowerCase();
    const cleanPassword = typeof password === "string" ? password.trim() : password;
    
    // Si el usuario ingresó solo su nombre o prefijo de usuario sin "@" (ej: "harold", "harold.salon")
    if (!cleanEmail.includes("@")) {
      try {
        const usersSnap = await getDocs(collection(db, "users"));
        const matched = usersSnap.docs.find(d => {
          const data = d.data();
          const dName = (data.name || "").toLowerCase().trim();
          const dEmail = (data.email || d.id || "").toLowerCase().trim();
          const prefix = dEmail.split("@")[0];
          return dEmail === cleanEmail || 
                 prefix === cleanEmail || 
                 dName === cleanEmail ||
                 prefix.startsWith(cleanEmail + ".");
        });
        if (matched) {
          cleanEmail = (matched.data().email || matched.id).toLowerCase();
          console.log(`Usuario resuelto automáticamente a email: ${cleanEmail}`);
        } else {
          cleanEmail = `${cleanEmail}@sucresale.com`;
        }
      } catch (lookupErr) {
        console.warn("No se pudo resolver usuario por nombre, usando directo:", lookupErr);
      }
    }

    console.log("Intentando login con Firebase:", cleanEmail);
    try {
      // Intentar primero con la contraseña sin espacios accidentales
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      return { user: userCredential.user };
    } catch (err) {
      // Si falló y la contraseña original tenía espacios al inicio/fin, intentar con la original
      if (cleanPassword !== password) {
        try {
          const fallbackCred = await signInWithEmailAndPassword(auth, cleanEmail, password);
          return { user: fallbackCred.user };
        } catch {
          // Mantener el error principal
        }
      }

      if (err.code === 'auth/operation-not-allowed') {
        console.warn("Firebase Auth warning:", err.code);
        throw new Error("La autenticación por Correo/Contraseña no está habilitada en la consola de Firebase.");
      }
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        console.warn("Credenciales no válidas para:", cleanEmail);
        throw new Error("Credenciales incorrectas o usuario no encontrado. Verifique que el correo/usuario (" + cleanEmail + ") y la contraseña sean correctos. Puede usar la opción «¿Olvidó su contraseña?» para restablecerla.");
      }
      if (err.code === 'auth/invalid-email') {
        console.warn("Formato de correo no válido:", cleanEmail);
        throw new Error("Formato de correo no válido. Ingrese su correo completo (ej. " + cleanEmail + "@sucresale.com).");
      }
      console.warn("Firebase Login warning:", err.code, err.message);
      throw new Error("Error de autenticación [" + err.code + "]: " + err.message);
    }
  };

  const resetPassword = async (emailToReset) => {
    let cleanEmail = (emailToReset || "").trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error("Por favor ingrese su correo electrónico para restablecer la contraseña.");
    }
    if (!cleanEmail.includes("@")) {
      cleanEmail = `${cleanEmail}@sucresale.com`;
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { success: true, email: cleanEmail };
    } catch (err) {
      console.warn("Firebase password reset warning:", err.code, err.message);
      if (err.code === 'auth/user-not-found') {
        throw new Error(`No se encontró ningún usuario registrado con el correo ${cleanEmail}.`);
      }
      if (err.code === 'auth/invalid-email') {
        throw new Error("Formato de correo no válido.");
      }
      throw new Error(err.message || "Error al enviar el correo de recuperación.");
    }
  };

  const register = async (email, password, userRole = "staff", name = "", areas = []) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      // Usar app secundaria para no desloguear al admin actual
      const secondaryAppName = "SecondaryApp" + Date.now();
      const secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
      const secondaryAuth = getAuth(secondaryApp);
      
      const userCredential = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
      await signOut(secondaryAuth);
      
      const roleToAssign = userRole;
      
      // Save to Firestore
      await setDoc(doc(db, "users", cleanEmail), {
        email: cleanEmail,
        role: roleToAssign,
        name: name || cleanEmail.split('@')[0],
        status: "Activo",
        areas: roleToAssign === "admin" || roleToAssign === "super_admin" ? [] : areas,
        createdAt: new Date().toISOString()
      });

      return userCredential;
    } catch (err) {
      console.error("Register error:", err);
      if (err.code === 'auth/operation-not-allowed') {

        throw new Error("La autenticación por Correo/Contraseña no está habilitada en la consola de Firebase. Por favor actívala en Authentication > Sign-in method.");
      } else if (err.code === 'auth/email-already-in-use') {
        throw new Error("Este correo ya está registrado en Firebase. Intenta iniciar sesión.");
      } else if (err.code === 'auth/weak-password') {
        throw new Error("La contraseña es muy débil. Debe tener al menos 6 caracteres.");
      }
      throw err;
    }
  };

  const deleteUser = async (userEmail) => {
    try {
      await deleteDoc(doc(db, "users", userEmail.toLowerCase()));
      // Also delete from Firebase Auth via backend
      const res = await fetch(`/api/users/${encodeURIComponent(userEmail.toLowerCase())}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Error al eliminar de Firebase Auth");
      }
    } catch (e) {
      console.error("Error deleting user:", e);
      throw e;
    }
  };

  const logout = async () => {
    try {
      await signOut(auth);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <AuthContext.Provider value={{ user, role, loading, usersList, usersLoaded, currentUserProfile, login, register, logout, deleteUser, resetPassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe ser usado dentro de un AuthProvider");
  return context;
};
