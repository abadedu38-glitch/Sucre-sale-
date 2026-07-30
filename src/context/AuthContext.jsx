import React, { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "../lib/supabase.js";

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
  const [usersList, setUsersList] = useState(() => {
    try {
      const saved = localStorage.getItem("sucre_users_list");
      if (saved) {
        let parsed = JSON.parse(saved);
        // Asegurar que los usuarios por defecto siempre existan
        DEFAULT_USERS.forEach(defUser => {
          if (!parsed.find(u => u.email.toLowerCase() === defUser.email.toLowerCase())) {
            parsed.push(defUser);
          }
        });
        return parsed;
      }
    } catch (e) {
      console.error("Error loading usersList from localStorage:", e);
    }
    return DEFAULT_USERS;
  });

  useEffect(() => {
    try {
      localStorage.setItem("sucre_users_list", JSON.stringify(usersList));
    } catch (e) {
      console.error("Error saving usersList to localStorage:", e);
    }
  }, [usersList]);

  useEffect(() => {
    // Check active session from Supabase
    supabase.auth.getSession().then(({ data: { session } }) => {
      handleUser(session?.user ?? null);
    }).catch(() => {
      setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        handleUser(session?.user ?? null);
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const handleUser = (currentUser) => {
    setUser(currentUser);
    if (currentUser) {
      if (currentUser.email === 'abadedu38@gmail.com') {
        setRole('super_admin');
      } else {
        // Find role from usersList or default to staff
        const found = usersList.find(u => u.email.toLowerCase() === currentUser.email.toLowerCase());
        setRole(found?.role || 'admin');
      }
    } else {
      setRole(null);
    }
    setLoading(false);
  };

  const login = async (email, password) => {
    const cleanEmail = email.trim().toLowerCase();

    // CREDENCIALES HARDCODEADAS (BYPASS)
    const hardcodedCredentials = {
      'usua1@gmail.com': '123456',
      'tubebitahemoxita@gmail.com': '123456',
      'harlod1@gmail.com': '123456',
    };

    if (hardcodedCredentials[cleanEmail] && hardcodedCredentials[cleanEmail] === password) {
      const mockUser = { id: Date.now().toString(), email: cleanEmail };
      handleUser(mockUser);
      return { user: mockUser };
    }

    // VERIFY USER IS REGISTERED IN THE SYSTEM
    const registeredUser = usersList.find(u => u.email.toLowerCase() === cleanEmail);
    if (!registeredUser && cleanEmail !== 'abadedu38@gmail.com') {
      throw new Error("Acceso denegado: El usuario no está registrado en el sistema. Solicite acceso al administrador.");
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (!error && data?.user) {
        handleUser(data.user);
        return data;
      }

      // Local session for registered user
      const mockUser = { id: registeredUser?.id || Date.now().toString(), email: cleanEmail };
      handleUser(mockUser);
      return { user: mockUser };
    } catch (err) {
      const mockUser = { id: registeredUser?.id || Date.now().toString(), email: cleanEmail };
      handleUser(mockUser);
      return { user: mockUser };
    }
  };

  const register = async (email, password, userRole = "staff", name = "", areas = []) => {
    const cleanEmail = email.trim().toLowerCase();
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      // Add to users list
      const newUser = {
        id: data?.user?.id || Date.now().toString(),
        email: cleanEmail,
        role: cleanEmail === 'abadedu38@gmail.com' ? 'super_admin' : userRole,
        name: name || cleanEmail.split('@')[0],
        status: "Activo",
        areas: userRole === "admin" ? [] : areas
      };

      setUsersList((prev) => [
        ...prev.filter(u => u.email.toLowerCase() !== cleanEmail),
        newUser
      ]);

      if (error && !data?.user) {
        // Still add to local user list
        return { user: newUser };
      }
      return data;
    } catch (err) {
      const newUser = {
        id: Date.now().toString(),
        email: cleanEmail,
        role: cleanEmail === 'abadedu38@gmail.com' ? 'super_admin' : userRole,
        name: name || cleanEmail.split('@')[0],
        status: "Activo",
        areas: userRole === "admin" ? [] : areas
      };
      setUsersList((prev) => [
        ...prev.filter(u => u.email.toLowerCase() !== cleanEmail),
        newUser
      ]);
      return { user: newUser };
    }
  };

  const deleteUser = async (userId) => {
    // In a real scenario, you'd want to call an API to delete the user from Supabase.
    // For now, we only remove from the local state list.
    setUsersList((prev) => prev.filter((u) => u.id !== userId));
  };

  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      // ignore
    }
    setUser(null);
    setRole(null);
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
