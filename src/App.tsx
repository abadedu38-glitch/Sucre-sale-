import React, { useState, useEffect, Suspense } from "react";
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
  Coffee,
  Download,
  MessageCircle,
  Bell
} from "lucide-react";

// Context
import { InventoryProvider, useInventory } from "./context/InventoryContext";
import { AuthProvider, useAuth } from "./context/AuthContext";

// Pantallas críticas iniciales (carga directa) y secundarias (carga diferida)
import LoginScreen from "./screens/LoginScreen";
import PurchasesScreen from "./screens/PurchasesScreen";
const AreaSelectionScreen = React.lazy(() => import("./screens/AreaSelectionScreen"));
const NotificationSetupScreen = React.lazy(() => import("./screens/NotificationSetupScreen"));
const DashboardScreen = React.lazy(() => import("./screens/DashboardScreen"));
const InventoryScreen = React.lazy(() => import("./screens/InventoryScreen"));
const RecipesScreen = React.lazy(() => import("./screens/RecipesScreen"));
const ProductionScreen = React.lazy(() => import("./screens/ProductionScreen"));
const SalesScreen = React.lazy(() => import("./screens/SalesScreen"));
const HistoryScreen = React.lazy(() => import("./screens/HistoryScreen"));
const UsuariosScreen = React.lazy(() => import("./screens/UsuariosScreen"));
const ChatScreen = React.lazy(() => import("./screens/ChatScreen"));
import { updateAppBadge, initNotifications, isNotificationConfigured } from "./utils/notifications";
import { ChatProvider, useChat } from "./context/ChatContext";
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
  Chat: ChatScreen,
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
  Chat: MessageCircle,
};

// Map of operational areas to allowed tabs
const areaTabs = {
  Cocina: ["Dashboard", "Producción", "Pedidos", "Inventario", "Fichas", "Chat"],
  Barra: ["Dashboard", "Pedidos", "Ventas", "Inventario", "Chat"],
  Salón: ["Dashboard", "Ventas", "Pedidos", "Chat"],
};

