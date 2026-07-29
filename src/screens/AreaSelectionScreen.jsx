import React from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
} from "react-native-web";
import { Shield, ArrowRight, Coffee, ChefHat, LogOut } from "lucide-react";
import EACFooterLogo from "../components/EACFooterLogo";

export default function AreaSelectionScreen({ onSelectArea, availableAreas, onLogout }) {
  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={[styles.headerLeft, { flexShrink: 1 }]}>
          <Coffee size={24} color="#ffffff" style={{ marginRight: 8, flexShrink: 0 }} />
          <Text style={[styles.headerTitle, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit>Sucré Salé</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity onPress={onLogout} style={styles.logoutBtn} title="Cerrar Sesión">
            <LogOut size={20} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Body */}
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroSection}>
          <Text style={styles.mainTitle}>¿Desde qué área trabajas hoy?</Text>
          <Text style={styles.mainSubtitle}>
            Elige tu área para registrar pedidos e insumos.
          </Text>
        </View>

        {/* Selectable Area Cards */}
        <View style={styles.cardsGrid}>
          {/* 🍳 Cocina */}
          {(!availableAreas || availableAreas.includes("Cocina")) && (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.8}
              onPress={() => onSelectArea("Cocina")}
            >
              <View style={[styles.cardIconBg, { backgroundColor: "#fef3c7" }]}>
                <Text style={styles.emojiIcon}>🍳</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle}>Cocina</Text>
                <Text style={styles.cardDescription}>
                  Registrar pedidos e insumos de cocina y mermas
                </Text>
              </View>
              <View style={styles.cardFooter}>
                <Text style={styles.enterText}>Ingresar</Text>
                <ArrowRight size={18} color="#0038A8" />
              </View>
            </TouchableOpacity>
          )}

          {/* 🍸 Barra */}
          {(!availableAreas || availableAreas.includes("Barra")) && (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.8}
              onPress={() => onSelectArea("Barra")}
            >
              <View style={[styles.cardIconBg, { backgroundColor: "#e0f2fe" }]}>
                <Text style={styles.emojiIcon}>🍸</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle}>Barra</Text>
                <Text style={styles.cardDescription}>
                  Registrar ventas, pedidos e insumos de cafetería y barra
                </Text>
              </View>
              <View style={styles.cardFooter}>
                <Text style={styles.enterText}>Ingresar</Text>
                <ArrowRight size={18} color="#0038A8" />
              </View>
            </TouchableOpacity>
          )}

          {/* 🍽️ Salón */}
          {(!availableAreas || availableAreas.includes("Salón")) && (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.8}
              onPress={() => onSelectArea("Salón")}
            >
              <View style={[styles.cardIconBg, { backgroundColor: "#dcfce7" }]}>
                <Text style={styles.emojiIcon}>🍽️</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle}>Salón</Text>
                <Text style={styles.cardDescription}>
                  Registro rápido de comanda y ventas
                </Text>
              </View>
              <View style={styles.cardFooter}>
                <Text style={styles.enterText}>Ingresar</Text>
                <ArrowRight size={18} color="#0038A8" />
              </View>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Footer Credit */}
      <EACFooterLogo />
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
  header: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 20,
    paddingVertical: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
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
  },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.15)",
  },
  logoContainer: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginRight: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "bold",
    letterSpacing: 0.5,
  },
  adminBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  adminIcon: {
    marginRight: 6,
  },
  adminBtnText: {
    color: "#0038A8",
    fontWeight: "700",
    fontSize: 13,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 30,
    paddingBottom: 40,
    alignItems: "center",
  },
  heroSection: {
    alignItems: "center",
    marginBottom: 32,
    maxWidth: 600,
  },
  mainTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 10,
  },
  mainSubtitle: {
    fontSize: 16,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 22,
  },
  cardsGrid: {
    width: "100%",
    maxWidth: 800,
    gap: 20,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    width: "100%",
    minWidth: 260,
    maxWidth: 360,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    justifyContent: "space-between",
  },
  cardIconBg: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emojiIcon: {
    fontSize: 32,
  },
  cardBody: {
    marginBottom: 20,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#0038A8",
    marginBottom: 8,
  },
  cardDescription: {
    fontSize: 14,
    color: "#475569",
    lineHeight: 20,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  enterText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0038A8",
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
