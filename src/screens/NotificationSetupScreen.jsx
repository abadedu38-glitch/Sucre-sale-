import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
} from "react-native-web";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  AlertTriangle,
  Share,
  ArrowRight,
  RefreshCw,
  X,
  Coffee,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  getNotificationDiagnostics,
  executePushActivation,
  isIOSDevice,
  isStandaloneMode,
} from "../utils/notifications";
import EACFooterLogo from "../components/EACFooterLogo";

export default function NotificationSetupScreen({
  userEmail,
  userData,
  onComplete = () => {},
  onSkip = () => {},
  isModal = false,
  onClose = () => {},
}) {
  const [diag, setDiag] = useState(() => getNotificationDiagnostics(userEmail, userData));
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const refreshStatus = () => {
    const current = getNotificationDiagnostics(userEmail, userData);
    setDiag(current);
  };

  useEffect(() => {
    refreshStatus();
  }, [userEmail, userData]);

  /**
   * Ejecuta la activación nativa preservando el gesto de usuario de forma síncrona
   */
  const handleActivate = () => {
    if (!userEmail) return;

    // Disparar la solicitud de permiso nativo INMEDIATAMENTE en el tick síncrono del clic
    let permissionPromise;
    try {
      if (typeof Notification !== "undefined" && typeof Notification.requestPermission === "function") {
        permissionPromise = Notification.requestPermission();
      } else {
        permissionPromise = Promise.resolve("denied");
      }
    } catch {
      permissionPromise = Promise.resolve("denied");
    }

    setLoading(true);
    setErrorMsg("");
    setSuccessMsg("");

    executePushActivation(userEmail, permissionPromise)
      .then((result) => {
        if (result.success) {
          setSuccessMsg("¡Token FCM obtenido y registrado correctamente en Firestore!");
          refreshStatus();
          setTimeout(() => {
            if (onComplete) onComplete();
          }, 1200);
        } else {
          setErrorMsg(result.error || "No se pudo completar el registro de notificaciones.");
          refreshStatus();
        }
      })
      .catch((err) => {
        console.error("Error al activar notificaciones:", err);
        setErrorMsg(err.message || "Error inesperado al conectar con Firebase.");
        refreshStatus();
      })
      .finally(() => {
        setLoading(false);
      });
  };

  const isIOS = isIOSDevice();

  return (
    <SafeAreaView style={styles.container}>
      {/* Barra superior */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Coffee size={22} color="#ffffff" style={{ marginRight: 8 }} />
          <Text style={styles.headerTitle}>Sucré Salé</Text>
        </View>

        <View style={styles.headerRight}>
          {isModal ? (
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} title="Cerrar">
              <X size={20} color="#ffffff" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onSkip} style={styles.skipHeaderBtn}>
              <Text style={styles.skipHeaderText}>Continuar a la app</Text>
              <ArrowRight size={16} color="#ffffff" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Badge de Estado del Sistema */}
        <View style={styles.statusBadgeContainer}>
          {diag.status === "active" && (
            <View style={[styles.statusBadge, styles.badgeActive]}>
              <CheckCircle2 size={16} color="#16a34a" style={{ marginRight: 6 }} />
              <Text style={[styles.statusBadgeText, { color: "#16a34a" }]}>
                Notificaciones Activadas (Token FCM Verificado)
              </Text>
            </View>
          )}
          {diag.status === "pending" && (
            <View style={[styles.statusBadge, styles.badgePending]}>
              <BellRing size={16} color="#0038A8" style={{ marginRight: 6 }} />
              <Text style={[styles.statusBadgeText, { color: "#0038A8" }]}>
                {diag.permission === "granted" ? "Registro de Token Pendiente" : "Activación Pendiente"}
              </Text>
            </View>
          )}
          {diag.status === "blocked" && (
            <View style={[styles.statusBadge, styles.badgeBlocked]}>
              <BellOff size={16} color="#dc2626" style={{ marginRight: 6 }} />
              <Text style={[styles.statusBadgeText, { color: "#dc2626" }]}>
                Permisos Bloqueados en Navegador
              </Text>
            </View>
          )}
          {diag.status === "ios_pwa_required" && (
            <View style={[styles.statusBadge, styles.badgeIos]}>
              <Smartphone size={16} color="#0284c7" style={{ marginRight: 6 }} />
              <Text style={[styles.statusBadgeText, { color: "#0284c7" }]}>
                Instalación PWA Requerida en iPhone
              </Text>
            </View>
          )}
          {diag.status === "unsupported" && (
            <View style={[styles.statusBadge, styles.badgeUnsupported]}>
              <AlertTriangle size={16} color="#d97706" style={{ marginRight: 6 }} />
              <Text style={[styles.statusBadgeText, { color: "#d97706" }]}>
                Dispositivo o navegador sin soporte Web Push
              </Text>
            </View>
          )}
        </View>

        {/* Notificaciones de error o éxito con opción de reintento */}
        {errorMsg ? (
          <View style={styles.alertError}>
            <AlertTriangle size={20} color="#dc2626" style={{ marginRight: 10, marginTop: 2, flexShrink: 0 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.alertErrorText}>{errorMsg}</Text>
              <TouchableOpacity
                style={styles.retryInlineBtn}
                onPress={handleActivate}
                disabled={loading}
              >
                <RefreshCw size={13} color="#b91c1c" style={{ marginRight: 4 }} />
                <Text style={styles.retryInlineText}>Reintentar registro ahora</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {successMsg ? (
          <View style={styles.alertSuccess}>
            <CheckCircle2 size={18} color="#16a34a" style={{ marginRight: 8, flexShrink: 0 }} />
            <Text style={styles.alertSuccessText}>{successMsg}</Text>
          </View>
        ) : null}

        {/* CASO 1: IPHONE SIN PWA INSTALADA */}
        {diag.status === "ios_pwa_required" && (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: "#e0f2fe" }]}>
              <Share size={32} color="#0284c7" />
            </View>

            <Text style={styles.cardTitle}>Instala Sucré Salé en tu iPhone</Text>
            <Text style={styles.cardDescription}>
              En dispositivos iOS, las notificaciones push requieren que la aplicación esté añadida
              a la pantalla de inicio desde Safari.
            </Text>

            <View style={styles.stepsList}>
              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>1</Text>
                </View>
                <View style={styles.stepTextContainer}>
                  <Text style={styles.stepTitle}>Pulsa el botón Compartir</Text>
                  <Text style={styles.stepDesc}>
                    En la barra inferior de Safari, toca el icono de compartir (el cuadrado con la flecha hacia arriba).
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>2</Text>
                </View>
                <View style={styles.stepTextContainer}>
                  <Text style={styles.stepTitle}>Añadir a pantalla de inicio</Text>
                  <Text style={styles.stepDesc}>
                    Desliza hacia abajo en el menú de opciones y selecciona "Añadir a pantalla de inicio".
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>3</Text>
                </View>
                <View style={styles.stepTextContainer}>
                  <Text style={styles.stepTitle}>Confirmar con "Añadir"</Text>
                  <Text style={styles.stepDesc}>
                    Toca "Añadir" en la esquina superior derecha para crear el icono.
                  </Text>
                </View>
              </View>

              <View style={styles.stepItem}>
                <View style={styles.stepNumberBadge}>
                  <Text style={styles.stepNumberText}>4</Text>
                </View>
                <View style={styles.stepTextContainer}>
                  <Text style={styles.stepTitle}>Abre desde el nuevo icono</Text>
                  <Text style={styles.stepDesc}>
                    Abre Sucré Salé desde el nuevo icono de tu pantalla de inicio para poder activar las notificaciones.
                  </Text>
                </View>
              </View>
            </View>

            <TouchableOpacity style={styles.secondaryBtn} onPress={onSkip}>
              <Text style={styles.secondaryBtnText}>Continuar a la app sin notificaciones</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CASO 2: ANDROID O IPHONE PWA PENDIENTE */}
        {diag.status === "pending" && (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: "#eff6ff" }]}>
              <Bell size={36} color="#0038A8" />
            </View>

            <Text style={styles.cardTitle}>Activa las notificaciones</Text>
            <Text style={styles.cardDescription}>
              Recibe avisos importantes de pedidos, novedades y mensajes, incluso cuando no tengas
              abierta la aplicación.
            </Text>

            <View style={styles.benefitsList}>
              <View style={styles.benefitItem}>
                <View style={styles.benefitBullet} />
                <Text style={styles.benefitText}>
                  Avisos inmediatos al recibir insumos o cuando se reporten mermas.
                </Text>
              </View>
              <View style={styles.benefitItem}>
                <View style={styles.benefitBullet} />
                <Text style={styles.benefitText}>
                  Alertas directas de novedades operativas dirigidas a tu área (Cocina o Barra).
                </Text>
              </View>
              <View style={styles.benefitItem}>
                <View style={styles.benefitBullet} />
                <Text style={styles.benefitText}>
                  Notificaciones de mensajes en pedidos y chat del equipo.
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, loading && styles.btnDisabled]}
              onPress={handleActivate}
              disabled={loading}
              activeOpacity={0.8}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#ffffff" style={{ marginRight: 8 }} />
              ) : (
                <Bell size={18} color="#ffffff" style={{ marginRight: 8 }} />
              )}
              <Text style={styles.primaryBtnText}>
                {loading ? "Registrando token..." : "Activar notificaciones"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryBtn} onPress={onSkip} disabled={loading}>
              <Text style={styles.secondaryBtnText}>Ahora no, continuar al sistema</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CASO 3: PERMISOS BLOQUEADOS */}
        {diag.status === "blocked" && (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: "#fef2f2" }]}>
              <BellOff size={36} color="#dc2626" />
            </View>

            <Text style={styles.cardTitle}>Notificaciones bloqueadas</Text>
            <Text style={styles.cardDescription}>
              El permiso de notificaciones está desactivado en tu navegador o sistema. Por seguridad,
              el navegador no permite solicitarlas automáticamente de nuevo.
            </Text>

            <View style={styles.guideBox}>
              <Text style={styles.guideTitle}>¿Cómo habilitarlas manualmente?</Text>
              {isIOS ? (
                <Text style={styles.guideText}>
                  1. Abre <Text style={styles.bold}>Ajustes del iPhone</Text>.{"\n"}
                  2. Ve a <Text style={styles.bold}>Notificaciones</Text> o busca <Text style={styles.bold}>Sucré Salé</Text> (o Safari).{"\n"}
                  3. Activa la opción <Text style={styles.bold}>Permitir notificaciones</Text>.
                </Text>
              ) : (
                <Text style={styles.guideText}>
                  1. Toca el icono de candado o configuración (⋮) junto a la barra de direcciones.{"\n"}
                  2. Entra en <Text style={styles.bold}>Permisos</Text> o <Text style={styles.bold}>Configuración del sitio</Text>.{"\n"}
                  3. En <Text style={styles.bold}>Notificaciones</Text>, cambia a <Text style={styles.bold}>Permitir</Text>.
                </Text>
              )}
            </View>

            <TouchableOpacity style={styles.refreshBtn} onPress={refreshStatus}>
              <RefreshCw size={16} color="#0038A8" style={{ marginRight: 6 }} />
              <Text style={styles.refreshBtnText}>Comprobar de nuevo</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.primaryBtn} onPress={onSkip}>
              <Text style={styles.primaryBtnText}>Continuar al sistema</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CASO 4: DISPOSITIVO NO COMPATIBLE */}
        {diag.status === "unsupported" && (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: "#fffbeb" }]}>
              <AlertTriangle size={36} color="#d97706" />
            </View>

            <Text style={styles.cardTitle}>Dispositivo no compatible</Text>
            <Text style={styles.cardDescription}>
              {diag.reason ||
                "Este dispositivo o navegador no cuenta con la tecnología Web Push necesaria para recibir alertas en segundo plano."}
            </Text>

            <View style={styles.infoBox}>
              <ShieldCheck size={18} color="#0038A8" style={{ marginRight: 8, flexShrink: 0 }} />
              <Text style={styles.infoBoxText}>
                Puedes continuar utilizando todas las funciones de pedidos, inventario y recetas con total normalidad.
              </Text>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={onSkip}>
              <Text style={styles.primaryBtnText}>Continuar al sistema</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CASO 5: ACTIVADAS */}
        {diag.status === "active" && (
          <View style={styles.card}>
            <View style={[styles.iconCircle, { backgroundColor: "#f0fdf4" }]}>
              <CheckCircle2 size={40} color="#16a34a" />
            </View>

            <Text style={styles.cardTitle}>¡Notificaciones activadas!</Text>
            <Text style={styles.cardDescription}>
              Tu dispositivo cuenta con el permiso concedido y el token FCM registrado en la base de datos de Sucré Salé.
            </Text>

            <View style={styles.deviceMetaBox}>
              <Text style={styles.deviceMetaLabel}>Cuenta autenticada:</Text>
              <Text style={styles.deviceMetaVal}>{userEmail}</Text>
              <Text style={styles.deviceMetaLabel}>Estado en Firestore:</Text>
              <Text style={[styles.deviceMetaVal, { color: "#16a34a", fontWeight: "700" }]}>
                Token FCM verificado y vinculado
              </Text>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={onComplete || onSkip}>
              <Text style={styles.primaryBtnText}>Continuar a la aplicación</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Footer Credit */}
        <View style={{ marginTop: 24 }}>
          <EACFooterLogo />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#0038A8",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  skipHeaderBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  skipHeaderText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    alignItems: "center",
  },
  statusBadgeContainer: {
    marginVertical: 12,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  badgeActive: {
    backgroundColor: "#f0fdf4",
    borderColor: "#bbf7d0",
  },
  badgePending: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
  },
  badgeBlocked: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
  },
  badgeIos: {
    backgroundColor: "#f0f9ff",
    borderColor: "#bae6fd",
  },
  badgeUnsupported: {
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
  },
  statusBadgeText: {
    fontSize: 13,
    fontWeight: "600",
  },
  alertError: {
    width: "100%",
    maxWidth: 440,
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#fef2f2",
    borderColor: "#fca5a5",
    borderWidth: 1,
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
  },
  alertErrorText: {
    color: "#b91c1c",
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 6,
  },
  retryInlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: "#fee2e2",
  },
  retryInlineText: {
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "700",
  },
  alertSuccess: {
    width: "100%",
    maxWidth: 440,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f0fdf4",
    borderColor: "#86efac",
    borderWidth: 1,
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  alertSuccessText: {
    color: "#15803d",
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#0f172a",
    textAlign: "center",
    marginBottom: 8,
  },
  cardDescription: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 20,
  },
  benefitsList: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
  },
  benefitItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  benefitBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#0038A8",
    marginTop: 6,
    marginRight: 10,
  },
  benefitText: {
    fontSize: 13,
    color: "#334155",
    flex: 1,
    lineHeight: 18,
  },
  stepsList: {
    width: "100%",
    marginBottom: 20,
  },
  stepItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  stepNumberBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#0284c7",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
    marginTop: 2,
  },
  stepNumberText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 13,
  },
  stepTextContainer: {
    flex: 1,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
    marginBottom: 2,
  },
  stepDesc: {
    fontSize: 12,
    color: "#64748b",
    lineHeight: 16,
  },
  guideBox: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  guideTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1e293b",
    marginBottom: 8,
  },
  guideText: {
    fontSize: 12,
    color: "#475569",
    lineHeight: 18,
  },
  bold: {
    fontWeight: "700",
    color: "#0f172a",
  },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    marginBottom: 12,
  },
  refreshBtnText: {
    color: "#0038A8",
    fontSize: 13,
    fontWeight: "600",
  },
  infoBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  infoBoxText: {
    fontSize: 12,
    color: "#475569",
    flex: 1,
    lineHeight: 17,
  },
  deviceMetaBox: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  deviceMetaLabel: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 4,
  },
  deviceMetaVal: {
    fontSize: 13,
    color: "#1e293b",
    fontWeight: "600",
    marginBottom: 4,
  },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0038A8",
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryBtn: {
    width: "100%",
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "600",
  },
});