function MainApp() {
  const { user, role, loading, logout, usersList, usersLoaded, currentUserProfile } = useAuth();
  const { unreadCount } = useChat();
  const { isSyncing, purchases = [] } = useInventory();
  const [isOnline, setIsOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);

  useEffect(() => {
    initNotifications();
  }, []);

  useEffect(() => {
    const pendientes = purchases.filter((p: any) => p.status === 'PENDIENTE').length;
    const incidencias = purchases.filter((p: any) => (p.items || []).some((i: any) => i.estado === 'INCOMPLETO' || i.estado === 'SOBRANTE')).length;
    updateAppBadge(pendientes + unreadCount + incidencias);
  }, [purchases, unreadCount]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Auto-reload check
    const interval = setInterval(() => {
      fetch('/index.html', { cache: 'no-store' })
        .then(res => res.text())
        .then(html => {
          const parser = new DOMParser();
          const doc = parser.parseFromString(html, 'text/html');
          const newVersion = doc.documentElement.getAttribute('data-version');
          const currentVersion = document.documentElement.getAttribute('data-version');
          
          if (newVersion && currentVersion && newVersion !== currentVersion) {
            console.log('Nueva versión disponible, recargando...');
            window.location.reload();
          }
        })
        .catch(err => console.error("Error checking version:", err));
    }, 60000); // Check every minute

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(interval);
    };
  }, []);
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [currentRoute, setCurrentRoute] = useState("Pedidos");
  const [navParams, setNavParams] = useState<any>({});
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [showNotificationModal, setShowNotificationModal] = useState<boolean>(false);
  const [dismissedAccounts, setDismissedAccounts] = useState<Record<string, boolean>>({});

  const userRole = (role || "").toLowerCase();
  const isAdmin = userRole === "admin" || userRole === "super_admin";
  const isBodega = userRole === "bodega";
  const currentUserData = (user ? usersList.find(u => u.email.toLowerCase() === user.email.toLowerCase()) : undefined) || currentUserProfile || undefined;
  const isProfileReady = Boolean(currentUserData) || usersLoaded;
  const isConfigured = user ? isNotificationConfigured(user.email, currentUserData) : true;
  const userAreas = currentUserData?.areas || [];

  const userEmailKey = user?.email ? user.email.toLowerCase().trim() : "";
  const isDismissedForThisUser = Boolean(
    userEmailKey && (
      dismissedAccounts[userEmailKey] ||
      (typeof sessionStorage !== "undefined" && sessionStorage.getItem(`skip_notifications_${userEmailKey}`) === "true")
    )
  );

  const handleDismissNotifications = () => {
    if (!userEmailKey) return;
    setDismissedAccounts(prev => ({ ...prev, [userEmailKey]: true }));
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(`skip_notifications_${userEmailKey}`, "true");
    }
  };

  const isBarra = userRole === "barra" || userAreas.includes("Barra");
  const isCocina = userRole === "cocina" || userAreas.includes("Cocina");
  const isSalon = userRole === "salón" || userRole === "salon" || userAreas.includes("Salón");

  // Determine available tabs unconditionally
  let availableTabs: string[] = [];
  if (isAdmin) {
    availableTabs = Object.keys(screens);
  } else if (isBodega) {
    availableTabs = ["Dashboard", "Pedidos", "Historial", "Inventario", "Chat"];
  } else if (selectedArea && areaTabs[selectedArea as keyof typeof areaTabs]) {
    availableTabs = areaTabs[selectedArea as keyof typeof areaTabs];
  } else if (isBarra) {
    availableTabs = areaTabs["Barra"];
  } else if (isCocina) {
    availableTabs = areaTabs["Cocina"];
  } else if (isSalon) {
    availableTabs = areaTabs["Salón"];
  } else {
    availableTabs = ["Pedidos", "Ventas"];
  }

  // Ensure activeRoute is strictly one of availableTabs
  const activeRoute = availableTabs.includes(currentRoute) 
    ? currentRoute 
    : (availableTabs[0] || "Pedidos");


  // Handle initial route and params when opened directly or via Push notificationclick
  useEffect(() => {
    if (!user) return;

    const handleRouteFromLocation = () => {
      try {
        if (typeof window === "undefined") return;
        const path = window.location.pathname;
        const params = new URLSearchParams(window.location.search);
        
        let highlightOrderId: string | null = null;
        if (path.startsWith("/purchases/")) {
          highlightOrderId = path.replace("/purchases/", "").split("/")[0] || null;
        } else if (path.startsWith("/pedidos/")) {
          highlightOrderId = path.replace("/pedidos/", "").split("/")[0] || null;
        } else if (params.get("orderId")) {
          highlightOrderId = params.get("orderId");
        }

        if (highlightOrderId) {
          setCurrentRoute("Pedidos");
          setNavParams({ highlightOrderId: decodeURIComponent(highlightOrderId) });
          return;
        }

        if (path === "/chat" || params.get("type") === "chat") {
          setCurrentRoute("Chat");
          return;
        }

        if (!currentRoute) {
          setCurrentRoute("Pedidos");
        }
      } catch (err) {
        console.warn("Error parsing route from location:", err);
      }
    };

    handleRouteFromLocation();
    window.addEventListener("popstate", handleRouteFromLocation);
    return () => {
      window.removeEventListener("popstate", handleRouteFromLocation);
    };
  }, [user?.email]);

  useEffect(() => {
    // Comprobar si la app ya está instalada y ejecutándose a pantalla completa
    const checkStandalone = window.matchMedia('(display-mode: standalone)').matches 
      || (window.navigator as any).standalone 
      || document.referrer.includes('android-app://');
      
    setIsStandalone(checkStandalone);

    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (user && !isAdmin && !isBodega && !selectedArea) {
      if (userAreas.length === 1) {
        const areaName = userAreas[0];
        setSelectedArea(areaName);
      } else if (userAreas.length > 1) {
        setSelectedArea(userAreas[0]); // Just pick the first one
      } else {
        const inferredArea = role ? role.charAt(0).toUpperCase() + role.slice(1).toLowerCase() : "";
        if (["Cocina", "Barra", "Salón"].includes(inferredArea)) {
          setSelectedArea(inferredArea);
        } else {
          setSelectedArea("Ninguna");
        }
      }
    }
  }, [user, isAdmin, isBodega, selectedArea, userAreas, role]);

  useEffect(() => {
    if (currentRoute !== activeRoute) {
      setCurrentRoute(activeRoute);
    }
  }, [currentRoute, activeRoute]);

  const handleInstallClick = async () => {
    if (!deferredPrompt) {
      alert("Para instalar la App:\n1. Toca los 3 puntos (⋮) de Chrome o el botón compartir de Safari.\n2. Selecciona 'Instalar aplicación' o 'Añadir a la pantalla de inicio'.");
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const navigation = {
    navigate: (route: string, params?: any) => {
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
      if (availableTabs.includes(targetRoute) && screens[targetRoute as keyof typeof screens]) {
        setCurrentRoute(targetRoute);
        setNavParams(params || {});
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

  // Pantalla de activación de notificaciones si no están configuradas y el perfil ya está disponible
  if (user && isProfileReady && !isConfigured && !isDismissedForThisUser) {
    return (
      <Suspense fallback={<View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}><ActivityIndicator size="large" color="#0038A8" /></View>}>
        <NotificationSetupScreen
          userEmail={user.email}
          userData={currentUserData}
          onComplete={handleDismissNotifications}
          onSkip={handleDismissNotifications}
        />
      </Suspense>
    );
  }

  const inferredArea = role ? role.charAt(0).toUpperCase() + role.slice(1).toLowerCase() : "";
  const resolvedSingleArea = selectedArea
    || (userAreas.length === 1 ? userAreas[0] : null)
    || (userAreas.length === 0 && ["Cocina", "Barra", "Salón"].includes(inferredArea) ? inferredArea : null)
    || (isProfileReady && userAreas.length === 0 ? "Ninguna" : null);

  // Authenticated Area Selection for Staff with multiple areas
  if (!isAdmin && !isBodega && !resolvedSingleArea) {
    if (userAreas.length > 1) {
      return (
        <Suspense fallback={<View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}><ActivityIndicator size="large" color="#0038A8" /></View>}>
          <AreaSelectionScreen
            availableAreas={userAreas}
            onLogout={logout}
            onSelectArea={(areaName: string) => {
              setSelectedArea(areaName);
              setCurrentRoute("Pedidos");
            }}
          />
        </Suspense>
      );
    }
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color="#0038A8" />
      </View>
    );
  }

  const effectiveArea = resolvedSingleArea || selectedArea;
  const CurrentScreenComponent = (screens[activeRoute as keyof typeof screens] || PurchasesScreen) as React.ComponentType<any>;

  return (
    
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={[styles.headerLeft, { flexShrink: 1 }]}>
            <Coffee size={24} color="#ffffff" style={{ marginRight: 10, flexShrink: 0 }} />
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.headerText} numberOfLines={1} adjustsFontSizeToFit>
                {isAdmin || isBodega ? `Sucré Salé — ${activeRoute}` : `Sucré Salé — ${effectiveArea}`}
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              
              <View style={{ marginRight: 8 }}><Text style={{ color: "rgba(255,255,255,0.7)", fontSize: 10 }}>v{(window as any).APP_VERSION || "1.1.1"}</Text></View><View style={{ flexDirection: "row", alignItems: "center", marginRight: 12, backgroundColor: "rgba(0,0,0,0.2)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: !isOnline ? "#ef4444" : (isSyncing ? "#eab308" : "#22c55e"), marginRight: 6 }} />
                <Text style={{ color: "#fff", fontSize: 11, fontWeight: "500" }}>
                  {!isOnline ? "Offline" : (isSyncing ? "Sincronizando" : "Online")}
                </Text>
              </View>
              {/* Mostrar botón de instalación únicamente cuando el navegador permite instalar la PWA */}
              {!isStandalone && Boolean(deferredPrompt) && (
                <TouchableOpacity
                  style={styles.installBtn}
                  onPress={handleInstallClick}
                >
                  <Download size={14} color="#0038A8" style={{ marginRight: 4 }} />
                  <Text style={styles.installBtnText}>Instalar App</Text>
                </TouchableOpacity>
              )}
              {!isAdmin && !isBodega && userAreas.length > 1 && (
                <TouchableOpacity
                  style={styles.changeAreaBtn}
                  onPress={() => setSelectedArea(null)}
                >
                  <Text style={styles.changeAreaText}>Cambiar Área</Text>
                </TouchableOpacity>
              )}

              {/* Botón de estado de notificaciones */}
              <TouchableOpacity
                style={styles.notifBtn}
                onPress={() => setShowNotificationModal(true)}
                title="Estado de Notificaciones"
              >
                <Bell size={18} color="#ffffff" />
                {!isConfigured && (
                  <View style={styles.notifBadgeDot} />
                )}
              </TouchableOpacity>

              <TouchableOpacity onPress={() => { setSelectedArea(null); logout(); }} style={styles.logoutBtn} title="Cerrar Sesión">
                <LogOut size={20} color="#ffffff" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Main Screen Content */}
        <View style={styles.content}>
          <Suspense fallback={<View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator size="large" color="#0038A8" /></View>}>
            <CurrentScreenComponent navigation={navigation} route={{ params: navParams }} selectedArea={effectiveArea} />
          </Suspense>
        </View>

        {/* Footer Credit */}
        <EACFooterLogo />

        {/* Bottom Tab Bar */}
        <View style={styles.tabBar}>
          {availableTabs.map((routeName) => {
            const Icon = icons[routeName as keyof typeof icons] || Package;
            const isFocused = activeRoute === routeName;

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
                {routeName === "Chat" && unreadCount > 0 && (
                  <View style={{
                    position: 'absolute',
                    top: 4,
                    right: 8,
                    backgroundColor: '#ef4444',
                    borderRadius: 10,
                    minWidth: 20,
                    height: 20,
                    justifyContent: 'center',
                    alignItems: 'center'
                  }}>
                    <Text style={{ color: 'white', fontSize: 10, fontWeight: 'bold' }}>{unreadCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Modal de estado / activación de notificaciones */}
        {showNotificationModal && user && (
          <View style={[StyleSheet.absoluteFillObject, { zIndex: 9999, backgroundColor: "#f8fafc" }]}>
            <Suspense fallback={<View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}><ActivityIndicator size="large" color="#0038A8" /></View>}>
              <NotificationSetupScreen
                userEmail={user.email}
                userData={currentUserData}
                isModal={true}
                onClose={() => setShowNotificationModal(false)}
                onComplete={() => setShowNotificationModal(false)}
                onSkip={() => setShowNotificationModal(false)}
              />
            </Suspense>
          </View>
        )}
      </SafeAreaView>
    
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ChatProvider>
        <InventoryProvider>
          <MainApp />
        </InventoryProvider>
      </ChatProvider>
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
  notifBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    marginLeft: 6,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  notifBadgeDot: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#f59e0b",
    borderWidth: 1,
    borderColor: "#0038A8",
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
