import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Platform,
  ActivityIndicator,
} from "react-native-web";
import {
  Home,
  Package,
  Utensils,
  Wrench,
  ShoppingCart,
  DollarSign,
  Clock,
  LogOut,
  Users,
  Shield,
  ArrowLeft,
  Coffee,
  ChefHat,
  Download
} from "lucide-react";

// Context
import { InventoryProvider } from "./context/InventoryContext";
import { AuthProvider, useAuth } from "./context/AuthContext";

// Pantallas
import AreaSelectionScreen from "./screens/AreaSelectionScreen";
import LoginScreen from "./screens/LoginScreen";
import DashboardScreen from "./screens/DashboardScreen";
import InventoryScreen from "./screens/InventoryScreen";
import RecipesScreen from "./screens/RecipesScreen";
import ProductionScreen from "./screens/ProductionScreen";
import PurchasesScreen from "./screens/PurchasesScreen";
import SalesScreen from "./screens/SalesScreen";
import HistoryScreen from "./screens/HistoryScreen";
import UsuariosScreen from "./screens/UsuariosScreen";
import EACFooterLogo from "./components/EACFooterLogo";

const screens = {
  Dashboard: DashboardScreen,
  Inventario: InventoryScreen,
  Fichas: RecipesScreen,
  Producción: ProductionScreen,
  Pedidos: PurchasesScreen,
  Ventas: SalesScreen,
  Historial: HistoryScreen,
  Usuarios: UsuariosScreen,
};

const icons = {
  Dashboard: Home,
  Inventario: Package,
  Fichas: Utensils,
  Producción: Wrench,
  Pedidos: ShoppingCart,
  Ventas: DollarSign,
  Historial: Clock,
  Usuarios: Users,
};

// Map of operational areas to allowed tabs
const areaTabs = {
  Cocina: ["Producción", "Inventario", "Fichas", "Pedidos"],
  Barra: ["Ventas", "Inventario", "Pedidos", "Fichas"],
  Salón: ["Ventas", "Pedidos"],
};

