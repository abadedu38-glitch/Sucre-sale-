import { useState, useEffect } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { resolveExplicitUserArea, normalizeOperationalArea } from "../utils/roleUtils";

export function useSharedCart(initialRoleOverride, selectedArea = null) {
  const { user, role, usersList } = useAuth();
  const currentUserData = user && Array.isArray(usersList)
    ? usersList.find((u) => String(u?.email || "").toLowerCase().trim() === String(user.email || "").toLowerCase().trim())
    : null;

  const explicitUserArea = resolveExplicitUserArea({
    selectedArea,
    role,
    userData: currentUserData,
  });
  const profileAreaFallback = normalizeOperationalArea(currentUserData?.role);
  const defaultRole = explicitUserArea || profileAreaFallback || "cocina";

  const [activeArea, setActiveArea] = useState(
    normalizeOperationalArea(initialRoleOverride) || defaultRole
  );
  const [cart, setCart] = useState({ items: [] });

  useEffect(() => {
    const override = normalizeOperationalArea(initialRoleOverride);
    if (override) {
      setActiveArea(override);
    } else if (explicitUserArea) {
      setActiveArea(explicitUserArea);
    } else if (profileAreaFallback) {
      setActiveArea(profileAreaFallback);
    }
  }, [explicitUserArea, profileAreaFallback, initialRoleOverride]);

  useEffect(() => {
    if (!activeArea) return;
    const cartRef = doc(db, "carts", activeArea);
    const unsub = onSnapshot(cartRef, (docSnap) => {
      if (docSnap.exists()) {
        setCart(docSnap.data());
      } else {
        setCart({ items: [] });
      }
    });
    return () => unsub();
  }, [activeArea]);

  const saveCart = async (newItems) => {
    if (!activeArea) return;
    const cartRef = doc(db, "carts", activeArea);
    await setDoc(cartRef, {
      items: newItems,
      lastUpdatedBy: user?.displayName || user?.email || "Usuario",
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  };

  const addToCart = async (ingredientId, name, qty, unit, cost, category) => {
    const numQty = parseFloat(qty) || 1;
    const existingIndex = (cart.items || []).findIndex((i) => i.ingredientId === ingredientId);
    const newItems = [...(cart.items || [])];
    const author = user?.displayName || user?.email || "Usuario";

    if (existingIndex >= 0) {
      newItems[existingIndex].orderedQty = Number((newItems[existingIndex].orderedQty + numQty).toFixed(2));
      newItems[existingIndex].lastEditedBy = author;
    } else {
      newItems.push({
        ingredientId,
        name,
        orderedQty: Number(numQty.toFixed(2)),
        unit: unit || "u",
        cost: cost || 0,
        category: category || "",
        addedBy: author,
        addedAt: new Date().toISOString(),
      });
    }
    await saveCart(newItems);
  };

  const updateCartItemQty = async (ingredientId, qty) => {
    const numQty = Math.max(0.01, parseFloat(qty) || 0);
    const author = user?.displayName || user?.email || "Usuario";
    const newItems = (cart.items || []).map((i) =>
      i.ingredientId === ingredientId
        ? { ...i, orderedQty: Number(numQty.toFixed(2)), lastEditedBy: author }
        : i
    );
    await saveCart(newItems);
  };

  const updateCartItemUnit = async (ingredientId, unit) => {
    const author = user?.displayName || user?.email || "Usuario";
    const newItems = (cart.items || []).map((i) =>
      i.ingredientId === ingredientId
        ? { ...i, unit, lastEditedBy: author }
        : i
    );
    await saveCart(newItems);
  };

  const removeFromCart = async (ingredientId) => {
    const newItems = (cart.items || []).filter((i) => i.ingredientId !== ingredientId);
    await saveCart(newItems);
  };

  const clearCart = async () => {
    await saveCart([]);
  };

  return {
    cart,
    effectiveRole: activeArea,
    activeArea,
    setActiveArea,
    defaultRole,
    addToCart,
    updateCartItemQty,
    updateCartItemUnit,
    removeFromCart,
    clearCart,
  };
}
