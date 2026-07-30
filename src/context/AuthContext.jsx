import React, { createContext, useContext, useState, useEffect } from "react";
import { auth, db } from "../lib/firebase.js";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from "firebase/auth";
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc,
  onSnapshot 
} from "firebase/firestore";

export const AuthContext = createContext(null);

const DEFAULT_USERS = [
  { id: "1", email: "abadedu38@gmail.com", role: "super_admin", name: "Eduardo Abad", status: "Activo", areas: [] },
  { id: "2", email: "admin@sucresale.com", role: "admin", name: "Admin Sucré Salé", status: "Activo", areas: [] },
  { id: "3", email: "juan@sucresale.com", role: "staff", name: "Juan Pérez", status: "Activo", areas: ["Cocina"] },
  { id: "4", email: "maria@sucresale.com", role: "staff", name: "María Gómez", status: "Activo", areas: ["Barra"] },
  { id: "5", email: "carlos@sucresale.com", role: "staff", name: "Carlos Ruiz", status: "Activo", areas: ["Cocina", "Barra"] },
  { id: "6", email: "ana@sucresale.com", role: "staff", name: "Ana Torres", status: "Activo", areas: ["Salón"] },
  { id: "7", email: "usua1@gmail.com", role: "admin", name: "Usuario 1", status: "Activo", areas: [] },
  { id: "8", email: "tubebitahemoxita@gmail.com", role: "staff", name: "Bebita Hemoxita", status: "Activo", areas: ["Cocina", "Barra"] },
  { id: "9", email: "harlod1@gmail.com", role: "staff", name: "Harold", status: "Activo", areas: ["Barra"] },
];

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [usersList, setUsersList] = useState([]);

  // Fetch users from Firestore
  useEffect(() => {
    const usersCol = collection(db, "users");
    const unsubscribe = onSnapshot(usersCol, async (snapshot) => {
      if (snapshot.empty) {
        // Seed default users if Firestore is empty
        const batchSeed = DEFAULT_USERS.map(async (u) => {
          await setDoc(doc(db, "users", u.email.toLowerCase()), {
            ...u,
            createdAt: new Date().toISOString()
          });
        });
        await Promise.all(batchSeed);
      } else {
        const fetchedUsers = snapshot.docs.map(doc => ({
          ...doc.data(),
          id: doc.id
        }));
        setUsersList(fetchedUsers);
      }
    }, (error) => {
      console.error("Error fetching users from Firebase:", error);
      // Fallback to local if network fails
      setUsersList(DEFAULT_USERS);
    });

    return () => unsubscribe();
  }, []);

  // Listen for auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        // Get role from Firestore
        const userDoc = await getDoc(doc(db, "users", currentUser.email.toLowerCase()));
        if (userDoc.exists()) {
          setRole(userDoc.data().role);
        } else if (currentUser.email === 'abadedu38@gmail.com') {
          setRole('super_admin');
        } else {
          setRole('staff');
        }
      } else {
        setUser(null);
        setRole(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const login = async (email, password) => {
    const cleanEmail = email.trim().toLowerCase();
    console.log("Intentando login con Firebase:", cleanEmail);

    try {
      const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      return { user: userCredential.user };
    } catch (err) {
      console.error("Firebase Login Error:", err.code, err.message);
      
      // Auto-register mock users if they don't exist in Firebase Auth but exist in our list
      // (This helps with the migration so hardcoded passwords keep working initially)
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        const registeredUser = usersList.find(u => u.email.toLowerCase() === cleanEmail);
        const hardcodedCredentials = {
          'usua1@gmail.com': '123456',
          'tubebitahemoxita@gmail.com': '123456',
          'harlod1@gmail.com': '123456',
          'harold1@gmail.com': '123456',
        };
        let bypassEmail = cleanEmail;
        if (bypassEmail === 'harold1@gmail.com') bypassEmail = 'harlod1@gmail.com';

        if (hardcodedCredentials[bypassEmail] && hardcodedCredentials[bypassEmail] === password) {
          try {
            // Auto register them in Firebase so next time it works natively
            const newUser = await createUserWithEmailAndPassword(auth, bypassEmail, password);
            return { user: newUser.user };
          } catch (createErr) {
            console.error("Failed to auto-migrate user:", createErr);
            throw new Error("Credenciales inválidas o error de migración.");
          }
        } else if (registeredUser && password === '123456') {
             // Let's assume default password for other staff is 123456 for migration
             try {
              const newUser = await createUserWithEmailAndPassword(auth, cleanEmail, password);
              return { user: newUser.user };
             } catch(e) {}
        }
      }
      throw new Error("Credenciales incorrectas o usuario no encontrado.");
    }
  };

  const register = async (email, password, userRole = "staff", name = "", areas = []) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      
      const roleToAssign = cleanEmail === 'abadedu38@gmail.com' ? 'super_admin' : userRole;
      
      // Save to Firestore
      await setDoc(doc(db, "users", cleanEmail), {
        email: cleanEmail,
        role: roleToAssign,
        name: name || cleanEmail.split('@')[0],
        status: "Activo",
        areas: roleToAssign === "admin" ? [] : areas,
        createdAt: new Date().toISOString()
      });

      return userCredential;
    } catch (err) {
      console.error("Register error:", err);
      throw err;
    }
  };

  const deleteUser = async (userEmail) => {
    try {
      await deleteDoc(doc(db, "users", userEmail.toLowerCase()));
    } catch (e) {
      console.error("Error deleting user:", e);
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
    <AuthContext.Provider value={{ user, role, loading, usersList, login, register, logout, deleteUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe ser usado dentro de un AuthProvider");
  return context;
};