function MainApp() {
  const { user, role, loading, logout, usersList } = useAuth();
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [currentRoute, setCurrentRoute] = useState("Dashboard");
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);

  useEffect(() => {
    // Comprobar si la app ya está instalada y ejecutándose a pantalla completa
    const checkStandalone = window.matchMedia('(display-mode: standalone)').matches 
      || (window.navigator as any).standalone 
      || document.referrer.includes('android-app://');
      
    setIsStandalone(checkStandalone);

    const handleBeforeInstallPrompt = (e: any) => {
      // Previene que Chrome muestre el mini-infobar automático
      e.preventDefault();
      // Guarda el evento para dispararlo al hacer clic en tu botón
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      // Si deferredPrompt es null (por ejemplo en iPhone o si Chrome no lo disparó aún), 
      // le da instrucciones claras al usuario.
      alert("Para instalar la App:\n1. Toca los 3 puntos (⋮) de Chrome o el botón compartir de Safari.\n2. Selecciona 'Instalar aplicación' o 'Añadir a la pantalla de inicio'.");
      return;
    }

    // Muestra el prompt de instalación nativo de Android/Chrome
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const navigation = {
    navigate: (route: string) => {
      const routeMap: Record<string, string> = {
        Inventory: "Inventario",
        Production: "Producción",
        Sales: "Ventas",
        Recipes: "Fichas",
        Purchases: "Pedidos",
        History: "Historial",
        Users: "Usuarios",
      };
      const targetRoute = routeMap[route] || route;
      if (screens[targetRoute as keyof typeof screens]) {
        setCurrentRoute(targetRoute);
      }
    },
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color="#0038A8" />
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const isAdmin = role === "admin" || role === "super_admin";
  const isBodega = role === "bodega";
  const currentUserData = usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase());
  const userAreas = currentUserData?.areas || [];

  useEffect(() => {
    if (user && !isAdmin && !isBodega && !selectedArea) {
      if (userAreas.length === 1) {
        const areaName = userAreas[0];
        setSelectedArea(areaName);
        if (areaName === "Cocina") setCurrentRoute("Producción");
        if (areaName === "Barra") setCurrentRoute("Ventas");
        if (areaName === "Salón") setCurrentRoute("Ventas");
      } else if (userAreas.length === 0) {
        setSelectedArea("Ninguna");
        setCurrentRoute("Ventas");
      }
    }
  }, [user, isAdmin, selectedArea, userAreas]);

  // Authenticated Area Selection for Staff with multiple areas
  if (!isAdmin && !isBodega && !selectedArea) {
    if (userAreas.length > 1) {
      return (
        <AreaSelectionScreen
          availableAreas={userAreas}
          onLogout={logout}
          onSelectArea={(areaName: string) => {
            setSelectedArea(areaName);
            if (areaName === "Cocina") setCurrentRoute("Producción");
            if (areaName === "Barra") setCurrentRoute("Ventas");
            if (areaName === "Salón") setCurrentRoute("Ventas");
          }}
        />
      );
    }
    // Para 1 o 0 áreas, el useEffect actualizará el estado y volverá a renderizar
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color="#0038A8" />
      </View>
    );
  }

  // Determine available tabs
    let availableTabs: string[] = [];
  if (isAdmin) {
    availableTabs = Object.keys(screens);
  } else if (isBodega) {
    availableTabs = ["Pedidos", "Historial", "Inventario"];
  } else if (selectedArea && areaTabs[selectedArea as keyof typeof areaTabs]) {
    availableTabs = areaTabs[selectedArea as keyof typeof areaTabs];
  } else {
    availableTabs = ["Ventas"];
  }

  // Ensure currentRoute is valid for availableTabs
  if (!availableTabs.includes(currentRoute)) {
    setCurrentRoute(availableTabs[0] || "Ventas");
  }

  const CurrentScreenComponent = screens[currentRoute as keyof typeof screens] || SalesScreen;

  return (
    <InventoryProvider>
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.headerLeft, { flexShrink: 1 }]}>
            <Coffee size={24} color="#ffffff" style={{ marginRight: 10, flexShrink: 0 }} />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.headerText} numberOfLines={1} adjustsFontSizeToFit>
                {isAdmin || isBodega ? `Sucré Salé — ${currentRoute}` : `Sucré Salé — ${selectedArea}`}
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {/* Mostrar botón de instalación si NO está abierta como app ya instalada */}
              {!isStandalone && (
                <TouchableOpacity
                  style={styles.installBtn}
                  onPress={handleInstallClick}
                >
                  <Download size={14} color="#0038A8" style={{ marginRight: 4 }} />
                  <Text style={styles.installBtnText}>Instalar App</Text>
                </TouchableOpacity>
              )}
              {!isAdmin && userAreas.length > 1 && (
                <TouchableOpacity
                  style={styles.changeAreaBtn}
                  onPress={() => setSelectedArea(null)}
                >
                  <Text style={styles.changeAreaText}>Cambiar Área</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity onPress={() => { setSelectedArea(null); logout(); }} style={styles.logoutBtn} title="Cerrar Sesión">
                <LogOut size={20} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Main Screen Content */}
        <View style={styles.content}>
          <CurrentScreenComponent navigation={navigation} />
        </View>

        {/* Footer Credit */}
        <EACFooterLogo />

        {/* Bottom Tab Bar */}
        <View style={styles.tabBar}>
          {availableTabs.map((routeName) => {
            const Icon = icons[routeName as keyof typeof icons] || Package;
            const isFocused = currentRoute === routeName;

            return (
              <TouchableOpacity
                key={routeName}
                style={styles.tabItem}
                onPress={() => setCurrentRoute(routeName)}
              >
                <Icon size={22} color={isFocused ? "#0038A8" : "#94a3b8"} />
                <Text
                  style={[
                    styles.tabLabel,
                    { color: isFocused ? "#0038A8" : "#94a3b8" },
                  ]}
                >
                  {routeName}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </InventoryProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
    height: "100vh",
    display: "flex",
    flexDirection: "column",
  },
  header: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 16,
    paddingVertical: 12,
    paddingTop: Platform.OS === "web" ? 12 : 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  headerLogoContainer: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: "hidden",
    marginRight: 10,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  headerText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "bold",
  },
  headerSubtext: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
    fontWeight: "500",
  },
  changeAreaBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    marginRight: 6,
  },
  changeAreaText: {
    color: "#0038A8",
    fontSize: 12,
    fontWeight: "700",
  },
  installBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fbbf24",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    marginRight: 6,
  },
  installBtnText: {
    color: "#0038A8",
    fontSize: 12,
    fontWeight: "700",
  },
  adminHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  adminHeaderText: {
    color: "#0038A8",
    fontSize: 12,
    fontWeight: "700",
  },
  logoutBtn: {
    padding: 6,
    marginLeft: 6,
  },
  content: {
    flex: 1,
    overflow: "hidden",
  },
  footerCredit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
  },
  footerCreditText: {
    fontSize: 12,
    color: "#64748b",
    marginRight: 6,
    fontWeight: "500",
  },
  footerLogoContainer: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  footerLogo: {
    width: "100%",
    height: "100%",
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#ffffff",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    height: 60,
    paddingBottom: 4,
    paddingTop: 4,
    justifyContent: "space-around",
  },
  tabItem: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
  },
  tabLabel: {
    fontSize: 10,
    marginTop: 3,
    fontWeight: "600",
  },
});
