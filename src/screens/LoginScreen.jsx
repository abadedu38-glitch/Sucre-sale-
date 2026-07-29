import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from "react-native-web";
import { ArrowLeft, Shield, Lock, Mail, UserPlus, Coffee, ChefHat } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import EACFooterLogo from "../components/EACFooterLogo";
import AppModal from "../components/AppModal";

export default function LoginScreen({ onBackToHub = () => {} }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  // Modal de feedback
  const [feedbackModal, setFeedbackModal] = useState({
    visible: false,
    title: "",
    message: "",
    type: "info",
    confirmText: "Aceptar",
    cancelText: null,
    onConfirm: null,
    onCancel: null,
  });

  const closeModal = () =>
    setFeedbackModal((prev) => ({ ...prev, visible: false }));

  const showAlert = (title, message, type = "info") => {
    setFeedbackModal({
      visible: true,
      title,
      message,
      type,
      confirmText: "Aceptar",
      onConfirm: closeModal,
    });
  };

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      showAlert("Campos incompletos", "Por favor ingrese su usuario/email y contraseña.", "warning");
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
    } catch (error) {
      showAlert("Acceso denegado", error.message || "Usuario o contraseña incorrectos.", "danger");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Header Navigation */}
      <View style={styles.topHeader}>
        {onBackToHub && (
          <TouchableOpacity style={styles.backBtn} onPress={onBackToHub}>
            <ArrowLeft size={18} color="#0038A8" />
            <Text style={styles.backBtnText}>Volver al inicio</Text>
          </TouchableOpacity>
        )}
        <View style={styles.headerTitleContainer}>
          <Coffee size={20} color="#0038A8" style={{ marginRight: 8 }} />
          <Text style={styles.headerTitleText}>Sucré Salé</Text>
        </View>
      </View>

      {/* Main Form Container */}
      <View style={styles.body}>
        <View style={styles.card}>
          <View style={styles.logoContainer}>
            <Coffee size={48} color="#0038A8" />
          </View>

          <Text style={styles.title}>Sucré Salé</Text>
          <Text style={styles.subtitle}>
            Ingrese sus credenciales para acceder al sistema
          </Text>

          {/* Form Fields */}
          <View style={styles.inputContainer}>
            <Mail size={18} color="#64748b" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Usuario / Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          <View style={styles.inputContainer}>
            <Lock size={18} color="#64748b" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Contraseña"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
            onPress={handleSubmit}
            disabled={loading}
          >
            <Text style={styles.primaryBtnText}>
              {loading ? "Verificando..." : "Ingresar"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Footer Credit */}
      <EACFooterLogo />

      <AppModal
        visible={feedbackModal.visible}
        title={feedbackModal.title}
        message={feedbackModal.message}
        type={feedbackModal.type}
        confirmText={feedbackModal.confirmText}
        cancelText={feedbackModal.cancelText}
        onConfirm={feedbackModal.onConfirm || closeModal}
        onCancel={feedbackModal.onCancel || closeModal}
      />
    </SafeAreaView>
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
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    flexWrap: "wrap",
    gap: 8,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#eff6ff",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#bfdbfe",
  },
  backBtnText: {
    color: "#0038A8",
    fontWeight: "600",
    fontSize: 14,
    marginLeft: 6,
  },
  headerTitleContainer: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerTitleText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0038A8",
  },
  body: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    padding: 32,
    borderRadius: 24,
    width: "100%",
    maxWidth: 440,
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  logoContainer: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: 16,
    borderWidth: 2,
    borderColor: "#0038A8",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  title: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0038A8",
    textAlign: "center",
    marginBottom: 6,
    lineHeight: 24,
  },
  subtitle: {
    fontSize: 13,
    color: "#64748b",
    textAlign: "center",
    marginBottom: 24,
  },
  inputContainer: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingHorizontal: 14,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 15,
    color: "#1e293b",
    outlineStyle: "none",
  },
  primaryBtn: {
    width: "100%",
    backgroundColor: "#0038A8",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
    elevation: 2,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 16,
  },
  switchBtn: {
    marginTop: 20,
    padding: 6,
  },
  switchBtnText: {
    color: "#0038A8",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  footerCredit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
    paddingVertical: 10,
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
});
